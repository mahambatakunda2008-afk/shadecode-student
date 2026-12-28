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
 * Cloud-only attempts are deliberately reported, not imported: importing into
 * the one-active-attempt Room table requires an explicit learner choice and a
 * complete, versioned payload decoder.
 */
object NativeExamAttemptCasCoordinator {
    sealed interface Outcome {
        data class Synced(val serverRevision: Long, val followUpPending: Boolean) : Outcome
        data class Conflict(val serverRevision: Long) : Outcome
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
                        withContext(Dispatchers.IO) {
                            NativeExamAttemptSyncStore.acknowledge(
                                app, session.userId, operation, acceptedRevision,
                            )
                        }
                        revision = acceptedRevision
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
                        withContext(Dispatchers.IO) {
                            NativeExamAttemptSyncStore.recordConflict(
                                app,
                                session.userId,
                                operation.attemptId,
                                operation.payload,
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

    private suspend fun cloudOnlyOrEmpty(session: NativeSession, api: NativeApi): Outcome {
        val rows = withContext(Dispatchers.IO) { api.loadMyExamAttemptSnapshots(session) }
        val ids = buildList {
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                val id = row.optString("attempt_id")
                if (id.isNotBlank()) add(id)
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
            .put("reportJson", reportJson?.let { JSONObject.quote(it) } ?: JSONObject.NULL)
    }

    private fun deviceId(context: Context): String {
        val androidId = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        return androidId?.takeIf { it.isNotBlank() } ?: "android-device-unknown"
    }
}
