package com.shadecode.student.reminders

import android.content.Context
import com.shadecode.student.calendar.AndroidCalendarProvider
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * Reconciles reminders for events in the Android device calendars.
 *
 * Android represents all-day provider instances as UTC date boundaries. For
 * those events, the reminder is placed at 09:00 in the device's current zone;
 * timed events retain their provider-supplied absolute instant.
 */
object ShadecodeCalendarReminders {
    private const val PREFS = "shadecode_calendar_reminder_index"
    private const val INDEX_KEY = "android_provider_events"
    private const val LEAD_TIME_MILLIS = 10 * 60 * 1000L

    fun reconcileDeviceEvents(
        context: Context,
        events: List<AndroidCalendarProvider.Event>,
        nowEpochMillis: Long = System.currentTimeMillis(),
    ) {
        val appContext = context.applicationContext
        val index = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val previous = index.getStringSet(INDEX_KEY, emptySet()).orEmpty().toSet()
        val desired = linkedMapOf<String, Pair<String, Long>>()
        val deviceZone = ZoneId.systemDefault()

        events.forEach { event ->
            if (event.id.isBlank() || event.title.isBlank()) return@forEach
            val eventStart = runCatching {
                if (event.allDay) {
                    Instant.ofEpochMilli(event.startAt)
                        .atZone(ZoneOffset.UTC)
                        .toLocalDate()
                        .atTime(LocalTime.of(9, 0))
                        .atZone(deviceZone)
                        .toInstant()
                        .toEpochMilli()
                } else {
                    event.startAt
                }
            }.getOrNull() ?: return@forEach
            val trigger = eventStart - if (event.allDay) 0L else LEAD_TIME_MILLIS
            if (trigger > nowEpochMillis) {
                desired["calendar:" + event.id] = event.title to trigger
            }
        }

        val desiredIds = desired.keys
        (previous - desiredIds).forEach {
            ShadecodeReminderScheduler.cancelReminder(appContext, it)
        }
        desired.forEach { (id, reminder) ->
            ShadecodeReminderScheduler.scheduleReminder(
                context = appContext,
                id = id,
                title = "Upcoming calendar event",
                message = reminder.first,
                triggerAtMillis = reminder.second,
            )
        }
        index.edit().putStringSet(INDEX_KEY, desiredIds.toSet()).commit()
    }

    fun cancelDeviceCalendarReminders(context: Context) {
        val appContext = context.applicationContext
        val index = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val previous = index.getStringSet(INDEX_KEY, emptySet()).orEmpty().toSet()
        previous.forEach { ShadecodeReminderScheduler.cancelReminder(appContext, it) }
        index.edit().remove(INDEX_KEY).commit()
    }

    fun scheduleEventReminder(
        context: Context,
        eventId: String,
        eventTitle: String,
        eventStartEpochMillis: Long,
        leadTimeMillis: Long = LEAD_TIME_MILLIS,
    ) {
        require(eventId.isNotBlank() && eventTitle.isNotBlank())
        require(leadTimeMillis >= 0L)
        ShadecodeReminderScheduler.scheduleReminder(
            context = context,
            id = "calendar:$eventId",
            title = "Upcoming event",
            message = eventTitle,
            triggerAtMillis = eventStartEpochMillis - leadTimeMillis,
        )
    }

    fun cancelEventReminder(context: Context, eventId: String) {
        ShadecodeReminderScheduler.cancelReminder(context, "calendar:$eventId")
    }
}
