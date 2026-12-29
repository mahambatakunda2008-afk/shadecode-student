package com.shadecode.student

import android.content.Context
import android.provider.Settings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * Orchestrates one learner's native CAS sync without changing the exam UI's
 * recovery model. Local Room remains authoritative while an attempt is open.
 *
 * Cloud-only attempts are exposed through an explicit restore picker. Restore
 * validates the snapshot and inserts it only when no local attempt exists.
 */
object NativeExamAttemptCasCoordinator {
    data class CloudAttemptPreview(
        val attemptId: String,
        val serverRevision: Long,
        val status: String,
        val subject: String,
        val updatedAt: String,
    )

    sealed interface Outcome {
        data class Synced(val serverRevision: Long, val followUpPending: Boolean) : Outcome
        data class Conflict(val serverRevision: Long) : Outcome
        data class QueuedForRetry(val serverRevision: Long) : Outcome
        data class CloudOnly(val attemptIds: List<String>) : Outcome
        data object NoLocalAttempt : Outcome
        data object AlreadyInConflict : Outcome
    }

    private val locks = java.util.concurrent.ConcurrentHashMap<String, Mutex>()

    private fun lockKey(accountId: String, attemptId: String) = "$accountId:$attemptId"

    /**
     * Fetch cloud metadata, then sync the current local Room attempt only.
     * A missing local attempt is never silently restored over another active
     * attempt. Network calls run on IO and the per-attempt mutex prevents
     * duplicate concurrent sync loops in one process.
     */
    suspend fun syncCurrent(
        context: Context,
        session: NativeSession,
        api: NativeApi,
    ): Outcome {
        require(session.userId.isNotBlank() && session.accessToken.isNotBlank())
        val app = context.applicationContext
        val db = NativeDatabase.get(app, session.userId)
        val local = withContext(Dispatchers.IO) { db.examAttempts().get(session.userId) }
            ?: return cloudOnlyOrEmpty(session, api)

        return locks.computeIfAbsent(lockKey(session.userId, local.attemptId)) { Mutex() }.withLock {
            val state = withContext(Dispatchers.IO) {
                NativeExamAttemptSyncStore.state(app, session.userId, local.attemptId)
            }
            if (state?.localConflictJson != null || state?.cloudConflictJson != null) {
                return@withLock Outcome.AlreadyInConflict
            }

            var revision = state?.serverRevision ?: 0L
            var completedOperation = false
            // At most two passes: if the learner edits during a request, the
            // acknowledged snapshot is followed by one fresh immutable write.
            repeat(2) {
                val latest = withContext(Dispatchers.IO) { db.examAttempts().get(session.userId) }
                    ?: return@withLock if (completedOperation) Outcome.Synced(revision, false) else Outcome.NoLocalAttempt
                if (latest.attemptId != local.attemptId) {
                    return@withLock if (completedOperation) Outcome.Synced(revision, true) else Outcome.NoLocalAttempt
                }

                val payload = latest.toCasPayload(session.userId)
                val status = payload.getString("status")
                val operation = withContext(Dispatchers.IO) {
                    NativeExamAttemptSyncStore.stage(app, session.userId, latest.attemptId, status, payload)
                }
                val response = withContext(Dispatchers.IO) {
                    api.syncExamAttemptCas(
                        session = session,
                        attemptId = operation.attemptId,
                        baseServerRevision = operation.baseServerRevision,
                        operationId = operation.operationId,
                        deviceId = deviceId(app),
                        status = operation.status,
                        payload = operation.payload,
                    )
                }
                when (response.optString("status")) {
                    "accepted", "already-applied" -> {
                        val acceptedRevision = response.optLong("serverRevision", -1L)
                        require(acceptedRevision > operation.baseServerRevision) {
                            "The server returned an invalid accepted revision."
                        }
                        val acknowledged = withContext(Dispatchers.IO) {
                            NativeExamAttemptSyncStore.acknowledge(
                                app, session.userId, operation, acceptedRevision,
                            )
                        }
                        revision = acceptedRevision
                        if (!acknowledged) {
                            // The server accepted this immutable operation, but the
                            // local CAS row no longer contains its operation ID. Do not
                            // report a clean sync or clear a newer pending operation.
                            return@withLock Outcome.QueuedForRetry(revision)
                        }
                        completedOperation = true
                        val after = withContext(Dispatchers.IO) { db.examAttempts().get(session.userId) }
                        if (after == null || after.attemptId != latest.attemptId ||
                            after.toCasPayload(session.userId).toString() == operation.payload.toString()
                        ) {
                            return@withLock Outcome.Synced(revision, false)
                        }
                    }
                    "conflict" -> {
                        val serverRevision = response.optLong("serverRevision", operation.baseServerRevision)
                            .coerceAtLeast(0L)
                        val cloudSnapshot = response.optJSONObject("cloudSnapshot")
                        val conflictLocal = withContext(Dispatchers.IO) {
                            db.examAttempts().get(session.userId)
                                ?.takeIf { it.attemptId == operation.attemptId }
                                ?.toCasPayload(session.userId)
                                ?: operation.payload
                        }
                        withContext(Dispatchers.IO) {
                            NativeExamAttemptSyncStore.recordConflict(
                                app,
                                session.userId,
                                operation.attemptId,
                                conflictLocal,
                                cloudSnapshot,
                                serverRevision,
                            )
                        }
                        return@withLock Outcome.Conflict(serverRevision)
                    }
                    else -> error("The exam sync service returned an unrecognised response.")
                }
            }
            Outcome.Synced(revision, followUpPending = true)
        }
    }

