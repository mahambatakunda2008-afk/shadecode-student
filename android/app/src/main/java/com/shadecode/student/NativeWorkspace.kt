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

    suspend fun getOrCreateActiveWorkspace(accountId: String? = null): NativeWorkspaceSummary = creationMutex.withLock {
        val registry = store.readLocalWorkspaces()
        val ownerAccountId = accountId?.takeIf { it.isNotBlank() }
        val activeId = if (ownerAccountId == null) {
            store.readActiveWorkspaceId()
        } else {
            store.readWorkspaceIdForAccount(ownerAccountId)
        }
        val active = registry.firstOrNull { it.workspaceId == activeId }
        if (active != null) {
            ensureWorkspaceDatabase(active)
            active
        } else {
            createWorkspaceInternal("Learner workspace", activate = ownerAccountId == null, accountId = ownerAccountId)
        }
    }

    suspend fun createWorkspace(
        label: String = "Learner workspace",
        activate: Boolean = true,
    ): NativeWorkspaceSummary = creationMutex.withLock {
        createWorkspaceInternal(label, activate, accountId = null)
    }

    private suspend fun createWorkspaceInternal(
        label: String,
        activate: Boolean,
        accountId: String?,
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
        if (accountId != null) store.saveWorkspaceIdForAccount(accountId, workspace.workspaceId)
        else if (activate) store.saveActiveWorkspaceId(workspace.workspaceId)
        return workspace
    }

    suspend fun activateWorkspace(workspaceId: String, accountId: String? = null) {
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        require(store.readLocalWorkspaces().any { it.workspaceId == workspaceId }) {
            "Workspace does not exist on this device."
        }
        val ownerAccountId = accountId?.takeIf { it.isNotBlank() }
        if (ownerAccountId == null) store.saveActiveWorkspaceId(workspaceId)
        else store.saveWorkspaceIdForAccount(ownerAccountId, workspaceId)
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


    suspend fun readVirtualLabNotebook(workspaceId: String): List<NativeLabNotebookEntry> {
        val saved = get(workspaceId, VIRTUAL_LAB_NOTEBOOK_RECORD_ID) ?: return emptyList()
        return runCatching {
            val rows = JSONArray(saved.payloadJson)
            buildList {
                for (index in 0 until rows.length()) {
                    val row = rows.optJSONObject(index) ?: continue
                    val id = row.optString("id")
                    if (id.isBlank()) continue
                    add(
                        NativeLabNotebookEntry(
                            id = id,
                            activity = row.optString("activity"),
                            summary = row.optString("summary"),
                            detail = row.optString("detail"),
                            createdAt = row.optLong("createdAt"),
                        ),
                    )
                }
            }.sortedByDescending { it.createdAt }
        }.getOrDefault(emptyList())
    }

    suspend fun saveVirtualLabNotebook(
        workspaceId: String,
        entries: List<NativeLabNotebookEntry>,
    ) {
        val encoded = JSONArray()
        entries.sortedByDescending { it.createdAt }.take(250).forEach { entry ->
            encoded.put(
                JSONObject()
                    .put("id", entry.id)
                    .put("activity", entry.activity)
                    .put("summary", entry.summary)
                    .put("detail", entry.detail)
                    .put("createdAt", entry.createdAt),
            )
        }
        put(
            workspaceId = workspaceId,
            recordId = VIRTUAL_LAB_NOTEBOOK_RECORD_ID,
            entity = "virtual-lab-notebook",
            payloadJson = encoded.toString(),
        )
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
        const val VIRTUAL_LAB_NOTEBOOK_RECORD_ID = "virtual-lab-notebook"
        const val MAX_RECORD_JSON_CHARS = 10 * 1024 * 1024
    }
}
