package com.shadecode.student

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.net.Uri
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Native notification infrastructure.
 *
 * Reminders are scheduled with WorkManager (battery-aware and inexact by design).
 * The OS owns per-channel controls, so learners can silence a category without
 * losing every other kind of notification.
 */
internal object NativeNotifications {
    const val CHANNEL_STUDY = "study_reminders"
    const val CHANNEL_TASKS = "task_deadlines"
    const val CHANNEL_EXAMS = "exam_sessions"
    const val CHANNEL_ANNOUNCEMENTS = "announcements"
    const val CHANNEL_SYSTEM = "system_updates"

    const val KEY_ID = "notification_id"
    const val KEY_TITLE = "notification_title"
    const val KEY_BODY = "notification_body"
    const val KEY_CHANNEL = "notification_channel"
    const val KEY_DESTINATION = "notification_destination"
    const val KEY_USER_ID = "notification_user_id"

    fun createChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java)
        val channels = listOf(
            NotificationChannel(CHANNEL_STUDY, "Study reminders", NotificationManager.IMPORTANCE_DEFAULT)
                .apply { description = "Planned study sessions and gentle learning reminders." },
            NotificationChannel(CHANNEL_TASKS, "Tasks and deadlines", NotificationManager.IMPORTANCE_HIGH)
                .apply { description = "Reminders for assignments and tasks you choose to track." },
            NotificationChannel(CHANNEL_EXAMS, "Exam sessions", NotificationManager.IMPORTANCE_HIGH)
                .apply { description = "Exam simulation and scheduled assessment reminders." },
            NotificationChannel(CHANNEL_ANNOUNCEMENTS, "Announcements", NotificationManager.IMPORTANCE_DEFAULT)
                .apply { description = "Relevant school, class and learning-space announcements." },
            NotificationChannel(CHANNEL_SYSTEM, "Shadecode updates", NotificationManager.IMPORTANCE_LOW)
                .apply { description = "Important account, sync and app status information." },
        )
        manager.createNotificationChannels(channels)
    }

    fun notificationsAllowed(context: Context): Boolean {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
        return Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    }

    fun scheduleReminder(
        context: Context,
        id: String,
        title: String,
        body: String,
        triggerAtMillis: Long,
        channel: String = CHANNEL_STUDY,
        destination: String = "home",
        accountId: String,
    ) {
        require(accountId.isNotBlank()) { "Reminder account cannot be blank." }
        require(id.isNotBlank()) { "Reminder ID cannot be blank." }
        require(title.isNotBlank()) { "Reminder title cannot be blank." }
        require(channel in setOf(CHANNEL_STUDY, CHANNEL_TASKS, CHANNEL_EXAMS, CHANNEL_ANNOUNCEMENTS, CHANNEL_SYSTEM)) {
            "Unsupported notification channel."
        }
        val delay = (triggerAtMillis - System.currentTimeMillis()).coerceAtLeast(0L)
        val input = Data.Builder()
            .putString(KEY_ID, id)
            .putString(KEY_TITLE, title.take(100))
            .putString(KEY_BODY, body.take(500))
            .putString(KEY_CHANNEL, channel)
            .putString(KEY_DESTINATION, destination.take(80))
            .putString(KEY_USER_ID, accountId)
            .build()
        val request = OneTimeWorkRequestBuilder<NativeReminderWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .setInputData(input)
            .addTag(reminderWorkTag(id))
            .addTag(reminderAccountWorkTag(accountId))
            .build()
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            "shadecode-reminder-$id",
            ExistingWorkPolicy.REPLACE,
            request,
        )
    }

    fun cancelReminder(context: Context, id: String) {
        if (id.isBlank()) return
        WorkManager.getInstance(context.applicationContext).apply {
            cancelUniqueWork("shadecode-reminder-$id")
            cancelAllWorkByTag(reminderWorkTag(id))
        }
    }

    internal fun deferReminder(context: Context, data: Data, triggerAtMillis: Long) {
        val id = data.getString(KEY_ID)?.takeIf { it.isNotBlank() } ?: return
        val delay = (triggerAtMillis - System.currentTimeMillis()).coerceAtLeast(0L)
        val request = OneTimeWorkRequestBuilder<NativeReminderWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .setInputData(data)
            .addTag(reminderWorkTag(id))
            .addTag(data.getString(KEY_USER_ID)?.takeIf { it.isNotBlank() }?.let(::reminderAccountWorkTag) ?: "shadecode-reminder-account-unknown")
            .build()
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            "shadecode-reminder-deferred-$id-$triggerAtMillis",
            ExistingWorkPolicy.REPLACE,
            request,
        )
    }

    private fun reminderWorkTag(id: String) = "shadecode-reminder-tag-$id"
    private fun reminderAccountWorkTag(accountId: String) = "shadecode-reminder-account-$accountId"

    fun cancelAccountReminders(context: Context, accountId: String) {
        if (accountId.isBlank()) return
        WorkManager.getInstance(context.applicationContext).cancelAllWorkByTag(reminderAccountWorkTag(accountId))
    }

    internal fun deliver(context: Context, data: Data): Boolean {
        if (!notificationsAllowed(context)) return false
        val id = data.getString(KEY_ID).orEmpty()
        val title = data.getString(KEY_TITLE).orEmpty()
        val body = data.getString(KEY_BODY).orEmpty()
        val channel = data.getString(KEY_CHANNEL) ?: CHANNEL_STUDY
        val destination = data.getString(KEY_DESTINATION) ?: "home"
        if (id.isBlank() || title.isBlank()) return false

        val supportedChannels = setOf(CHANNEL_STUDY, CHANNEL_TASKS, CHANNEL_EXAMS, CHANNEL_ANNOUNCEMENTS, CHANNEL_SYSTEM)
        if (channel !in supportedChannels) return false

        // Intent data gives each reminder a distinct PendingIntent identity.
        // Notification tags also avoid hash-code collisions between unrelated IDs.
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            this.data = Uri.parse("shadecode://notification/${Uri.encode(id)}")
            putExtra(KEY_DESTINATION, destination)
            putExtra(KEY_ID, id)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val actionLabel = nativeNotificationActionLabel(destination)
        val notification = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stat_shadecode)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(
                when (channel) {
                    CHANNEL_TASKS -> NotificationCompat.CATEGORY_REMINDER
                    CHANNEL_EXAMS -> NotificationCompat.CATEGORY_EVENT
                    CHANNEL_ANNOUNCEMENTS -> NotificationCompat.CATEGORY_SOCIAL
                    else -> NotificationCompat.CATEGORY_RECOMMENDATION
                }
            )
            .setPriority(
                if (channel == CHANNEL_TASKS || channel == CHANNEL_EXAMS) NotificationCompat.PRIORITY_HIGH
                else NotificationCompat.PRIORITY_DEFAULT
            )
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .addAction(0, actionLabel, pendingIntent)
            .build()
        return try {
            NotificationManagerCompat.from(context).notify(id, 0, notification)
            true
        } catch (_: SecurityException) {
            false
        }
    }
}

