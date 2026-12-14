package com.shadecode.student

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import org.json.JSONArray
import org.json.JSONObject
import kotlinx.coroutines.flow.first

private val Context.nativeStore by preferencesDataStore(name = "shadecode_native")

class NativeStore(private val context: Context) {
    private val accessToken = stringPreferencesKey("access_token")
    private val refreshToken = stringPreferencesKey("refresh_token")
    private val userId = stringPreferencesKey("user_id")
    private val email = stringPreferencesKey("email")
    private val activeWorkspaceId = stringPreferencesKey("active_workspace_id")
    private val localWorkspaces = stringPreferencesKey("local_workspaces")
    // Profile snapshots are account-scoped. The legacy unscoped key is migrated
    // only when its embedded profile ID matches the requested account.
    private fun cachedProfile(accountId: String) =
        stringPreferencesKey("cached_profile_$accountId")
    private val legacyCachedProfile = stringPreferencesKey("cached_profile")

    fun context(): Context = context

    /** Local workspace selection never doubles as an authenticated account ID. */
    suspend fun readActiveWorkspaceId(): String? =
        context.nativeStore.data.first()[activeWorkspaceId]?.takeIf(NativeWorkspaceIdentity::isValid)

    suspend fun saveActiveWorkspaceId(workspaceId: String) {
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        context.nativeStore.edit { it[activeWorkspaceId] = workspaceId }
    }


    suspend fun readWorkspaceIdForAccount(accountId: String): String? {
        require(accountId.isNotBlank()) { "An account ID is required for its local workspace mapping." }
        val key = stringPreferencesKey("workspace_for_account_${accountStorageKey(accountId)}")
        return context.nativeStore.data.first()[key]?.takeIf(NativeWorkspaceIdentity::isValid)
    }

    suspend fun saveWorkspaceIdForAccount(accountId: String, workspaceId: String) {
        require(accountId.isNotBlank()) { "An account ID is required for its local workspace mapping." }
        require(NativeWorkspaceIdentity.isValid(workspaceId)) { "Invalid local workspace ID." }
        val key = stringPreferencesKey("workspace_for_account_${accountStorageKey(accountId)}")
        context.nativeStore.edit { it[key] = workspaceId }
    }

