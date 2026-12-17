package com.shadecode.student.reminders

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import org.json.JSONArray
import org.json.JSONObject
import java.time.DayOfWeek
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit

/**
 * Native reminder scheduling for Shadecode Student.
 *
 * Wall-clock alarms use AlarmManager and are restored after reboot.
 * Deferrable task/calendar reminders use WorkManager, which survives process
 * death and is persisted by Android. Exact alarms are only scheduled when the
 * learner has granted Android's exact-alarm special access.
 */
object ShadecodeReminderScheduler {
    const val CHANNEL_ID = "shadecode_reminders"
    private const val PREFS = "shadecode_scheduled_alarms"
    private const val ACTION_ALARM = "com.shadecode.student.reminders.ALARM"

    enum class AlarmResult { SCHEDULED, EXACT_ALARM_ACCESS_REQUIRED, INVALID_TIME }

    fun canScheduleExactAlarms(context: Context): Boolean {
        val manager = context.getSystemService(AlarmManager::class.java)
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
    }

    fun scheduleAlarm(context: Context, id: String, title: String, triggerAtMillis: Long): AlarmResult {
        if (id.isBlank() || title.isBlank() || triggerAtMillis <= System.currentTimeMillis()) {
            return AlarmResult.INVALID_TIME
        }
        if (!canScheduleExactAlarms(context)) return AlarmResult.EXACT_ALARM_ACCESS_REQUIRED

        val appContext = context.applicationContext
        val prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val payload = JSONObject().put("type", "once").put("title", title).put("trigger", triggerAtMillis)
        check(prefs.edit().putString(id, payload.toString()).commit()) {
            "The alarm could not be saved locally."
        }
        schedulePersistedAlarm(appContext, id, title, triggerAtMillis)
        return AlarmResult.SCHEDULED
    }

    /**
     * Schedules a recurring wall-clock alarm in an IANA time zone.
     * daysOfWeek uses ISO-8601 values: Monday=1 through Sunday=7.
     * The next occurrence is recalculated after delivery and after reboot,
     * so daylight-saving transitions do not turn the reminder into a fixed UTC time.
     */
    fun scheduleRecurringAlarm(
        context: Context,
        id: String,
        title: String,
        localTime: LocalTime,
        daysOfWeek: Set<Int>,
        zoneId: String = ZoneId.systemDefault().id,
    ): AlarmResult {
        if (id.isBlank() || title.isBlank() || daysOfWeek.isEmpty() ||
            daysOfWeek.any { it !in 1..7 }
        ) return AlarmResult.INVALID_TIME
        if (!canScheduleExactAlarms(context)) return AlarmResult.EXACT_ALARM_ACCESS_REQUIRED
        val zone = runCatching { ZoneId.of(zoneId) }.getOrNull() ?: return AlarmResult.INVALID_TIME
        val now = System.currentTimeMillis()
        val next = nextOccurrence(now, localTime, daysOfWeek, zone)
            ?: return AlarmResult.INVALID_TIME
        val payload = JSONObject()
            .put("type", "recurring")
            .put("title", title)
            .put("hour", localTime.hour)
            .put("minute", localTime.minute)
            .put("days", JSONArray(daysOfWeek.sorted()))
            .put("zoneId", zone.id)
            .put("trigger", next)
        val appContext = context.applicationContext
        check(appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(id, payload.toString()).commit()) {
            "The recurring alarm could not be saved locally."
        }
        schedulePersistedAlarm(appContext, id, title, next)
        return AlarmResult.SCHEDULED
    }

    internal fun nextOccurrence(
        afterMillis: Long,
        localTime: LocalTime,
        daysOfWeek: Set<Int>,
        zone: ZoneId,
    ): Long? {
        val now = java.time.Instant.ofEpochMilli(afterMillis).atZone(zone)
        for (offset in 0L..7L) {
            val date = now.toLocalDate().plusDays(offset)
            if (date.dayOfWeek.value !in daysOfWeek) continue
            val candidate = ZonedDateTime.of(date, localTime, zone)
            val trigger = candidate.toInstant().toEpochMilli()
            if (trigger > afterMillis) return trigger
        }
        return null
    }

    fun cancelAlarm(context: Context, id: String) {
        val appContext = context.applicationContext
        val manager = appContext.getSystemService(AlarmManager::class.java)
        manager.cancel(alarmPendingIntent(appContext, id))
        appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(id).apply()
    }

    /** WorkManager is intentionally used for deferrable reminders, not exact alarms. */
    fun scheduleReminder(
        context: Context,
        id: String,
        title: String,
        message: String,
        triggerAtMillis: Long,
    ) {
        require(id.isNotBlank() && title.isNotBlank())
        val delay = (triggerAtMillis - System.currentTimeMillis()).coerceAtLeast(0L)
        val request = OneTimeWorkRequestBuilder<ShadecodeReminderWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .setInputData(workDataOf("id" to id, "title" to title, "message" to message))
            .addTag("shadecode-reminder:$id")
            .build()
        WorkManager.getInstance(context.applicationContext)
            .enqueueUniqueWork("shadecode-reminder:$id", ExistingWorkPolicy.REPLACE, request)
    }