internal fun isReminderForActiveAccount(activeAccountId: String?, reminderAccountId: String?): Boolean =
    !activeAccountId.isNullOrBlank() &&
        !reminderAccountId.isNullOrBlank() &&
        activeAccountId == reminderAccountId

internal class NativeReminderWorker(
    context: Context,
    parameters: WorkerParameters,
) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result {
        val accountId = inputData.getString(NativeNotifications.KEY_USER_ID)
            ?.takeIf { it.isNotBlank() }
            ?: return Result.failure()
        val store = NativeStore(applicationContext)
        // Scheduled reminders belong to the account that created them. Do not
        // expose an old learner's task or study details after sign-out/account switch.
        if (!isReminderForActiveAccount(store.readSession()?.userId, accountId)) return Result.success()
        val preferences = store.readNotificationPreferencesCache(accountId)
        val categoryEnabled = when (inputData.getString(NativeNotifications.KEY_CHANNEL)) {
            NativeNotifications.CHANNEL_STUDY -> preferences.studyReminders
            NativeNotifications.CHANNEL_TASKS -> preferences.deadlines
            NativeNotifications.CHANNEL_EXAMS -> preferences.examReady || preferences.examResults
            NativeNotifications.CHANNEL_ANNOUNCEMENTS -> preferences.announcements
            NativeNotifications.CHANNEL_SYSTEM -> preferences.system
            else -> false
        }
        if (!preferences.enabled || !categoryEnabled) return Result.success()
        // Keep scheduled reminders alive across quiet hours instead of consuming them.
        val now = java.time.Instant.now()
        val nextAllowed = nativeReminderNextAllowedInstant(
            now,
            preferences.timezone,
            preferences.quietHoursStart,
            preferences.quietHoursEnd,
        )
        if (nextAllowed.isAfter(now)) {
            // A separate tagged work name avoids replacing/cancelling this running worker.
            NativeNotifications.deferReminder(applicationContext, inputData, nextAllowed.toEpochMilli())
            return Result.success()
        }
        if (!NativeNotifications.notificationsAllowed(applicationContext)) {
            // Keep the reminder recoverable if permission is temporarily disabled.
            // A low-frequency check avoids tight retries while allowing delivery
            // after the learner re-enables notifications in Android Settings.
            NativeNotifications.deferReminder(
                applicationContext,
                inputData,
                java.time.Instant.now().plusSeconds(24L * 60L * 60L).toEpochMilli(),
            )
            return Result.success()
        }
        NativeNotifications.deliver(applicationContext, inputData)
        return Result.success()
    }
}


internal fun nativeNotificationActionLabel(destination: String): String {
    val route = destination.substringBefore("?").substringBefore("#").trim('/').lowercase()
    return when {
        route == "tasks" || route.startsWith("tasks/") -> "Open tasks"
        route == "focus" || route.startsWith("focus/") ||
            route == "study-session" || route.startsWith("study-session/") -> "Resume study"
        route == "past-papers" || route.startsWith("past-papers/") ||
            route == "exam" || route.startsWith("exam/") ||
            route == "exam-sim" || route.startsWith("exam-sim/") -> "Continue practice"
        route == "learn" || route.startsWith("learn/") -> "Open lesson"
        route == "announcements" || route.startsWith("announcements/") -> "View announcement"
        route == "school-messages" || route.startsWith("school-messages/") -> "Open message"
        route == "virtual-lab" || route.startsWith("virtual-lab/") -> "Open virtual lab"
        else -> "Open Shadecode"
    }
}
