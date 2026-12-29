package com.shadecode.student.desktop

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

internal class DesktopExamAttemptCasCoordinator(
    private val store: DesktopExamAttemptStore,
    private val api: DesktopNativeExamApi,
    private val deviceId: String = defaultDeviceId(),
) {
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
        data object NoLocalAttempt : Outcome
        data object AlreadyInConflict : Outcome
    }

    /** Cloud catalogue is owner-scoped by the RPC; local copies are omitted from the restore picker. */
    suspend fun listCloudAttempts(learnerId: String): List<CloudAttemptPreview> {
        require(learnerId.isNotBlank())
        val rows = api.loadMyExamAttemptSnapshots(learnerId)
        val localIds = store.list(learnerId).map { it.attemptId }.toSet()
        return buildList {
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                val id = row.optString("attempt_id")
                val revision = row.optLong("server_revision", 0L)
                val status = row.optString("status")
                val payload = row.optJSONObject("payload")
                if (id.isBlank() || id in localIds || revision <= 0L ||
                    status !in setOf("active", "submitted") ||
                    row.optString("user_id") != learnerId ||
                    payload == null || payload.optString("attemptId") != id ||
                    payload.optString("userId") != learnerId ||
                    payload.optString("status") != status
                ) continue
                val subject = payload.optString("subject")
                if (subject.isBlank()) continue
                add(CloudAttemptPreview(
                    attemptId = id,
                    serverRevision = revision,
                    status = status,
                    subject = subject,
                    updatedAt = row.optString("updated_at"),
                ))
            }
        }
    }

    /** Restore one selected cloud snapshot after strict validation; existing local work is never overwritten. */
    suspend fun restoreCloudAttempt(learnerId: String, attemptId: String): Boolean {
        require(learnerId.isNotBlank() && attemptId.isNotBlank())
        if (store.get(learnerId, attemptId) != null) return false
        val rows = api.loadMyExamAttemptSnapshots(learnerId)
        val row = (0 until rows.length()).asSequence()
            .mapNotNull { rows.optJSONObject(it) }
            .firstOrNull { it.optString("attempt_id") == attemptId }
            ?: return false
        require(row.optString("user_id") == learnerId) { "This cloud attempt belongs to a different learner." }
        val revision = row.optLong("server_revision", 0L)
        val status = row.optString("status")
        val payload = row.optJSONObject("payload")
            ?: throw IllegalArgumentException("The cloud attempt has no valid snapshot.")
        require(revision > 0L && status in setOf("active", "submitted"))
        require(payload.optString("userId") == learnerId &&
            payload.optString("attemptId") == attemptId &&
            payload.optString("status") == status)
        require(payload.optString("subject").isNotBlank())
        val paperJson = payload.optString("paperJson")
        val questionsJson = payload.optString("questionsJson")
        val answersJson = payload.optString("answersJson", "{}")
        val reportJson = if (payload.isNull("reportJson")) null else payload.optString("reportJson")
        require(runCatching { JSONObject(paperJson) }.isSuccess)
        require(runCatching { org.json.JSONArray(questionsJson) }.isSuccess)
        require(runCatching { JSONObject(answersJson) }.isSuccess)
        require(status != "submitted" || reportJson?.let { runCatching { JSONObject(it) }.isSuccess } == true) {
            "The submitted cloud attempt is missing its valid final report."
        }
        require(payload.toString().toByteArray(Charsets.UTF_8).size <= 900_000) {
            "The cloud attempt exceeds the Windows restore size limit."
        }
        val savedAt = payload.optLong("savedAt", System.currentTimeMillis()).coerceAtLeast(0L)
        val deadline = payload.optLong("deadlineMillis", 0L).coerceAtLeast(0L)
        val secondsLeft = payload.optInt("secondsLeft", 0).coerceAtLeast(0)
        val taking = status == "active" && payload.optBoolean("taking", false) && secondsLeft > 0 && deadline > 0L
        val attempt = DesktopExamAttempt(
            learnerId = learnerId,
            attemptId = attemptId,
            subject = payload.optString("subject"),
            paperJson = paperJson,
            questionsJson = questionsJson,
            answersJson = answersJson,
            remainingSeconds = if (taking) secondsLeft else 0,
            taking = taking,
            startedAtEpochMillis = savedAt,
            deadlineEpochMillis = if (taking) deadline else 0L,
            currentQuestionIndex = payload.optInt("currentQuestionIndex", 0).coerceAtLeast(0),
            status = if (status == "submitted") DesktopExamAttempt.Status.SUBMITTED else DesktopExamAttempt.Status.ACTIVE,
            reportJson = reportJson,
            updatedAtEpochMillis = savedAt,
            serverRevision = revision,
        )
        return store.restoreIfAbsent(attempt)
    }

    suspend fun syncCurrent(learnerId: String, attemptId: String): Outcome {
        require(learnerId.isNotBlank() && attemptId.isNotBlank())
        val key = "$learnerId:$attemptId"
        return locks.computeIfAbsent(key) { Mutex() }.withLock {
            var revision = 0L
            var completed = false
            repeat(2) {
                val current = try {
                    store.get(learnerId, attemptId)
                } catch (_: Exception) {
                    return@withLock Outcome.QueuedForRetry(revision)
                } ?: return@withLock if (completed) Outcome.Synced(revision, false) else Outcome.NoLocalAttempt

                revision = current.serverRevision
                if ((current.localConflictJson != null || current.cloudConflictJson != null) &&
                    current.pendingOperationId == null
                ) return@withLock Outcome.AlreadyInConflict

                val payload = current.toCasPayload()
                val operation = try {
                    store.stageSync(
                        learnerId = learnerId,
                        attemptId = attemptId,
                        status = payload.getString("status"),
                        payload = payload,
                    )
                } catch (_: Exception) {
                    return@withLock Outcome.QueuedForRetry(revision)
                }

                val response = try {
                    api.syncAttemptCas(
                        learnerId = learnerId,
                        attemptId = operation.attemptId,
                        baseServerRevision = operation.baseServerRevision,
                        operationId = operation.operationId,
                        deviceId = deviceId,
                        status = operation.status,
                        payload = operation.payload,
                    )
                } catch (_: Exception) {
                    return@withLock Outcome.QueuedForRetry(operation.baseServerRevision)
                }

                when (response.optString("status")) {
                    "accepted", "already-applied" -> {
                        val acceptedRevision = response.getLong("serverRevision")
                        val acknowledged = try {
                            store.acknowledgeSync(learnerId, attemptId, operation.operationId, acceptedRevision)
                        } catch (_: Exception) {
                            false
                        }
                        if (!acknowledged) return@withLock Outcome.QueuedForRetry(operation.baseServerRevision)
                        revision = acceptedRevision
                        completed = true
                        val latest = store.get(learnerId, attemptId)
                            ?: return@withLock Outcome.Synced(revision, false)
                        if (casPayloadContentMatches(latest.toCasPayload(), operation.payload)) {
                            return@withLock Outcome.Synced(revision, false)
                        }
                    }
                    "conflict" -> {
                        val cloud = response.optJSONObject("cloudSnapshot")
                        val cloudRevision = response.optLong("serverRevision", -1L)
                        if (cloudRevision < 0L) return@withLock Outcome.QueuedForRetry(operation.baseServerRevision)
                        return@withLock try {
                            store.recordSyncConflict(learnerId, attemptId, cloud, cloudRevision)
                            Outcome.Conflict(cloudRevision)
                        } catch (_: Exception) {
                            Outcome.QueuedForRetry(operation.baseServerRevision)
                        }
                    }
                    else -> return@withLock Outcome.QueuedForRetry(operation.baseServerRevision)
                }
            }
            if (completed) Outcome.Synced(revision, followUpPending = true)
            else Outcome.QueuedForRetry(revision)
        }
    }

    /** Explicit learner choice. The local snapshot remains in place until the rebased write is accepted. */
    suspend fun keepLocalAfterConflict(learnerId: String, attemptId: String): Outcome {
        val current = store.get(learnerId, attemptId) ?: return Outcome.NoLocalAttempt
        val payload = current.toCasPayload()
        return try {
            store.rebaseLocalAfterConflict(
                learnerId = learnerId,
                attemptId = attemptId,
                status = payload.getString("status"),
                latestLocalPayload = payload,
            )
            syncCurrent(learnerId, attemptId)
        } catch (_: Exception) {
            Outcome.QueuedForRetry(current.serverRevision)
        }
    }

    /** Keep the exact cloud conflict snapshot, archiving the unchanged local attempt atomically. */
    suspend fun keepCloudAfterConflict(learnerId: String, attemptId: String): Boolean {
        require(learnerId.isNotBlank() && attemptId.isNotBlank())
        val current = store.get(learnerId, attemptId) ?: return false
        val envelopeJson = current.cloudConflictJson ?: return false
        val revision = current.serverRevision
        require(revision > 0L) { "The cloud conflict has no valid server revision." }
        val envelope = JSONObject(envelopeJson)
        val payload = envelope.optJSONObject("payload") ?: envelope
        val cloudUserId = payload.optString("userId", envelope.optString("user_id", envelope.optString("userId")))
        val status = payload.optString("status", envelope.optString("status"))
        require(payload.optString("attemptId", envelope.optString("attempt_id")) == attemptId) {
            "The saved cloud conflict belongs to a different attempt."
        }
        require(cloudUserId == learnerId) { "The saved cloud conflict belongs to a different learner." }
        require(status == "active" || status == "submitted") { "The cloud attempt has an unsupported status." }
        val subject = payload.optString("subject")
        val paperJson = payload.optString("paperJson")
        val questionsJson = payload.optString("questionsJson")
        val answersJson = payload.optString("answersJson", "{}")
        val reportJson = if (payload.isNull("reportJson")) null else payload.optString("reportJson")
        require(subject.isNotBlank() && runCatching { JSONObject(paperJson) }.isSuccess &&
            runCatching { org.json.JSONArray(questionsJson) }.isSuccess &&
            runCatching { JSONObject(answersJson) }.isSuccess
        ) { "The cloud attempt is missing valid exam content." }
        require(status != "submitted" || reportJson?.let { runCatching { JSONObject(it) }.isSuccess } == true) {
            "The submitted cloud attempt is missing its valid final report."
        }
        require(payload.toString().toByteArray(Charsets.UTF_8).size <= 900_000) {
            "The cloud attempt exceeds the Windows restore size limit."
        }
        val savedAt = payload.optLong("savedAt", System.currentTimeMillis()).coerceAtLeast(0L)
        val deadline = payload.optLong("deadlineMillis", 0L).coerceAtLeast(0L)
        val seconds = payload.optInt("secondsLeft", 0).coerceAtLeast(0)
        val taking = status == "active" && payload.optBoolean("taking", false) && seconds > 0 && deadline > 0L
        val cloudAttempt = DesktopExamAttempt(
            learnerId = learnerId,
            attemptId = attemptId,
            subject = subject,
            paperJson = paperJson,
            questionsJson = questionsJson,
            answersJson = answersJson,
            remainingSeconds = if (taking) seconds else 0,
            taking = taking,
            startedAtEpochMillis = savedAt,
            deadlineEpochMillis = if (taking) deadline else 0L,
            currentQuestionIndex = payload.optInt("currentQuestionIndex", 0).coerceAtLeast(0),
            status = if (status == "submitted") DesktopExamAttempt.Status.SUBMITTED else DesktopExamAttempt.Status.ACTIVE,
            reportJson = reportJson,
            updatedAtEpochMillis = savedAt,
            serverRevision = revision,
        )
        return store.keepCloudAfterConflict(
            learnerId = learnerId,
            attemptId = attemptId,
            expectedLocal = current,
            expectedCloudSnapshotJson = envelopeJson,
            cloudServerRevision = revision,
            cloudAttempt = cloudAttempt,
        )
    }

    private fun DesktopExamAttempt.toCasPayload(): JSONObject {
        val submitted = reportJson != null
        return JSONObject()
            .put("userId", learnerId)
            .put("attemptId", attemptId)
            .put("status", if (submitted) "submitted" else "active")
            .put("subject", subject)
            .put("paperJson", paperJson)
            .put("questionsJson", questionsJson)
            .put("answersJson", answersJson)
            .put("secondsLeft", remainingSeconds)
            .put("taking", taking)
            .put("savedAt", updatedAtEpochMillis)
            .put("deadlineMillis", deadlineEpochMillis)
            .put("submissionPending", false)
            .put("currentQuestionIndex", currentQuestionIndex)
            .put("reportJson", reportJson ?: JSONObject.NULL)
    }

    internal fun casPayloadContentMatches(left: JSONObject, right: JSONObject): Boolean {
        val leftCopy = JSONObject(left.toString()).apply { remove("savedAt") }
        val rightCopy = JSONObject(right.toString()).apply { remove("savedAt") }
        return leftCopy.similar(rightCopy)
    }

    companion object {
        private val locks = ConcurrentHashMap<String, Mutex>()

        private fun defaultDeviceId(): String {
            val material = "${System.getProperty("os.name")}: ${System.getProperty("user.home")}"
            val digest = MessageDigest.getInstance("SHA-256").digest(material.toByteArray(Charsets.UTF_8))
            return "windows-" + UUID.nameUUIDFromBytes(digest).toString()
        }
    }
}
