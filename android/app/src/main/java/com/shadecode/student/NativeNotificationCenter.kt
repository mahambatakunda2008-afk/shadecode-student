package com.shadecode.student

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Badge
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
internal fun NativeNotificationCenterScreen(
    padding: PaddingValues,
    session: NativeSession,
    api: NativeApi,
    onBack: () -> Unit,
    onNavigate: (String) -> Unit,
) {
    val context = LocalContext.current
    val store = remember(context) { NativeStore(context) }
    val scope = rememberCoroutineScope()
    var notifications by remember(session.userId) { mutableStateOf<List<NativeNotificationItem>>(emptyList()) }
    var preferences by remember(session.userId) { mutableStateOf(NativeNotificationPreferences()) }
    var loading by remember(session.userId) { mutableStateOf(true) }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var offline by remember { mutableStateOf(false) }

    fun refresh() {
        scope.launch {
            refreshing = true
            try {
                val loadedNotifications = withContext(Dispatchers.IO) { api.loadNotifications(session) }
                val loadedPreferences = try {
                    withContext(Dispatchers.IO) { api.loadNotificationPreferences(session) }
                } catch (_: Exception) {
                    preferences
                }
                notifications = loadedNotifications.filter { preferencesForType(it.type, loadedPreferences) }
                preferences = loadedPreferences
                withContext(Dispatchers.IO) { store.saveNotificationCache(session.userId, notifications) }
                error = null
                offline = false
            } catch (failure: Exception) {
                error = failure.message ?: "Notifications could not be refreshed."
                offline = true
                if (notifications.isEmpty()) {
                    notifications = withContext(Dispatchers.IO) { store.readNotificationCache(session.userId) }
                }
            } finally {
                loading = false
                refreshing = false
            }
        }
    }

    LaunchedEffect(session.accessToken) { refresh() }

    Column(
        Modifier.fillMaxSize().padding(padding).background(ShadeBackground),
    ) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(Modifier.weight(1f)) {
                Text("Notifications", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text(
                    if (offline) "Showing saved notifications · Offline"
                    else "${notifications.count { it.readAt == null }} unread",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            TextButton(onClick = onBack) { Text("Close") }
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedButton(onClick = { refresh() }, enabled = !refreshing) {
                Text(if (refreshing) "Refreshing…" else "Refresh")
            }
            TextButton(
                onClick = {
                    scope.launch {
                        try {
                            withContext(Dispatchers.IO) { api.markAllNotificationsRead(session) }
                            val readAt = Instant.now().toString()
                            notifications = notifications.map { it.copy(readAt = it.readAt ?: readAt) }
                            withContext(Dispatchers.IO) { store.saveNotificationCache(session.userId, notifications) }
                        } catch (failure: Exception) {
                            error = failure.message ?: "Could not mark notifications as read."
                        }
                    }
                },
                enabled = notifications.any { it.readAt == null },
            ) { Text("Mark all read") }
        }
        if (error != null) {
            Text(
                error!!,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(horizontal = 18.dp, vertical = 8.dp),
                style = MaterialTheme.typography.bodySmall,
            )
        }
        when {
            loading && notifications.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
            notifications.isEmpty() -> Box(Modifier.fillMaxSize().padding(28.dp), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("You’re all caught up", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                    Text(
                        "Study reminders, results, announcements and Cortex insights will appear here.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    if (offline) Button(onClick = { refresh() }) { Text("Try again") }
                }
            }
            else -> LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 12.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                notifications.groupBy { notificationTypeKey(it.type) }.forEach { (type, group) ->
                    item(key = "group-$type") {
                        Text(
                            notificationTypeLabel(type),
                            color = ShadePrimary,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(top = 12.dp, bottom = 6.dp),
                        )
                    }
                    items(group, key = { it.id }) { item ->
                        Row(
                            Modifier.fillMaxWidth()
                                .background(if (item.readAt == null) ShadeSurfaceVariant else ShadeSurface)
                                .clickable {
                                    scope.launch {
                                        if (item.readAt == null) {
                                            val marked = try {
                                                withContext(Dispatchers.IO) { api.markNotificationRead(session, item.id) }
                                                true
                                            } catch (failure: Exception) {
                                                error = failure.message ?: "Could not save the read state."
                                                false
                                            }
                                            if (marked) {
                                                val updated = notifications.map { if (it.id == item.id) it.copy(readAt = Instant.now().toString()) else it }
                                                notifications = updated
                                                withContext(Dispatchers.IO) { store.saveNotificationCache(session.userId, updated) }
                                            }
                                        }
                                        item.href?.let { href -> onNavigate(href) }
                                    }
                                }
                                .padding(horizontal = 12.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(Modifier.padding(top = 5.dp).size(8.dp).background(if (item.readAt == null) ShadePrimary else ShadeOutline, CircleShape))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(item.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                    if (item.priority == "high" || item.priority == "urgent") Badge { Text(if (item.priority == "urgent") "Urgent" else "Important") }
                                }
                                if (item.body.isNotBlank()) {
                                    Text(item.body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Text(
                                    notificationTimestamp(item.createdAt),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

internal fun preferencesForType(type: String, preferences: NativeNotificationPreferences): Boolean {
    if (!preferences.enabled) return false
    return when (type.lowercase().replace('-', '_')) {
        "study_reminder", "study_session", "study_plan_ready" -> preferences.studyReminders
        "streak", "streaks" -> preferences.streaks
        "achievement", "achievements" -> preferences.achievements
        "cortex_insight" -> preferences.cortexInsights
        "lesson_ready", "lesson_progress" -> preferences.lessonReady
        "exam_ready" -> preferences.examReady
        "exam_result", "exam_results" -> preferences.examResults
        "deadline", "task_deadline" -> preferences.deadlines
        "announcement", "announcements", "teacher_feedback", "teacher_message", "attendance" -> preferences.announcements
        "system" -> preferences.system
        else -> false
    }
}

internal fun notificationTypeKey(type: String): String = type.trim().lowercase().replace('-', '_')

internal fun notificationTypeLabel(type: String): String = when (notificationTypeKey(type)) {
    "study_reminder", "study_session", "study_plan_ready" -> "Study and learning"
    "streak", "streaks" -> "Streaks"
    "achievement", "achievements" -> "Achievements"
    "cortex_insight" -> "Cortex insights"
    "lesson_ready", "lesson_progress" -> "Lessons"
    "exam_ready" -> "Exams"
    "exam_result", "exam_results" -> "Results"
    "deadline", "task_deadline" -> "Deadlines"
    "announcement", "announcements" -> "Announcements"
    "attendance" -> "Attendance"
    "teacher_feedback" -> "Teacher feedback"
    "teacher_message" -> "School messages"
    else -> "System"
}

private fun notificationTimestamp(value: String): String = runCatching {
    DateTimeFormatter.ofPattern("d MMM · HH:mm")
        .withZone(ZoneId.systemDefault())
        .format(Instant.parse(value))
}.getOrDefault(value)

internal fun nativeDestinationIndexForHref(href: String): Int {
    if (!isSafeNativeNotificationHref(href)) return 0
    val path = href.substringBefore('?').substringBefore('#').trimEnd('/').lowercase()
    return when {
        path.startsWith("/learn") || path.startsWith("/courses") || path.startsWith("/tutorials") -> 1
        path.startsWith("/announcements") || path.startsWith("/school-messages") -> 0
        path.startsWith("/practice") || path.startsWith("/focus") || path.startsWith("/exam") || path.startsWith("/past-papers") -> 2
        path.startsWith("/verify") || path.startsWith("/extract") -> 3
        path.startsWith("/profile") || path.startsWith("/settings") || path.startsWith("/achievements") || path.startsWith("/insights") -> 4
        path.startsWith("/plan") || path.startsWith("/timetable") || path.startsWith("/study-plan") -> 5
        else -> 0
    }
}
