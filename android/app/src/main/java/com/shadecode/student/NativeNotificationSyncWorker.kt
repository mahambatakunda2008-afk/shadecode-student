package com.shadecode.student

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.util.concurrent.TimeUnit

/**
 * Device-level notification fallback.
 *
 * It polls the user's durable notification inbox while push delivery is not
 * available, then posts eligible unread items through Android's notification
 * manager. A small account-scoped delivery ledger prevents repeat alerts.
 */
internal fun isNativeNotificationRefreshStillOwned(
    activeAccountId: String?,
    activeRefreshToken: String?,
    workerAccountId: String,
    workerRefreshToken: String?,
): Boolean =
    !activeAccountId.isNullOrBlank() &&
        !activeRefreshToken.isNullOrBlank() &&
        !workerAccountId.isBlank() &&
        !workerRefreshToken.isNullOrBlank() &&
        activeAccountId == workerAccountId &&
        activeRefreshToken == workerRefreshToken

internal fun nativeNotificationDestinationForHref(href: String?): String {
    if (href == null || !isSafeNativeNotificationHref(href)) return "home"
    val path = href.substringBefore('?').substringBefore('#').trimEnd('/').lowercase()
    return when {
        path == "/tasks" || path.startsWith("/tasks/") -> "tasks"
        path == "/focus" || path.startsWith("/focus/") -> "focus"
        path == "/exam-sim" || path.startsWith("/exam-sim/") -> "exam-sim"
        path == "/exam" || path.startsWith("/exam/") ||
            path == "/past-papers" || path.startsWith("/past-papers/") -> "exam"
        path == "/learn" || path.startsWith("/learn/") ||
            path == "/courses" || path.startsWith("/courses/") -> "learn"
        path == "/study-plan" || path.startsWith("/study-plan/") ||
            path == "/timetable" || path.startsWith("/timetable/") -> "plan"
        else -> "home"
    }
}

class NativeNotificationSyncWorker(
    context: Context,
    parameters: WorkerParameters,
) : CoroutineWorker(context, parameters) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val accountId = inputData.getString(KEY_ACCOUNT_ID)
            ?: return@withContext Result.failure()
        val store = NativeStore(applicationContext)
        var session = store.readSession()?.takeIf { it.userId == accountId }
            ?: return@withContext Result.success()
        val api = NativeApi()

        try {
            var preferences = store.readNotificationPreferencesCache(accountId)
            preferences = runCatching { api.loadNotificationPreferences(session) }
                .getOrElse { preferences }
            store.saveNotificationPreferencesCache(accountId, preferences)
            if (!preferences.enabled || !NativeNotifications.notificationsAllowed(applicationContext)) {
                return@withContext Result.success()
            }

            val notifications = try {
                api.loadNotifications(session, limit = 60)
            } catch (firstFailure: Exception) {
                val authFailure = firstFailure.message.orEmpty().let {
                    it.contains("Request failed (401)") || it.contains("Request failed (403)")
                }
                if (!authFailure || session.refreshToken.isBlank()) throw firstFailure
                // Another login or refresh may have replaced this worker's session
                // while the failed request was in flight. Never write stale tokens
                // over the currently active account/session.
                val beforeRefresh = store.readSession() ?: return@withContext Result.success()
                if (!isNativeNotificationRefreshStillOwned(
                        beforeRefresh.userId, beforeRefresh.refreshToken, accountId, session.refreshToken,
                    )
                ) return@withContext Result.success()
                val refreshed = api.refreshSession(beforeRefresh)
                if (refreshed.userId != accountId) return@withContext Result.success()
                if (!store.saveSessionIfUnchanged(accountId, beforeRefresh.refreshToken, refreshed)) {
                    return@withContext Result.success()
                }
                session = refreshed
                preferences = runCatching { api.loadNotificationPreferences(session) }.getOrElse { preferences }
                store.saveNotificationPreferencesCache(accountId, preferences)
                api.loadNotifications(session, limit = 60)
            }

            // Keep notifications quiet overnight. They remain unread and are picked
            // up by the next scheduled poll after quiet hours end.
            val zone = runCatching { ZoneId.of(preferences.timezone) }.getOrDefault(ZoneId.systemDefault())
            val localTime = java.time.ZonedDateTime.now(zone).toLocalTime()
            val quietStart = runCatching { LocalTime.parse(preferences.quietHoursStart) }.getOrDefault(DEFAULT_QUIET_START)
            val quietEnd = runCatching { LocalTime.parse(preferences.quietHoursEnd) }.getOrDefault(DEFAULT_QUIET_END)
            if (isWithinNativeQuietHours(localTime, quietStart, quietEnd)) return@withContext Result.success()

            val cutoff = Instant.now().minusSeconds(MAX_AGE_SECONDS)
            val eligible = notifications
                .filter { it.readAt == null && it.title.isNotBlank() }
                .filter { preferencesForType(it.type, preferences) }
                .filter { runCatching { Instant.parse(it.createdAt).isAfter(cutoff) }.getOrDefault(false) }
                .sortedBy { it.createdAt }

            var deliveredThisRun = 0
            for (item in eligible) {
                if (isStopped || deliveredThisRun >= MAX_PER_RUN) break
                if (store.wasDeviceNotificationDelivered(accountId, item.id)) continue
                // A worker can outlive the login that scheduled it. Never deliver
                // an account's inbox after the active device session has changed.
                if (store.readSession()?.userId != accountId) break
                val channel = channelFor(item.type)
                val data = Data.Builder()
                    .putString(NativeNotifications.KEY_ID, item.id)
                    .putString(NativeNotifications.KEY_TITLE, item.title)
                    .putString(NativeNotifications.KEY_BODY, item.body)
                    .putString(NativeNotifications.KEY_CHANNEL, channel)
                    .putString(NativeNotifications.KEY_DESTINATION, destinationFor(item.href))
                    .putString(NativeNotifications.KEY_USER_ID, accountId)
                    .build()
                if (NativeNotifications.deliver(applicationContext, data)) {
                    store.recordDeviceNotificationDelivered(accountId, item.id)
                    deliveredThisRun++
                }
            }
            Result.success()
        } catch (failure: Exception) {
            val message = failure.message.orEmpty()
            if (message.contains("Request failed (400)") || message.contains("Request failed (404)")) {
                Result.failure()
            } else {
                Result.retry()
            }
        }
    }

    private fun channelFor(type: String): String = nativeNotificationChannelForType(type)

    private fun destinationFor(href: String?): String = nativeNotificationDestinationForHref(href)

    companion object {
        private const val KEY_ACCOUNT_ID = "account_id"
        private const val ONE_TIME_PREFIX = "shadecode-device-notifications-initial-"
        private const val PERIODIC_PREFIX = "shadecode-device-notifications-poll-"
        private const val MAX_AGE_SECONDS = 24L * 60L * 60L
        private const val MAX_PER_RUN = 5
        private val DEFAULT_QUIET_START: LocalTime = LocalTime.of(21, 0)
        private val DEFAULT_QUIET_END: LocalTime = LocalTime.of(8, 0)

        fun schedule(context: Context, accountId: String) {
            if (accountId.isBlank()) return
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val input = Data.Builder().putString(KEY_ACCOUNT_ID, accountId).build()
            val initial = OneTimeWorkRequestBuilder<NativeNotificationSyncWorker>()
                .setConstraints(constraints)
                .setInputData(input)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            val periodic = PeriodicWorkRequestBuilder<NativeNotificationSyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .setInputData(input)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            val manager = WorkManager.getInstance(context.applicationContext)
            manager.enqueueUniqueWork(ONE_TIME_PREFIX + accountId, ExistingWorkPolicy.KEEP, initial)
            manager.enqueueUniquePeriodicWork(
                PERIODIC_PREFIX + accountId,
                ExistingPeriodicWorkPolicy.KEEP,
                periodic,
            )
        }
    }
}



