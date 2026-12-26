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
    companion object {
        internal fun accountScopedPreferenceKeyMatches(keyName: String, accountId: String): Boolean {
            require(accountId.isNotBlank()) { "A learner account is required for preference cleanup." }
            val exactPrefixes = listOf(
                "cached_profile_",
                "cached_notifications_",
                "notification_preferences_",
                "cached_tasks_",
                "cached_timetable_",
                "pending_native_sync_",
                "lab_notebook_",
                "device_notified_ids_",
                "learner_memory_owner_index_",
            )
            return exactPrefixes.any { keyName == "${it}${accountId}" } ||
                keyName.startsWith("learner_subject_name_${accountId}_")
        }

        internal fun learnerMemoryOwnerIndexKeyName(accountId: String): String {
            require(accountId.isNotBlank()) { "A learner account is required for memory ownership." }
            return "learner_memory_owner_index_$accountId"
        }

        internal fun learnerMemoryContextKeyName(accountId: String, subject: String, topic: String): String {
            require(accountId.isNotBlank() && subject.isNotBlank() && topic.isNotBlank()) {
                "Learner memory keys require an exact account, subject and topic."
            }
            val digest = java.security.MessageDigest.getInstance("SHA-256")
                .digest(
                    listOf(accountId, subject.trim().lowercase(), topic.trim().lowercase())
                        .joinToString("|").toByteArray(Charsets.UTF_8),
                )
                .joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
            return "learner_memory_$digest"
        }
    }
    private val accessToken = stringPreferencesKey("access_token")
    private val refreshToken = stringPreferencesKey("refresh_token")
    private val userId = stringPreferencesKey("user_id")
    private val email = stringPreferencesKey("email")
    // Profile snapshots are account-scoped. The legacy unscoped key is migrated
    // only when its embedded profile ID matches the requested account.
    private fun cachedProfile(accountId: String) =
        stringPreferencesKey("cached_profile_$accountId")
    private val legacyCachedProfile = stringPreferencesKey("cached_profile")
    private fun cachedNotifications(accountId: String) = stringPreferencesKey("cached_notifications_$accountId")
    private fun cachedNotificationPreferences(accountId: String) = stringPreferencesKey("notification_preferences_$accountId")

    fun context(): Context = context

    suspend fun saveNotificationCache(accountId: String, notifications: List<NativeNotificationItem>) {
        val encoded = JSONArray().apply {
            notifications.take(100).forEach { item ->
                put(
                    JSONObject()
                        .put("id", item.id)
                        .put("type", item.type)
                        .put("priority", item.priority)
                        .put("title", item.title)
                        .put("body", item.body)
                        .put("href", item.href)
                        .put("createdAt", item.createdAt)
                        .put("readAt", item.readAt)
                )
            }
        }.toString()
        context.nativeStore.edit { it[cachedNotifications(accountId)] = encoded }
    }

    suspend fun saveNotificationPreferencesCache(accountId: String, preferences: NativeNotificationPreferences) {
        val encoded = JSONObject()
            .put("enabled", preferences.enabled)
            .put("studyReminders", preferences.studyReminders)
            .put("streaks", preferences.streaks)
            .put("achievements", preferences.achievements)
            .put("cortexInsights", preferences.cortexInsights)
            .put("lessonReady", preferences.lessonReady)
            .put("examReady", preferences.examReady)
            .put("examResults", preferences.examResults)
            .put("deadlines", preferences.deadlines)
            .put("announcements", preferences.announcements)
            .put("system", preferences.system)
            .put("timezone", preferences.timezone)
            .put("quietHoursStart", preferences.quietHoursStart)
            .put("quietHoursEnd", preferences.quietHoursEnd)
            .toString()
        context.nativeStore.edit { it[cachedNotificationPreferences(accountId)] = encoded }
    }

    suspend fun readNotificationPreferencesCache(accountId: String): NativeNotificationPreferences {
        val encoded = context.nativeStore.data.first()[cachedNotificationPreferences(accountId)] ?: return NativeNotificationPreferences()
        return runCatching {
            val json = JSONObject(encoded)
            NativeNotificationPreferences(
                enabled = json.optBoolean("enabled", true),
                studyReminders = json.optBoolean("studyReminders", true),
                streaks = json.optBoolean("streaks", true),
                achievements = json.optBoolean("achievements", true),
                cortexInsights = json.optBoolean("cortexInsights", true),
                lessonReady = json.optBoolean("lessonReady", true),
                examReady = json.optBoolean("examReady", true),
                examResults = json.optBoolean("examResults", true),
                deadlines = json.optBoolean("deadlines", true),
                announcements = json.optBoolean("announcements", true),
                system = json.optBoolean("system", true),
                timezone = json.optString("timezone", java.time.ZoneId.systemDefault().id),
                quietHoursStart = json.optString("quietHoursStart", "21:00:00"),
                quietHoursEnd = json.optString("quietHoursEnd", "08:00:00"),
            )
        }.getOrDefault(NativeNotificationPreferences())
    }

    suspend fun readNotificationCache(accountId: String): List<NativeNotificationItem> {
        val encoded = context.nativeStore.data.first()[cachedNotifications(accountId)] ?: return emptyList()
        return runCatching {
            val rows = JSONArray(encoded)
            buildList {
                for (index in 0 until rows.length()) {
                    val row = rows.optJSONObject(index) ?: continue
                    val href = row.optString("href").takeIf { it.startsWith("/") && !it.startsWith("//") && !it.contains(":") && !it.contains("..") }
                    add(
                        NativeNotificationItem(
                            id = row.optString("id"),
                            type = row.optString("type", "system"),
                            priority = row.optString("priority", "normal"),
                            title = row.optString("title"),
                            body = row.optString("body"),
                            href = href,
                            createdAt = row.optString("createdAt"),
                            readAt = row.optString("readAt").takeIf { it.isNotBlank() && it != "null" },
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    suspend fun saveSession(session: NativeSession) {
        context.nativeStore.edit { prefs ->
            prefs[accessToken] = session.accessToken
            prefs[refreshToken] = session.refreshToken
            prefs[userId] = session.userId
            prefs[email] = session.email
        }
    }

    /** Save refreshed credentials only if the exact session that requested refresh is still active. */
    suspend fun saveSessionIfUnchanged(
        expectedUserId: String,
        expectedRefreshToken: String,
        session: NativeSession,
    ): Boolean {
        if (expectedUserId.isBlank() || expectedRefreshToken.isBlank() || session.userId != expectedUserId) return false
        var saved = false
        context.nativeStore.edit { prefs ->
            if (prefs[userId] == expectedUserId && prefs[refreshToken] == expectedRefreshToken) {
                prefs[accessToken] = session.accessToken
                prefs[refreshToken] = session.refreshToken
                prefs[userId] = session.userId
                prefs[email] = session.email
                saved = true
            }
        }
        return saved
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


    private fun learnerMemoryContextKey(accountId: String, subject: String, topic: String) =
        stringPreferencesKey(learnerMemoryContextKeyName(accountId, subject, topic))

    /**
     * Removes only learner-memory keys recorded in this account's explicit owner
     * index. Older hashed keys without an index are preserved and counted because
     * their owner cannot be reconstructed safely from the key name.
     */
    suspend fun clearIndexedLearnerMemoryContext(accountId: String): NativeLearnerMemoryCleanupResult {
        require(accountId.isNotBlank()) { "A learner account is required for memory cleanup." }
        var removed = 0
        var unindexed = 0
        val indexKey = stringPreferencesKey(learnerMemoryOwnerIndexKeyName(accountId))
        context.nativeStore.edit { preferences ->
            val indexedNames = runCatching {
                val rows = JSONArray(preferences[indexKey] ?: "[]")
                buildSet {
                    for (index in 0 until rows.length()) {
                        val name = rows.optString(index)
                        if (name.matches(Regex("learner_memory_[a-f0-9]{64}"))) add(name)
                    }
                }
            }.getOrDefault(emptySet())

            indexedNames.forEach { name ->
                val key = stringPreferencesKey(name)
                if (preferences.contains(key)) {
                    preferences.remove(key)
                    removed += 1
                }
            }
            unindexed = preferences.asMap().keys.count { key ->
                key.name.matches(Regex("learner_memory_[a-f0-9]{64}")) && key.name !in indexedNames
            }
            preferences.remove(indexKey)
        }
        return NativeLearnerMemoryCleanupResult(
            indexedKeysRemoved = removed,
            unindexedLegacyKeysPreserved = unindexed,
        )
    }

    suspend fun saveLearnerMemoryContext(
        accountId: String,
        subject: String,
        topic: String,
        memoryContext: String,
        savedAtMillis: Long = System.currentTimeMillis(),
    ) {
        if (accountId.isBlank() || subject.isBlank() || topic.isBlank() || memoryContext.isBlank()) return
        val encoded = JSONObject()
            .put("context", memoryContext.take(1800))
            .put("savedAtMillis", savedAtMillis)
            .toString()
        val memoryKey = learnerMemoryContextKey(accountId, subject, topic)
        val ownerIndexKey = stringPreferencesKey(learnerMemoryOwnerIndexKeyName(accountId))
        context.nativeStore.edit { preferences ->
            preferences[memoryKey] = encoded
            val indexed = runCatching { JSONArray(preferences[ownerIndexKey] ?: "[]") }.getOrDefault(JSONArray())
            val names = buildSet {
                for (index in 0 until indexed.length()) indexed.optString(index).takeIf {
                    it.matches(Regex("learner_memory_[a-f0-9]{64}"))
                }?.let(::add)
                add(memoryKey.name)
            }
            preferences[ownerIndexKey] = JSONArray(names.toList()).toString()
        }
    }

    suspend fun readLearnerMemoryContext(
        accountId: String,
        subject: String,
        topic: String,
        nowMillis: Long = System.currentTimeMillis(),
        maxAgeMillis: Long = 30L * 24L * 60L * 60L * 1000L,
    ): String {
        if (accountId.isBlank() || subject.isBlank() || topic.isBlank()) return ""
        val encoded = context.nativeStore.data.first()[learnerMemoryContextKey(accountId, subject, topic)] ?: return ""
        return runCatching {
            val json = JSONObject(encoded)
            val savedAt = json.optLong("savedAtMillis", 0L)
            val age = nowMillis - savedAt
            if (savedAt <= 0L || age < 0L || age > maxAgeMillis) "" else json.optString("context").take(1800)
        }.getOrDefault("")
    }

    suspend fun cacheLearnerSubjectName(accountId: String, subjectId: String, subjectName: String) {
        if (accountId.isBlank() || subjectId.isBlank() || subjectName.isBlank()) return
        context.nativeStore.edit { it[stringPreferencesKey("learner_subject_name_${accountId}_${subjectId}")] = subjectName.take(120) }
    }

    suspend fun readCachedLearnerSubjectName(accountId: String, subjectId: String): String? =
        context.nativeStore.data.first()[stringPreferencesKey("learner_subject_name_${accountId}_${subjectId}")]
            ?.takeIf { it.isNotBlank() }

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
     * Clears this account's exact DataStore preference keys after a caller has
     * durably fenced new writes and stopped account-scoped workers.
     *
     * This is only the `shadecode_native` preference stage. It does not close
     * or delete the account Room database, clear the separate session store,
     * cancel WorkManager jobs, or prove server-side account deletion.
     */
    suspend fun clearAccountScopedPreferencesAfterFence(accountId: String): NativeAccountPreferencesCleanupResult {
        require(accountId.isNotBlank()) { "A learner account is required for preference cleanup." }
        var accountKeysRemoved = 0
        var indexedMemoryKeysRemoved = 0
        var unindexedLegacyMemoryKeysPreserved = 0
        var activeSessionCleared = false
        var matchingLegacyProfileRemoved = false
        val memoryPattern = Regex("learner_memory_[a-f0-9]{64}")
        val indexKey = stringPreferencesKey(learnerMemoryOwnerIndexKeyName(accountId))

        context.nativeStore.edit { preferences ->
            val indexedMemoryNames = runCatching {
                val rows = JSONArray(preferences[indexKey] ?: "[]")
                buildSet {
                    for (index in 0 until rows.length()) {
                        rows.optString(index).takeIf(memoryPattern::matches)?.let(::add)
                    }
                }
            }.getOrDefault(emptySet())

            val allIndexedMemoryNames = preferences.asMap().keys
                .filter { it.name.startsWith("learner_memory_owner_index_") }
                .flatMapTo(mutableSetOf()) { ownerIndex ->
                    runCatching {
                        val rows = JSONArray(preferences[stringPreferencesKey(ownerIndex.name)] ?: "[]")
                        buildList {
                            for (index in 0 until rows.length()) {
                                rows.optString(index).takeIf(memoryPattern::matches)?.let(::add)
                            }
                        }
                    }.getOrDefault(emptyList())
                }
            unindexedLegacyMemoryKeysPreserved = preferences.asMap().keys.count { key ->
                memoryPattern.matches(key.name) && key.name !in allIndexedMemoryNames
            }

            val exactAccountKeys = preferences.asMap().keys
                .map { it.name }
                .filter { accountScopedPreferenceKeyMatches(it, accountId) }
            exactAccountKeys.forEach { name ->
                preferences.remove(stringPreferencesKey(name))
                accountKeysRemoved += 1
            }

            indexedMemoryNames.forEach { name ->
                val key = stringPreferencesKey(name)
                if (preferences.contains(key)) {
                    preferences.remove(key)
                    indexedMemoryKeysRemoved += 1
                }
            }

            val legacyProfile = preferences[legacyCachedProfile]
            if (legacyProfile != null && runCatching {
                    JSONObject(legacyProfile).optString("id") == accountId
                }.getOrDefault(false)
            ) {
                preferences.remove(legacyCachedProfile)
                matchingLegacyProfileRemoved = true
            }

            // Credentials are global because Android currently has one active
            // session. Never clear another account's active session.
            if (preferences[userId] == accountId) {
                preferences.remove(accessToken)
                preferences.remove(refreshToken)
                preferences.remove(userId)
                preferences.remove(email)
                activeSessionCleared = true
            }
        }

        return NativeAccountPreferencesCleanupResult(
            accountScopedKeysRemoved = accountKeysRemoved,
            indexedMemoryKeysRemoved = indexedMemoryKeysRemoved,
            unindexedLegacyMemoryKeysPreserved = unindexedLegacyMemoryKeysPreserved,
            activeSessionCleared = activeSessionCleared,
            matchingLegacyProfileRemoved = matchingLegacyProfileRemoved,
        )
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
    private fun deliveredDeviceNotifications(accountId: String) = stringPreferencesKey("device_notified_ids_$accountId")

    suspend fun wasDeviceNotificationDelivered(accountId: String, notificationId: String): Boolean {
        val encoded = context.nativeStore.data.first()[deliveredDeviceNotifications(accountId)] ?: return false
        return runCatching { JSONArray(encoded).let { rows -> (0 until rows.length()).any { rows.optString(it) == notificationId } } }.getOrDefault(false)
    }

    suspend fun recordDeviceNotificationDelivered(accountId: String, notificationId: String) {
        context.nativeStore.edit { preferences ->
            val key = deliveredDeviceNotifications(accountId)
            val current = runCatching { JSONArray(preferences[key] ?: "[]") }.getOrDefault(JSONArray())
            val ids = buildList {
                for (index in 0 until current.length()) current.optString(index).takeIf { it.isNotBlank() }?.let(::add)
            }.filterNot { it == notificationId }.takeLast(199) + notificationId
            preferences[key] = JSONArray(ids).toString()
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


data class NativeLearnerMemoryCleanupResult(
    val indexedKeysRemoved: Int,
    val unindexedLegacyKeysPreserved: Int,
)

data class NativeAccountPreferencesCleanupResult(
    val accountScopedKeysRemoved: Int,
    val indexedMemoryKeysRemoved: Int,
    val unindexedLegacyMemoryKeysPreserved: Int,
    val activeSessionCleared: Boolean,
    val matchingLegacyProfileRemoved: Boolean,
)