    fun cancelReminder(context: Context, id: String) {
        WorkManager.getInstance(context.applicationContext).cancelUniqueWork("shadecode-reminder:$id")
    }

    internal fun showNotification(context: Context, id: String, title: String, message: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        createChannel(context)
        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val contentIntent = launchIntent?.let {
            PendingIntent.getActivity(
                context, id.hashCode(), it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
        val notification = Notification.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(Notification.BigTextStyle().bigText(message))
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .apply { if (contentIntent != null) setContentIntent(contentIntent) }
            .build()
        NotificationManagerCompat.from(context).notify(id.hashCode(), notification)
    }

    internal fun restoreAlarms(context: Context) {
        if (!canScheduleExactAlarms(context)) return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        prefs.all.forEach { (id, raw) ->
            if (raw !is String) return@forEach
            runCatching {
                val value = JSONObject(raw)
                val title = value.getString("title")
                if (value.optString("type") == "recurring") {
                    val daysJson = value.getJSONArray("days")
                    val days = (0 until daysJson.length()).map { daysJson.getInt(it) }.toSet()
                    val zone = ZoneId.of(value.getString("zoneId"))
                    val time = LocalTime.of(value.getInt("hour"), value.getInt("minute"))
                    val next = nextOccurrence(now, time, days, zone)
                        ?: error("No next recurring alarm occurrence.")
                    value.put("trigger", next)
                    prefs.edit().putString(id, value.toString()).apply()
                    schedulePersistedAlarm(context, id, title, next)
                } else {
                    val trigger = value.getLong("trigger")
                    if (trigger <= now) {
                        prefs.edit().remove(id).apply()
                    } else {
                        schedulePersistedAlarm(context, id, title, trigger)
                    }
                }
            }.onFailure { prefs.edit().remove(id).apply() }
        }
    }

    private fun schedulePersistedAlarm(context: Context, id: String, title: String, trigger: Long) {
        val intent = Intent(context, ShadecodeAlarmReceiver::class.java)
            .setAction(ACTION_ALARM)
            .putExtra("id", id)
            .putExtra("title", title)
        val pending = PendingIntent.getBroadcast(
            context, id.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        context.getSystemService(AlarmManager::class.java)
            .setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pending)
    }

    private fun alarmPendingIntent(context: Context, id: String): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            id.hashCode(),
            Intent(context, ShadecodeAlarmReceiver::class.java).setAction(ACTION_ALARM),
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
        ) ?: PendingIntent.getBroadcast(
            context,
            id.hashCode(),
            Intent(context, ShadecodeAlarmReceiver::class.java).setAction(ACTION_ALARM),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    private fun createChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Study and calendar reminders", NotificationManager.IMPORTANCE_HIGH)
                .apply { description = "Alarms and reminders scheduled in Shadecode Student." },
        )
    }

    internal fun consumeAlarm(context: Context, id: String, title: String) {
        showNotification(context, id, title, "Your scheduled Shadecode alarm.")
        val appContext = context.applicationContext
        val prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(id, null) ?: return
        runCatching {
            val value = JSONObject(raw)
            if (value.optString("type") != "recurring") {
                prefs.edit().remove(id).apply()
                return
            }
            val daysJson = value.getJSONArray("days")
            val days = (0 until daysJson.length()).map { daysJson.getInt(it) }.toSet()
            val zone = ZoneId.of(value.getString("zoneId"))
            val time = LocalTime.of(value.getInt("hour"), value.getInt("minute"))
            val next = nextOccurrence(System.currentTimeMillis(), time, days, zone)
                ?: error("No next recurring alarm occurrence.")
            value.put("trigger", next)
            check(prefs.edit().putString(id, value.toString()).commit())
            schedulePersistedAlarm(appContext, id, title, next)
        }.onFailure {
            prefs.edit().remove(id).apply()
        }
    }
}

class ShadecodeAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val title = intent.getStringExtra("title") ?: "Shadecode alarm"
        ShadecodeReminderScheduler.consumeAlarm(context, id, title)
    }
}

class ShadecodeReminderWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val id = inputData.getString("id") ?: return Result.failure()
        val title = inputData.getString("title") ?: "Study reminder"
        val message = inputData.getString("message") ?: "It is time for your planned study activity."
        ShadecodeReminderScheduler.showNotification(applicationContext, id, title, message)
        return Result.success()
    }
}

class ShadecodeReminderRestoreReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            intent.action == AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED ||
            intent.action == Intent.ACTION_TIME_CHANGED ||
            intent.action == Intent.ACTION_TIMEZONE_CHANGED
        ) {
            ShadecodeReminderScheduler.restoreAlarms(context.applicationContext)
        }
    }
}