    /** Explicitly keep this device's latest working copy and retry from the observed cloud revision. */
    suspend fun keepLocalAfterConflict(
        context: Context,
        session: NativeSession,
        api: NativeApi,
    ): Outcome {
        val db = NativeDatabase.get(context.applicationContext, session.userId)
        val initial = withContext(Dispatchers.IO) { db.examAttempts().get(session.userId) }
            ?: return Outcome.NoLocalAttempt
        // Serialize conflict rebasing with sync and Keep-cloud resolution. Without
        // this lock, Keep-local could clear the conflict while Keep-cloud archives
        // and replaces the same active attempt (or vice versa).
        val rebased = locks.computeIfAbsent(lockKey(session.userId, initial.attemptId)) { Mutex() }.withLock {
            val local = withContext(Dispatchers.IO) { db.examAttempts().get(session.userId) }
                ?.takeIf { it.attemptId == initial.attemptId }
                ?: return@withLock null
            val payload = local.toCasPayload(session.userId)
            NativeExamAttemptSyncStore.rebaseLocalAfterConflict(
                context.applicationContext,
                session.userId,
                local.attemptId,
                payload.getString("status"),
                payload,
            )
        } ?: return Outcome.NoLocalAttempt
        return try {
            syncCurrent(context, session, api)
        } catch (_: Exception) {
            Outcome.QueuedForRetry(rebased.baseServerRevision)
        }
    }

