package com.shadecode.student

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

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

data class NativeWorkspaceSummary(
    val workspaceId: String,
    val label: String,
    val createdAt: Long,
    val updatedAt: Long,
)

data class NativeWorkspaceRecord(
    val workspaceId: String,
    val recordId: String,
    val entity: String,
    val payloadJson: String,
    val updatedAt: Long,
    val schemaVersion: Int,
)

class NativeWorkspaceRepository(
    private val context: Context,
    private val store: NativeStore,
) {
    suspend fun allWorkspaces(): List<NativeWorkspaceSummary> = store.readLocalWorkspaces()

    suspend fun getOrCreateActiveWorkspace(): NativeWorkspaceSummary = creationMutex.withLock {
        val registry = store.readLocalWorkspaces()
        val activeId = store.readActiveWorkspaceId()
        val active = registry.firstOrNull { it.workspaceId == activeId }
        if (active != null) {
            ensureWorkspaceDatabase(active)
            active
        } else {
            createWorkspaceInternal("Learner workspace", activate = true)
        }
    }

    suspend fun createWorkspace(
        label: String = "Learner workspace",
        activate: Boolean = true,
    ): NativeWorkspaceSummary = creationMutex.withLock {
        createWorkspaceInternal(label, activate)
    }

    private suspend fun createWorkspaceInternal(
        label: String,
        activate: Boolean,
    ): NativeWorkspaceSummary {
        val now = System.currentTimeMillis()
        val workspace = NativeWorkspaceSummary(
            workspaceId = NativeWorkspaceIdentity.newId(),
            label = NativeWorkspaceIdentity.normalizeLabel(label),
            createdAt = now,
            updatedAt = now,
        )
        ensureWorkspaceDatabase(workspace)
        val registry = store.readLocalWorkspaces()
        store.saveLocalWorkspaces(registry + workspace)
        if (activate) store.saveActiveWorkspaceId(workspace.workspaceId)
        return workspace
    }

    suspend fun activateWorkspace(workspaceId: String) {
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        require(store.readLocalWorkspaces().any { it.workspaceId == workspaceId }) {
            "Workspace does not exist on this device."
        }
        store.saveActiveWorkspaceId(workspaceId)
    }

    suspend fun put(
        workspaceId: String,
        recordId: String,
        entity: String,
        payloadJson: String,
        updatedAt: Long = System.currentTimeMillis(),
    ) {
        requireWorkspaceRegistered(workspaceId)
        require(recordId.isNotBlank() && recordId.length <= 512) { "Invalid workspace record ID." }
        require(entity.isNotBlank() && entity.length <= 128) { "Invalid workspace record type." }
        require(payloadJson.length <= MAX_RECORD_JSON_CHARS) { "Workspace record is too large." }
        require(updatedAt >= 0) { "Invalid workspace record timestamp." }
        require(isJsonContainer(payloadJson)) { "Workspace record payload must be a JSON object or array." }
        NativeDatabase.getForWorkspace(context, workspaceId).workspaces().putRecord(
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
        requireWorkspaceRegistered(workspaceId)
        val row = NativeDatabase.getForWorkspace(context, workspaceId)
            .workspaces().getRecord(workspaceId, recordId) ?: return null
        return row.toRecord()
    }

    suspend fun records(workspaceId: String): List<NativeWorkspaceRecord> {
        requireWorkspaceRegistered(workspaceId)
        return NativeDatabase.getForWorkspace(context, workspaceId)
            .workspaces().records(workspaceId).map { it.toRecord() }
    }

    suspend fun recordCount(workspaceId: String): Int {
        requireWorkspaceRegistered(workspaceId)
        return NativeDatabase.getForWorkspace(context, workspaceId).workspaces().recordCount(workspaceId)
    }

    private suspend fun requireWorkspaceRegistered(workspaceId: String) {
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        require(store.readLocalWorkspaces().any { it.workspaceId == workspaceId }) {
            "Workspace does not exist on this device."
        }
    }

    private suspend fun ensureWorkspaceDatabase(workspace: NativeWorkspaceSummary) {
        val dao = NativeDatabase.getForWorkspace(context, workspace.workspaceId).workspaces()
        // Workspace metadata is duplicated in the registry for device-level discovery.
        // The database row is a local integrity marker, not an account association.
        dao.insertWorkspace(
            NativeWorkspaceEntity(
                workspaceId = workspace.workspaceId,
                label = workspace.label,
                createdAt = workspace.createdAt,
                updatedAt = workspace.updatedAt,
            ),
        )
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
        private val creationMutex = Mutex()
        const val MAX_RECORD_JSON_CHARS = 10 * 1024 * 1024
    }
}
