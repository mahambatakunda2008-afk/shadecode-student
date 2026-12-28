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
    sealed interface Outcome {
        data class Synced(val serverRevision: Long, val followUpPending: Boolean) : Outcome
        data class Conflict(val serverRevision: Long) : Outcome
        data class QueuedForRetry(val serverRevision: Long) : Outcome
        data object NoLocalAttempt : Outcome
        data object AlreadyInConflict : Outcome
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
                        if (latest.toCasPayload().toString() == operation.payload.toString()) {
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

    companion object {
        private val locks = ConcurrentHashMap<String, Mutex>()

        private fun defaultDeviceId(): String {
            val material = "${System.getProperty("os.name")}: ${System.getProperty("user.home")}"
            val digest = MessageDigest.getInstance("SHA-256").digest(material.toByteArray(Charsets.UTF_8))
            return "windows-" + UUID.nameUUIDFromBytes(digest).toString()
        }
    }
}