    /**
     * Explicitly keep the latest cloud version after a conflict. The displaced
     * local attempt is archived before the active row changes, in one Room
     * transaction. A stale or incomplete conflict snapshot is rejected.
     */
    suspend fun keepCloudAfterConflict(
        context: Context,
        session: NativeSession,
        attemptId: String,
    ): Boolean {
        require(session.userId.isNotBlank() && attemptId.isNotBlank())
        val app = context.applicationContext
        val db = NativeDatabase.get(app, session.userId)
        return locks.computeIfAbsent(lockKey(session.userId, attemptId)) { Mutex() }.withLock {
            val local = withContext(Dispatchers.IO) { db.examAttempts().get(session.userId) }
                ?: return@withLock false
            if (local.attemptId != attemptId) return@withLock false
            val state = withContext(Dispatchers.IO) {
                NativeExamAttemptSyncStore.state(app, session.userId, attemptId)
            } ?: return@withLock false
            val expectedLocal = state.localConflictJson?.takeIf { it.isNotBlank() }
                ?: return@withLock false
            val expectedCloud = state.cloudConflictJson?.takeIf { it.isNotBlank() }
                ?: return@withLock false
            val revision = state.serverRevision
            require(revision > 0L) { "The cloud conflict has no valid server revision." }

            val cloudEnvelope = JSONObject(expectedCloud)
            val hasPayloadEnvelope = cloudEnvelope.optJSONObject("payload") != null
            val cloud = cloudEnvelope.optJSONObject("payload") ?: cloudEnvelope
            val cloudAttemptId = cloud.optString("attemptId", cloudEnvelope.optString("attemptId"))
            val cloudUserId = cloud.optString("userId", cloudEnvelope.optString("user_id", cloudEnvelope.optString("userId")))
            val status = cloud.optString("status", cloudEnvelope.optString("status"))
            require(cloudAttemptId == attemptId && (cloudUserId == session.userId || (hasPayloadEnvelope && cloudUserId.isBlank()))) {
                "The saved cloud conflict does not belong to this learner and attempt."
            }
            require(status == "active" || status == "submitted") {
                "The saved cloud attempt has an unsupported status."
            }
            require(cloud.optString("subject").isNotBlank() &&
                cloud.optString("paperJson").isNotBlank() && cloud.optString("questionsJson").isNotBlank()
            ) { "The cloud attempt is missing required exam content." }
            require(runCatching { JSONObject(cloud.getString("paperJson")) }.isSuccess) {
                "The cloud attempt contains an unreadable exam paper."
            }
            val cloudQuestions = runCatching { JSONArray(cloud.getString("questionsJson")) }.getOrElse {
                throw IllegalArgumentException("The cloud attempt contains unreadable exam questions.")
            }
            require((0 until cloudQuestions.length()).any { index ->
                val question = cloudQuestions.optJSONObject(index) ?: return@any false
                question.optString("id").isNotBlank() &&
                    question.optString("question").isNotBlank() &&
                    question.optInt("marks", 0) > 0
            }) { "The cloud attempt contains no readable exam questions." }
            require(runCatching { JSONObject(cloud.optString("answersJson", "{}")) }.isSuccess) {
                "The cloud attempt contains unreadable saved answers."
            }
            if (status == "submitted") {
                val reportJson = cloud.optString("reportJson")
                require(reportJson.isNotBlank() && runCatching { JSONObject(reportJson) }.isSuccess) {
                    "The submitted cloud attempt is missing a readable final report."
                }
            }
            require(cloud.toString().toByteArray(Charsets.UTF_8).size <= 900_000) {
                "The cloud attempt exceeds the native restore size limit."
            }

            val now = System.currentTimeMillis()
            val cloudAttempt = NativeExamAttemptEntity(
                accountId = session.userId,
                attemptId = attemptId,
                subject = cloud.optString("subject"),
                paperJson = cloud.optString("paperJson"),
                questionsJson = cloud.optString("questionsJson"),
                answersJson = cloud.optString("answersJson", "{}"),
                secondsLeft = cloud.optInt("secondsLeft", 0).coerceAtLeast(0),
                taking = cloud.optBoolean("taking", status == "active"),
                savedAt = cloud.optLong("savedAt", now),
                deadlineMillis = cloud.optLong("deadlineMillis", 0L).coerceAtLeast(0L),
                submissionPending = cloud.optBoolean("submissionPending", false),
                currentQuestionIndex = cloud.optInt("currentQuestionIndex", 0).coerceAtLeast(0),
                reportJson = if (cloud.isNull("reportJson")) null else cloud.optString("reportJson"),
            )
            val archive = NativeExamAttemptConflictArchiveEntity(
                archiveId = java.util.UUID.randomUUID().toString(),
                accountId = session.userId,
                attemptId = attemptId,
                localAttemptJson = local.toCasPayload(session.userId).toString(),
                cloudServerRevision = revision,
                archivedAt = now,
                resolution = "keep-cloud",
            )
            withContext(Dispatchers.IO) {
                db.examAttemptResolution().keepCloud(
                    accountId = session.userId,
                    attemptId = attemptId,
                    cloudRevision = revision,
                    expectedLocalConflict = expectedLocal,
                    expectedCloudConflict = expectedCloud,
                    archive = archive,
                    cloudAttempt = cloudAttempt,
                    updatedAt = now,
                )
            }
        }
    }

