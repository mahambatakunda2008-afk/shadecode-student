package com.shadecode.student

import android.content.Context
import org.json.JSONObject
import java.util.UUID

/**
 * Local durability boundary for cross-device exam sync.
 *
 * The existing exam_attempts row remains the learner's working copy. This
 * table records the exact immutable request being retried, its server base
 * revision, and both sides of a conflict until the learner resolves it.
 */
object NativeExamAttemptSyncStore {
    data class PendingOperation(
        val attemptId: String,
        val operationId: String,
        val baseServerRevision: Long,
        val status: String,
        val payload: JSONObject,
    )

    private fun dao(context: Context, accountId: String) =
        NativeDatabase.get(context, accountId).examAttemptSync()

    /**
     * Persist a request before network I/O. If an operation is already pending,
     * return that exact request so reconnect retries cannot change its identity
     * or payload. A newer local edit remains in exam_attempts and is staged
     * after this operation is acknowledged.
     */
    suspend fun stage(
        context: Context,
        accountId: String,
        attemptId: String,
        status: String,
        payload: JSONObject,
    ): PendingOperation {
        require(accountId.isNotBlank() && attemptId.isNotBlank())
        require(status == "active" || status == "submitted")
        require(payload.optString("attemptId") == attemptId)
        require(payload.optString("userId") == accountId)
        require(payload.optString("status") == status)
        require(payload.toString().toByteArray(Charsets.UTF_8).size <= 900_000)

        val store = dao(context, accountId)
        val existing = store.get(accountId, attemptId)
        if (existing?.operationId != null &&
            existing.baseServerRevision != null &&
            existing.pendingStatus != null &&
            !existing.pendingPayloadJson.isNullOrBlank()
        ) {
            return PendingOperation(
                attemptId = attemptId,
                operationId = existing.operationId,
                baseServerRevision = existing.baseServerRevision,
                status = existing.pendingStatus,
                payload = JSONObject(existing.pendingPayloadJson),
            )
        }

        val revision = existing?.serverRevision ?: 0L
        val operationId = UUID.randomUUID().toString()
        store.save(
            NativeExamAttemptSyncStateEntity(
                accountId = accountId,
                attemptId = attemptId,
                serverRevision = revision,
                operationId = operationId,
                baseServerRevision = revision,
                pendingStatus = status,
                pendingPayloadJson = payload.toString(),
                localConflictJson = existing?.localConflictJson,
                cloudConflictJson = existing?.cloudConflictJson,
                updatedAt = System.currentTimeMillis(),
            ),
        )
        return PendingOperation(attemptId, operationId, revision, status, JSONObject(payload.toString()))
    }

    /** Returns false when a newer operation replaced the one being acknowledged. */
    suspend fun acknowledge(
        context: Context,
        accountId: String,
        operation: PendingOperation,
        acceptedServerRevision: Long,
    ): Boolean {
        require(acceptedServerRevision > operation.baseServerRevision)
        return dao(context, accountId).acknowledge(
            accountId = accountId,
            attemptId = operation.attemptId,
            operationId = operation.operationId,
            acceptedRevision = acceptedServerRevision,
            updatedAt = System.currentTimeMillis(),
        ) == 1
    }

    suspend fun recordConflict(
        context: Context,
        accountId: String,
        attemptId: String,
        localSnapshot: JSONObject,
        cloudSnapshot: JSONObject?,
        serverRevision: Long,
    ) {
        require(serverRevision >= 0)
        val store = dao(context, accountId)
        val current = store.get(accountId, attemptId)
        store.save(
            NativeExamAttemptSyncStateEntity(
                accountId = accountId,
                attemptId = attemptId,
                serverRevision = serverRevision,
                operationId = current?.operationId,
                baseServerRevision = current?.baseServerRevision,
                pendingStatus = current?.pendingStatus,
                pendingPayloadJson = current?.pendingPayloadJson,
                localConflictJson = localSnapshot.toString(),
                cloudConflictJson = cloudSnapshot?.toString(),
                updatedAt = System.currentTimeMillis(),
            ),
        )
    }

    /** Explicit "keep local" resolution creates a fresh operation at the observed cloud revision. */
    suspend fun rebaseLocalAfterConflict(
        context: Context,
        accountId: String,
        attemptId: String,
        status: String,
        latestLocalPayload: JSONObject,
    ): PendingOperation {
        require(status == "active" || status == "submitted")
        val store = dao(context, accountId)
        val current = requireNotNull(store.get(accountId, attemptId)) {
            "There is no saved sync conflict to resolve."
        }
        require(!current.localConflictJson.isNullOrBlank()) {
            "The local conflict snapshot is missing."
        }
        val cloudWasSubmitted = current.cloudConflictJson?.let { raw ->
            runCatching {
                val envelope = JSONObject(raw)
                envelope.optString("status") == "submitted" ||
                    envelope.optJSONObject("payload")?.optString("status") == "submitted"
            }.getOrDefault(false)
        } ?: false
        require(!cloudWasSubmitted || status == "submitted") {
            "A submitted cloud attempt is terminal and cannot be reopened as active."
        }
        require(latestLocalPayload.optString("attemptId") == attemptId)
        require(latestLocalPayload.optString("userId") == accountId)
        require(latestLocalPayload.optString("status") == status)
        require(latestLocalPayload.toString().toByteArray(Charsets.UTF_8).size <= 900_000) {
            "Exam attempt snapshot exceeds the 900 KB sync limit."
        }
        val opId = UUID.randomUUID().toString()
        val revision = current.serverRevision
        store.save(
            current.copy(
                operationId = opId,
                baseServerRevision = revision,
                pendingStatus = status,
                pendingPayloadJson = latestLocalPayload.toString(),
                localConflictJson = null,
                cloudConflictJson = null,
                updatedAt = System.currentTimeMillis(),
            ),
        )
        return PendingOperation(attemptId, opId, revision, status, JSONObject(latestLocalPayload.toString()))
    }

    suspend fun state(context: Context, accountId: String, attemptId: String) =
        dao(context, accountId).get(accountId, attemptId)
}
