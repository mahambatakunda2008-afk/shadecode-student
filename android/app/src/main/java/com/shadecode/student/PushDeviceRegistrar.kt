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
        val categoryEnabled = when (notification.type.lowercase()) {
            "study_reminder", "study-reminder" -> preferences.studyReminders
            "streak", "streaks" -> preferences.streaks
            "achievement", "achievements" -> preferences.achievements
            "cortex_insight", "cortex-insight" -> preferences.cortexInsights
            "lesson_ready", "lesson-ready" -> preferences.lessonReady
            "exam_ready", "exam-ready" -> preferences.examReady
            "exam_result", "exam_results", "exam-result" -> preferences.examResults
            "deadline", "task_deadline", "task-deadline" -> preferences.deadlines
            "announcement", "announcements", "teacher_feedback", "teacher_message", "attendance" -> preferences.announcements
            "system" -> preferences.system
            else -> preferences.system
        }
        if (!categoryEnabled || !NativeNotifications.notificationsAllowed(context)) return
        val destination = nativeDestinationForNotification(notification.href)
        val channel = when (notification.type.lowercase()) {
            "study_reminder", "study-reminder" -> NativeNotifications.CHANNEL_STUDY
            "deadline", "task_deadline", "task-deadline" -> NativeNotifications.CHANNEL_TASKS
            "exam_ready", "exam-ready", "exam_result", "exam_results", "exam-result" -> NativeNotifications.CHANNEL_EXAMS
            "announcement", "announcements", "teacher_feedback", "teacher_message", "attendance" -> NativeNotifications.CHANNEL_ANNOUNCEMENTS
            else -> NativeNotifications.CHANNEL_SYSTEM
        }
        val data = Data.Builder()
            .putString(NativeNotifications.KEY_ID, notification.id)
            .putString(NativeNotifications.KEY_TITLE, notification.title)
            .putString(NativeNotifications.KEY_BODY, notification.body)
            .putString(NativeNotifications.KEY_CHANNEL, channel)
            .putString(NativeNotifications.KEY_DESTINATION, destination)
            .putString(NativeNotifications.KEY_USER_ID, session.userId)
            .build()
        NativeNotifications.deliver(context, data)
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