    /**
     * Preserve an archived local snapshot as a distinct recovery copy.
     *
     * Android currently has one active exam slot per learner, so this copy is
     * stored in its own table. It never replaces the active cloud attempt and
     * is not automatically sent to the server.
     */
    suspend fun recoverArchiveAsCopy(
        context: Context,
        session: NativeSession,
        archiveId: String,
    ): NativeExamAttemptRecoveryCopyEntity? {
        require(session.userId.isNotBlank() && archiveId.isNotBlank())
        val db = NativeDatabase.get(context.applicationContext, session.userId)
        val archive = withContext(Dispatchers.IO) {
            db.examAttemptConflictArchive().get(session.userId, archiveId)
        } ?: return null
        val payload = JSONObject(archive.localAttemptJson)
        require(payload.optString("userId") == session.userId &&
            payload.optString("attemptId") == archive.attemptId
        ) { "The archived attempt does not belong to this learner." }
        require(payload.optString("subject").isNotBlank() &&
            payload.optString("paperJson").isNotBlank() &&
            payload.optString("questionsJson").isNotBlank()
        ) { "The archived attempt is missing required exam content." }
        require(payload.toString().toByteArray(Charsets.UTF_8).size <= 900_000) {
            "The archived attempt exceeds the local recovery size limit."
        }
        val now = System.currentTimeMillis()
        val recoveredAttemptId = java.util.UUID.randomUUID().toString()
        payload.put("attemptId", recoveredAttemptId)
        payload.put("userId", session.userId)
        payload.put("savedAt", now)
        val copy = NativeExamAttemptRecoveryCopyEntity(
            recoveryId = java.util.UUID.randomUUID().toString(),
            accountId = session.userId,
            sourceArchiveId = archive.archiveId,
            originalAttemptId = archive.attemptId,
            recoveredAttemptId = recoveredAttemptId,
            payloadJson = payload.toString(),
            recoveredAt = now,
        )
        withContext(Dispatchers.IO) { db.examAttemptRecoveryCopies().insert(copy) }
        return copy
    }

    /**
     * Activate a previously recovered local copy only when the learner has no active
     * attempt. The copy remains in the recovery table, and no cloud write is performed.
     */
    suspend fun activateRecoveryCopyIfAbsent(
        context: Context,
        session: NativeSession,
        recoveryId: String,
    ): Boolean = withContext(Dispatchers.IO) {
        require(session.userId.isNotBlank() && recoveryId.isNotBlank())
        val db = NativeDatabase.get(context.applicationContext, session.userId)
        val copy = db.examAttemptRecoveryCopies().forAccount(session.userId)
            .firstOrNull { it.recoveryId == recoveryId } ?: return@withContext false
        val payload = JSONObject(copy.payloadJson)
        require(payload.optString("userId") == session.userId &&
            payload.optString("attemptId") == copy.recoveredAttemptId
        ) { "The recovery copy does not belong to this learner." }
        val status = payload.optString("status", "active")
        require(status == "active" || status == "submitted") {
            "The recovery copy has an unsupported exam status."
        }
        require(payload.optString("subject").isNotBlank() &&
            payload.optString("paperJson").isNotBlank() &&
            payload.optString("questionsJson").isNotBlank()
        ) { "The recovery copy is missing required exam content." }
        require(runCatching { JSONObject(payload.getString("paperJson")) }.isSuccess) {
            "The recovery copy contains an unreadable exam paper."
        }
        require(runCatching { JSONObject(payload.optString("answersJson", "{}")) }.isSuccess) {
            "The recovery copy contains unreadable saved answers."
        }
        if (status == "submitted") {
            val reportJson = payload.optString("reportJson")
            require(reportJson.isNotBlank() && runCatching { JSONObject(reportJson) }.isSuccess) {
                "The submitted recovery copy is missing a readable final report."
            }
        }
        require(payload.toString().toByteArray(Charsets.UTF_8).size <= 900_000) {
            "The recovery copy exceeds the native restore size limit."
        }
        val rawQuestions = org.json.JSONArray(payload.optString("questionsJson", "[]"))
        // Match the question-readability rules used by the exam UI before occupying
        // the learner's only active-attempt slot. A non-empty array can still contain
        // only malformed rows, which would otherwise strand the learner in a blank exam.
        val hasReadableQuestion = (0 until rawQuestions.length()).any { index ->
            val question = rawQuestions.optJSONObject(index) ?: return@any false
            question.optString("id").isNotBlank() &&
                question.optString("question").isNotBlank() &&
                question.optInt("marks", 0) > 0
        }
        require(hasReadableQuestion) { "The recovery copy contains no readable exam questions." }
        val attempt = NativeExamAttemptEntity(
            accountId = session.userId,
            attemptId = copy.recoveredAttemptId,
            subject = payload.optString("subject"),
            paperJson = payload.optString("paperJson"),
            questionsJson = payload.optString("questionsJson"),
            answersJson = payload.optString("answersJson", "{}"),
            secondsLeft = payload.optInt("secondsLeft", 0).coerceAtLeast(0),
            taking = payload.optBoolean("taking", status == "active"),
            savedAt = payload.optLong("savedAt", copy.recoveredAt),
            deadlineMillis = payload.optLong("deadlineMillis", 0L).coerceAtLeast(0L),
            submissionPending = payload.optBoolean("submissionPending", false),
            currentQuestionIndex = payload.optInt("currentQuestionIndex", 0).coerceIn(0, rawQuestions.length() - 1),
            reportJson = if (payload.isNull("reportJson")) null else payload.optString("reportJson"),
        )
        db.examAttempts().restoreIfAbsent(attempt)
    }

