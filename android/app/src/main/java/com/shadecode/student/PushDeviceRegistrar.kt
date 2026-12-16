package com.shadecode.student

import android.content.Context
import android.content.SharedPreferences
import androidx.work.Data
import java.util.UUID

internal object PushDeviceRegistrar {
    private const val PREFS = "shadecode_push_installation"
    private const val KEY_INSTALLATION_ID = "installation_id"

    fun installationId(context: Context): String {
        val prefs: SharedPreferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existing = prefs.getString(KEY_INSTALLATION_ID, null)
        if (!existing.isNullOrBlank()) return existing
        val created = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_INSTALLATION_ID, created).apply()
        return created
    }

    suspend fun deliverRemoteNotification(context: Context, session: NativeSession, notificationId: String) {
        if (!notificationId.matches(Regex("[0-9a-fA-F-]{36}"))) return
        val api = NativeApi()
        val preferences = runCatching { api.loadNotificationPreferences(session) }.getOrNull() ?: return
        if (!preferences.enabled) return
        val notification = runCatching { api.loadNotifications(session, 100).firstOrNull { it.id == notificationId } }.getOrNull() ?: return
        val categoryEnabled = preferencesForType(notification.type, preferences)
        if (!categoryEnabled || !NativeNotifications.notificationsAllowed(context)) return
        val store = NativeStore(context)
        if (store.wasDeviceNotificationDelivered(session.userId, notification.id)) return
        val zone = runCatching { java.time.ZoneId.of(preferences.timezone) }.getOrDefault(java.time.ZoneId.systemDefault())
        val now = java.time.ZonedDateTime.now(zone).toLocalTime()
        val quietStart = runCatching { java.time.LocalTime.parse(preferences.quietHoursStart) }.getOrDefault(java.time.LocalTime.of(21, 0))
        val quietEnd = runCatching { java.time.LocalTime.parse(preferences.quietHoursEnd) }.getOrDefault(java.time.LocalTime.of(8, 0))
        if (isWithinNativeQuietHours(now, quietStart, quietEnd)) return
        val destination = nativeDestinationForNotification(notification.href)
        val channel = when (notification.type.lowercase().replace('-', '_')) {
            "deadline", "task_deadline", "task-deadline" -> NativeNotifications.CHANNEL_TASKS
            "exam_ready", "exam-ready", "exam_result", "exam_results", "exam-result" -> NativeNotifications.CHANNEL_EXAMS
            "announcement", "announcements", "teacher_feedback", "teacher_message", "attendance" -> NativeNotifications.CHANNEL_ANNOUNCEMENTS
            "system" -> NativeNotifications.CHANNEL_SYSTEM
            else -> NativeNotifications.CHANNEL_STUDY
        }
        val data = Data.Builder()
            .putString(NativeNotifications.KEY_ID, notification.id)
            .putString(NativeNotifications.KEY_TITLE, notification.title)
            .putString(NativeNotifications.KEY_BODY, notification.body)
            .putString(NativeNotifications.KEY_CHANNEL, channel)
            .putString(NativeNotifications.KEY_DESTINATION, destination)
            .putString(NativeNotifications.KEY_USER_ID, session.userId)
            .build()
        if (NativeNotifications.deliver(context, data)) {
            store.recordDeviceNotificationDelivered(session.userId, notification.id)
        }
    }

    private fun nativeDestinationForNotification(href: String?): String {
        val path = href?.takeIf(::isSafeNativeNotificationHref)?.lowercase().orEmpty()
        return when {
            path.startsWith("/tasks") -> "tasks"
            path.startsWith("/focus") || path.startsWith("/study-session") -> "focus"
            path.startsWith("/past-papers") || path.startsWith("/exams") -> "past-papers"
            path.startsWith("/exam-sim") -> "exam-sim"
            path.startsWith("/learn") || path.startsWith("/courses") || path.startsWith("/tutorials") -> "learn"
            path.startsWith("/notifications") -> "notifications"
            path.startsWith("/announcements") -> "announcements"
            path.startsWith("/school-messages") -> "school-messages"
            else -> "home"
        }
    }
}
