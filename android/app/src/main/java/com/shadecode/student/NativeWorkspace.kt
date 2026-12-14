package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

object NativeWorkspaceIdentity {
    private const val PREFIX = "workspace:"

    fun newId(): String = PREFIX + UUID.randomUUID().toString()

    fun isValid(value: String): Boolean {
        if (!value.startsWith(PREFIX)) return false
        val uuid = value.removePrefix(PREFIX)
        return runCatching { UUID.fromString(uuid).toString() == uuid.lowercase() }.getOrDefault(false)
    }

    fun normalizeLabel(value: String): String =
        value.trim().replace(Regex("\\s+"), " ").take(64).ifBlank { "Learner workspace" }
}

data class NativeWorkspaceRecord(
    val workspaceId: String,
    val recordId: String,
    val entity: String,
    val payloadJson: String,
    val updatedAt: Long,
    val schemaVersion: Int,
)

class NativeWorkspaceRepository(
    private val database: NativeDatabase,
    private val store: NativeStore,
) {
    private val dao get() = database.workspaces()

    suspend fun allWorkspaces(): List<NativeWorkspaceEntity> = dao.allWorkspaces()

    suspend fun getOrCreateActiveWorkspace(): NativeWorkspaceEntity {
        val rememberedId = store.readActiveWorkspaceId()
        if (rememberedId != null) {
            dao.getWorkspace(rememberedId)?.let { return it }
        }
        return createWorkspace("Learner workspace", activate = true)
    }

    suspend fun createWorkspace(
        label: String = "Learner workspace",
        activate: Boolean = true,
    ): NativeWorkspaceEntity {
        val now = System.currentTimeMillis()
        val workspace = NativeWorkspaceEntity(
            workspaceId = NativeWorkspaceIdentity.newId(),
            label = NativeWorkspaceIdentity.normalizeLabel(label),
            createdAt = now,
            updatedAt = now,
        )
        dao.insertWorkspace(workspace)
        if (activate) store.saveActiveWorkspaceId(workspace.workspaceId)
        return requireNotNull(dao.getWorkspace(workspace.workspaceId))
    }

    suspend fun activateWorkspace(workspaceId: String) {
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        requireNotNull(dao.getWorkspace(workspaceId)) { "Workspace does not exist on this device." }
        store.saveActiveWorkspaceId(workspaceId)
    }

    suspend fun put(
        workspaceId: String,
        recordId: String,
        entity: String,
        payloadJson: String,
        updatedAt: Long = System.currentTimeMillis(),
    ) {
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        requireNotNull(dao.getWorkspace(workspaceId)) { "Workspace does not exist on this device." }
        require(recordId.isNotBlank() && recordId.length <= 512) { "Invalid workspace record ID." }
        require(entity.isNotBlank() && entity.length <= 128) { "Invalid workspace record type." }
        require(payloadJson.length <= MAX_RECORD_JSON_CHARS) { "Workspace record is too large." }
        require(updatedAt >= 0) { "Invalid workspace record timestamp." }
        require(isJsonContainer(payloadJson)) { "Workspace record payload must be a JSON object or array." }
        dao.putRecord(
            NativeWorkspaceRecordEntity(
                workspaceId = workspaceId,
                recordId = recordId,
                entity = entity,
                payloadJson = payloadJson,
                updatedAt = updatedAt,
                schemaVersion = 1,
            ),
        )
    }

    suspend fun get(workspaceId: String, recordId: String): NativeWorkspaceRecord? {
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        val row = dao.getRecord(workspaceId, recordId) ?: return null
        return row.toRecord()
    }

    suspend fun records(workspaceId: String): List<NativeWorkspaceRecord> {
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        requireNotNull(dao.getWorkspace(workspaceId)) { "Workspace does not exist on this device." }
        return dao.records(workspaceId).map { it.toRecord() }
    }

    private fun NativeWorkspaceRecordEntity.toRecord() = NativeWorkspaceRecord(
        workspaceId = workspaceId,
        recordId = recordId,
        entity = entity,
        payloadJson = payloadJson,
        updatedAt = updatedAt,
        schemaVersion = schemaVersion,
    )

    private fun isJsonContainer(value: String): Boolean =
        runCatching {
            when (value.trim().firstOrNull()) {
                '{' -> JSONObject(value)
                '[' -> JSONArray(value)
                else -> throw IllegalArgumentException("Expected JSON object or array.")
            }
            true
        }.getOrDefault(false)

    companion object {
        const val MAX_RECORD_JSON_CHARS = 10 * 1024 * 1024
    }
}