    /** Read cloud snapshots for an explicit restore picker. This method never writes local data. */
    suspend fun listCloudSnapshots(session: NativeSession, api: NativeApi): List<CloudAttemptPreview> {
        val rows = withContext(Dispatchers.IO) { api.loadMyExamAttemptSnapshots(session) }
        return buildList {
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                if (row.optString("user_id") != session.userId) continue
                val id = row.optString("attempt_id")
                val revision = row.optLong("server_revision", 0L)
                val status = row.optString("status")
                val payload = row.optJSONObject("payload")
                if (id.isBlank() || revision <= 0L || status !in setOf("active", "submitted") ||
                    payload == null || payload.optString("attemptId") != id ||
                    payload.optString("userId") != session.userId ||
                    payload.optString("status") != status
                ) continue
                add(
                    CloudAttemptPreview(
                        attemptId = id,
                        serverRevision = revision,
                        status = status,
                        subject = payload.optString("subject", "Exam attempt"),
                        updatedAt = row.optString("updated_at"),
                    ),
                )
            }
        }
    }

    /**
     * Explicit learner-requested restore. It refuses to replace any local
     * active attempt and records the cloud revision as the new CAS base.
     */
    suspend fun restoreCloudSnapshot(
        context: Context,
        session: NativeSession,
        cloudRow: JSONObject,
    ): Boolean = withContext(Dispatchers.IO) {
        require(cloudRow.optString("user_id") == session.userId) {
            "This cloud attempt belongs to a different learner."
        }
        val attemptId = cloudRow.optString("attempt_id")
        val revision = cloudRow.optLong("server_revision", 0L)
        val status = cloudRow.optString("status")
        val payload = cloudRow.optJSONObject("payload")
            ?: throw IllegalArgumentException("The cloud attempt has no valid snapshot.")
        require(attemptId.isNotBlank() && revision > 0L)
        require(status == "active" || status == "submitted")
        require(payload.optString("userId") == session.userId)
        require(payload.optString("attemptId") == attemptId && payload.optString("status") == status)
        require(payload.optString("subject").isNotBlank())
        require(payload.optString("paperJson").isNotBlank() && payload.optString("questionsJson").isNotBlank()) {
            "The cloud attempt is missing its paper or question data."
        }
        // Validate everything the exam screen parses before writing the active
        // row. Otherwise a malformed cloud payload can occupy the only local slot
        // and then fail when applyCloudPayload tries to open it.
        require(runCatching { JSONObject(payload.getString("paperJson")) }.isSuccess) {
            "The cloud attempt contains an unreadable exam paper."
        }
        val rawQuestions = runCatching { JSONArray(payload.getString("questionsJson")) }.getOrElse {
            throw IllegalArgumentException("The cloud attempt contains unreadable exam questions.")
        }
        val hasReadableQuestion = (0 until rawQuestions.length()).any { index ->
            val question = rawQuestions.optJSONObject(index) ?: return@any false
            question.optString("id").isNotBlank() &&
                question.optString("question").isNotBlank() &&
                question.optInt("marks", 0) > 0
        }
        require(hasReadableQuestion) { "The cloud attempt contains no readable exam questions." }
        require(runCatching { JSONObject(payload.optString("answersJson", "{}")) }.isSuccess) {
            "The cloud attempt contains unreadable saved answers."
        }
        if (status == "submitted") {
            val reportJson = payload.optString("reportJson")
            require(reportJson.isNotBlank() && runCatching { JSONObject(reportJson) }.isSuccess) {
                "The submitted cloud attempt is missing a readable final report and cannot be safely restored."
            }
        }
        require(payload.toString().toByteArray(Charsets.UTF_8).size <= 900_000) {
            "The cloud attempt exceeds the native restore size limit."
        }

        val attempt = NativeExamAttemptEntity(
            accountId = session.userId,
            attemptId = attemptId,
            subject = payload.optString("subject"),
            paperJson = payload.optString("paperJson"),
            questionsJson = payload.optString("questionsJson"),
            answersJson = payload.optString("answersJson", "{}"),
            secondsLeft = payload.optInt("secondsLeft", 0).coerceAtLeast(0),
            taking = payload.optBoolean("taking", status == "active"),
            savedAt = payload.optLong("savedAt", System.currentTimeMillis()),
            deadlineMillis = payload.optLong("deadlineMillis", 0L).coerceAtLeast(0L),
            submissionPending = payload.optBoolean("submissionPending", false),
            currentQuestionIndex = payload.optInt("currentQuestionIndex", 0).coerceAtLeast(0),
            reportJson = if (payload.isNull("reportJson")) null else payload.optString("reportJson"),
        )
        val db = NativeDatabase.get(context.applicationContext, session.userId)
        val inserted = db.examAttempts().restoreIfAbsent(attempt)
        if (inserted) {
            db.examAttemptSync().save(
                NativeExamAttemptSyncStateEntity(
                    accountId = session.userId,
                    attemptId = attemptId,
                    serverRevision = revision,
                    updatedAt = System.currentTimeMillis(),
                ),
            )
        }
        inserted
    }

    private suspend fun cloudOnlyOrEmpty(session: NativeSession, api: NativeApi): Outcome {
        val rows = withContext(Dispatchers.IO) { api.loadMyExamAttemptSnapshots(session) }
        val ids = buildList {
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                val id = row.optString("attempt_id")
                val revision = row.optLong("server_revision", 0L)
                val status = row.optString("status")
                val payload = row.optJSONObject("payload")
                if (id.isNotBlank() && revision > 0L &&
                    status in setOf("active", "submitted") &&
                    row.optString("user_id") == session.userId &&
                    payload?.optString("attemptId") == id &&
                    payload.optString("userId") == session.userId &&
                    payload.optString("status") == status
                ) add(id)
            }
        }
        return if (ids.isEmpty()) Outcome.NoLocalAttempt else Outcome.CloudOnly(ids)
    }

    private fun NativeExamAttemptEntity.toCasPayload(accountId: String): JSONObject {
        val submitted = !reportJson.isNullOrBlank()
        return JSONObject()
            .put("userId", accountId)
            .put("attemptId", attemptId)
            .put("status", if (submitted) "submitted" else "active")
            .put("subject", subject)
            .put("paperJson", paperJson)
            .put("questionsJson", questionsJson)
            .put("answersJson", answersJson)
            .put("secondsLeft", secondsLeft)
            .put("taking", taking)
            .put("savedAt", savedAt)
            .put("deadlineMillis", deadlineMillis)
            .put("submissionPending", submissionPending)
            .put("currentQuestionIndex", currentQuestionIndex)
            .put("reportJson", reportJson ?: JSONObject.NULL)
    }

    private fun deviceId(context: Context): String {
        val androidId = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        return androidId?.takeIf { it.isNotBlank() } ?: "android-device-unknown"
    }
}