    private fun accountStorageKey(accountId: String): String {
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(accountId.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { byte ->
            (byte.toInt() and 0xff).toString(16).padStart(2, '0')
        }
    }

    suspend fun readLocalWorkspaces(): List<NativeWorkspaceSummary> {
        val encoded = context.nativeStore.data.first()[localWorkspaces] ?: return emptyList()
        return runCatching {
            val rows = JSONArray(encoded)
            buildList {
                for (index in 0 until rows.length()) {
                    val row = rows.optJSONObject(index) ?: continue
                    val id = row.optString("workspaceId")
                    if (!NativeWorkspaceIdentity.isValid(id)) continue
                    add(
                        NativeWorkspaceSummary(
                            workspaceId = id,
                            label = NativeWorkspaceIdentity.normalizeLabel(row.optString("label")),
                            createdAt = row.optLong("createdAt"),
                            updatedAt = row.optLong("updatedAt"),
                        ),
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    suspend fun saveLocalWorkspaces(workspaces: List<NativeWorkspaceSummary>) {
        val encoded = JSONArray()
        workspaces.filter { NativeWorkspaceIdentity.isValid(it.workspaceId) }.forEach { workspace ->
            encoded.put(
                JSONObject()
                    .put("workspaceId", workspace.workspaceId)
                    .put("label", NativeWorkspaceIdentity.normalizeLabel(workspace.label))
                    .put("createdAt", workspace.createdAt)
                    .put("updatedAt", workspace.updatedAt),
            )
        }
        context.nativeStore.edit { it[localWorkspaces] = encoded.toString() }
    }


    suspend fun saveSession(session: NativeSession) {
        context.nativeStore.edit { prefs ->
            prefs[accessToken] = session.accessToken
            prefs[refreshToken] = session.refreshToken
            prefs[userId] = session.userId
            prefs[email] = session.email
        }
    }

    suspend fun readSession(): NativeSession? {
        val prefs = context.nativeStore.data.first()
        val access = prefs[accessToken] ?: return null
        val user = prefs[userId] ?: return null
        return NativeSession(
            accessToken = access,
            refreshToken = prefs[refreshToken].orEmpty(),
            userId = user,
            email = prefs[email].orEmpty(),
        )
    }

    suspend fun saveProfile(profile: NativeProfile) {
        val encoded = JSONObject()
            .put("id", profile.id)
            .put("email", profile.email)
            .put("displayName", profile.displayName)
            .put("studyLevel", profile.studyLevel)
            .put("subjects", JSONArray(profile.subjects))
            .put("onboardingCompleted", profile.onboardingCompleted)
            .toString()
        context.nativeStore.edit { it[cachedProfile(profile.id)] = encoded }
    }

    suspend fun readProfile(accountId: String): NativeProfile? {
        val preferences = context.nativeStore.data.first()
        val encoded = preferences[cachedProfile(accountId)]
            ?: preferences[legacyCachedProfile]?.takeIf { legacy ->
                runCatching { JSONObject(legacy).optString("id") == accountId }.getOrDefault(false)
            }?.also { legacy ->
                // Migrate only the matching learner's legacy profile. Never expose
                // an unscoped profile to a different account.
                context.nativeStore.edit {
                    it[cachedProfile(accountId)] = legacy
                    it.remove(legacyCachedProfile)
                }
            }
            ?: return null
        return runCatching {
            val json = JSONObject(encoded)
            val subjectsJson = json.optJSONArray("subjects") ?: JSONArray()
            val subjects = buildList {
                for (index in 0 until subjectsJson.length()) {
                    subjectsJson.optString(index).takeIf { it.isNotBlank() }?.let(::add)
                }
            }
            NativeProfile(
                id = json.getString("id"),
                email = json.optString("email"),
                displayName = json.optString("displayName").ifBlank { "Student" },
                studyLevel = json.optString("studyLevel").ifBlank { "upper-secondary" },
                subjects = subjects,
                onboardingCompleted = json.optBoolean("onboardingCompleted", false),
            )
        }.getOrNull()
    }

    /** Cache task snapshots per account so offline reads never cross learner boundaries. */
    suspend fun saveTasks(accountId: String, tasks: List<NativeTask>) {
        val encoded = JSONArray()
        tasks.forEach { task ->
            encoded.put(
                JSONObject()
                    .put("id", task.id)
                    .put("subjectId", task.subjectId)
                    .put("title", task.title)
                    .put("description", task.description)
                    .put("dueDate", task.dueDate ?: JSONObject.NULL)
                    .put("completed", task.completed),
            )
        }
        context.nativeStore.edit { it[stringPreferencesKey("cached_tasks_$accountId")] = encoded.toString() }
    }

    suspend fun readTasks(accountId: String): List<NativeTask> {
        val encoded = context.nativeStore.data.first()[stringPreferencesKey("cached_tasks_$accountId")] ?: return emptyList()
        return runCatching {
            val rows = JSONArray(encoded)
            buildList {
                for (index in 0 until rows.length()) {
                    val row = rows.getJSONObject(index)
                    val due = row.optString("dueDate").takeIf { it.isNotBlank() && it != "null" }
                    add(
                        NativeTask(
                            id = row.getString("id"),
                            subjectId = row.optString("subjectId"),
                            title = row.optString("title"),
                            description = row.optString("description"),
                            dueDate = due,
                            completed = row.optBoolean("completed", false),
                        ),
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    /** Cache timetable snapshots separately for each signed-in learner. */
    suspend fun saveTimetable(accountId: String, slots: List<NativeTimetableSlot>) {
        val encoded = JSONArray()
        slots.forEach { slot ->
            encoded.put(
                JSONObject()
                    .put("id", slot.id)
                    .put("subject", slot.subject)
                    .put("startTime", slot.startTime)
                    .put("endTime", slot.endTime)
                    .put("isBreak", slot.isBreak),
            )
        }
        context.nativeStore.edit { it[stringPreferencesKey("cached_timetable_$accountId")] = encoded.toString() }
    }

    suspend fun readTimetable(accountId: String): List<NativeTimetableSlot> {
        val encoded = context.nativeStore.data.first()[stringPreferencesKey("cached_timetable_$accountId")] ?: return emptyList()
        return runCatching {
            val rows = JSONArray(encoded)
            buildList {
                for (index in 0 until rows.length()) {
                    val row = rows.getJSONObject(index)
                    add(
                        NativeTimetableSlot(
                            id = row.optString("id", "$index"),
                            subject = row.optString("subject", "Study session"),
                            startTime = row.optString("startTime"),
                            endTime = row.optString("endTime"),
                            isBreak = row.optBoolean("isBreak", false),
                        ),
                    )
                }
            }
        }.getOrDefault(emptyList())
    }


    /** Durable, account-scoped queue for changes created while the network is unavailable. */
    suspend fun enqueuePendingOperation(accountId: String, operation: String, payload: JSONObject): NativePendingOperation {
        val item = NativePendingOperation(
            id = java.util.UUID.randomUUID().toString(),
            accountId = accountId,
            operation = operation,
            payload = payload.toString(),
            createdAt = System.currentTimeMillis(),
        )
        val key = stringPreferencesKey("pending_native_sync_$accountId")
        context.nativeStore.edit { prefs ->
            val rows = runCatching { JSONArray(prefs[key].orEmpty()) }.getOrDefault(JSONArray())
            rows.put(
                JSONObject()
                    .put("id", item.id)
                    .put("accountId", item.accountId)
                    .put("operation", item.operation)
                    .put("payload", item.payload)
                    .put("createdAt", item.createdAt),
            )
            prefs[key] = rows.toString()
        }
        return item
    }

    suspend fun pendingOperations(accountId: String): List<NativePendingOperation> {
        val key = stringPreferencesKey("pending_native_sync_$accountId")
        val encoded = context.nativeStore.data.first()[key] ?: return emptyList()
        return runCatching {
            val rows = JSONArray(encoded)
            buildList {
                for (index in 0 until rows.length()) {
                    val row = rows.getJSONObject(index)
                    val rowAccountId = row.optString("accountId", accountId)
                    if (rowAccountId != accountId) continue
                    add(
                        NativePendingOperation(
                            id = row.getString("id"),
                            accountId = rowAccountId,
                            operation = row.getString("operation"),
                            payload = row.optString("payload", "{}"),
                            createdAt = row.optLong("createdAt"),
                        ),
                    )
                }
            }.sortedBy { it.createdAt }
        }.getOrDefault(emptyList())
    }

    suspend fun removePendingOperation(accountId: String, operationId: String) {
        val key = stringPreferencesKey("pending_native_sync_$accountId")
        context.nativeStore.edit { prefs ->
            val rows = runCatching { JSONArray(prefs[key].orEmpty()) }.getOrDefault(JSONArray())
            val kept = JSONArray()
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                if (row.optString("id") != operationId) kept.put(row)
            }
            prefs[key] = kept.toString()
        }
    }

    /** Replace an optimistic local task ID after the server accepts an offline-created task. */
    suspend fun reconcileCachedTask(accountId: String, localId: String, remoteTask: NativeTask) {
        val tasks = readTasks(accountId)
        saveTasks(accountId, tasks.map { if (it.id == localId) remoteTask.copy(completed = it.completed) else it })
        val key = stringPreferencesKey("pending_native_sync_$accountId")
        context.nativeStore.edit { prefs ->
            val rows = runCatching { JSONArray(prefs[key].orEmpty()) }.getOrDefault(JSONArray())
            val updated = JSONArray()
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                if (row.optString("operation") == "task_complete") {
                    val payload = runCatching { JSONObject(row.optString("payload", "{}")) }.getOrDefault(JSONObject())
                    if (payload.optString("taskId") == localId) {
                        payload.put("taskId", remoteTask.id)
                        row.put("payload", payload.toString())
                    }
                }
                updated.put(row)
            }
            prefs[key] = updated.toString()
        }
    }

    /** Offline Virtual Lab notebook, isolated by learner account or local device identity. */
    suspend fun saveLabNotebook(accountId: String, entries: List<NativeLabNotebookEntry>) {
        val encoded = JSONArray()
        entries.forEach { entry ->
            encoded.put(JSONObject().put("id", entry.id).put("activity", entry.activity)
                .put("summary", entry.summary).put("detail", entry.detail).put("createdAt", entry.createdAt))
        }
        context.nativeStore.edit { it[stringPreferencesKey("lab_notebook_$accountId")] = encoded.toString() }
    }

    suspend fun readLabNotebook(accountId: String): List<NativeLabNotebookEntry> {
        val encoded = context.nativeStore.data.first()[stringPreferencesKey("lab_notebook_$accountId")] ?: return emptyList()
        return runCatching {
            val rows = JSONArray(encoded)
            buildList {
                for (index in 0 until rows.length()) {
                    val row = rows.getJSONObject(index)
                    add(NativeLabNotebookEntry(row.getString("id"), row.optString("activity"),
                        row.optString("summary"), row.optString("detail"), row.optLong("createdAt")))
                }
            }.sortedByDescending { it.createdAt }
        }.getOrDefault(emptyList())
    }

    /**
     * Sign out by removing credentials only. Cached academic data and queued
     * offline operations are deliberately retained under their account IDs.
     * A separate, explicit account-data deletion flow must own destructive wipes.
     */
    suspend fun clearSession() {
        context.nativeStore.edit { prefs ->
            prefs.remove(accessToken)
            prefs.remove(refreshToken)
            prefs.remove(userId)
            prefs.remove(email)
        }
    }
}


data class NativePendingOperation(
    val id: String,
    val accountId: String,
    val operation: String,
    val payload: String,
    val createdAt: Long,
)

data class NativeLabNotebookEntry(
    val id: String,
    val activity: String,
    val summary: String,
    val detail: String,
    val createdAt: Long,
)