internal fun nativeReminderNextAllowedInstant(
    now: Instant,
    timezone: String,
    quietHoursStart: String,
    quietHoursEnd: String,
): Instant {
    val zone = runCatching { ZoneId.of(timezone) }.getOrDefault(ZoneId.systemDefault())
    val localNow = now.atZone(zone)
    val start = runCatching { LocalTime.parse(quietHoursStart) }.getOrDefault(LocalTime.of(21, 0))
    val end = runCatching { LocalTime.parse(quietHoursEnd) }.getOrDefault(LocalTime.of(8, 0))
    if (start == end) return now
    val time = localNow.toLocalTime()
    val quiet = if (start < end) time >= start && time < end else time >= start || time < end
    if (!quiet) return now
    val endDate = when {
        start < end -> localNow.toLocalDate()
        time < end -> localNow.toLocalDate()
        else -> localNow.toLocalDate().plusDays(1)
    }
    return endDate.atTime(end).atZone(zone).toInstant()
}

internal fun isNativeReminderInQuietHours(
    now: Instant,
    timezone: String,
    quietHoursStart: String,
    quietHoursEnd: String,
): Boolean {
    val zone = runCatching { ZoneId.of(timezone) }.getOrDefault(ZoneId.systemDefault())
    val localTime = now.atZone(zone).toLocalTime()
    val start = runCatching { LocalTime.parse(quietHoursStart) }.getOrDefault(LocalTime.of(21, 0))
    val end = runCatching { LocalTime.parse(quietHoursEnd) }.getOrDefault(LocalTime.of(8, 0))
    return isWithinNativeQuietHours(localTime, start, end)
}

internal fun isWithinNativeQuietHours(now: LocalTime, start: LocalTime, end: LocalTime): Boolean {
    if (start == end) return false
    return if (start < end) {
        now >= start && now < end
    } else {
        now >= start || now < end
    }
}


/** Keep Android's channel controls aligned with the notification preferences categories. */
internal fun nativeNotificationChannelForType(type: String): String = when (notificationTypeKey(type)) {
    "deadline", "task_deadline" -> NativeNotifications.CHANNEL_TASKS
    "exam_ready", "exam_result", "exam_results" -> NativeNotifications.CHANNEL_EXAMS
    "announcement", "announcements", "teacher_feedback", "teacher_message", "attendance" ->
        NativeNotifications.CHANNEL_ANNOUNCEMENTS
    "system" -> NativeNotifications.CHANNEL_SYSTEM
    "study_reminder", "study_session", "study_plan_ready",
    "streak", "streaks", "achievement", "achievements",
    "cortex_insight", "lesson_ready", "lesson_progress" -> NativeNotifications.CHANNEL_STUDY
    else -> NativeNotifications.CHANNEL_SYSTEM
}
