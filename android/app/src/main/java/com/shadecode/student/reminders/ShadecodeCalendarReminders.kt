package com.shadecode.student.reminders

import android.content.Context

/**
 * Bridges an event's absolute start instant to a durable, deferrable reminder.
 * All-day events should pass a start instant computed from their event date
 * and IANA time zone by the calendar layer, never a UTC-midnight guess.
 */
object ShadecodeCalendarReminders {
    fun scheduleEventReminder(
        context: Context,
        eventId: String,
        eventTitle: String,
        eventStartEpochMillis: Long,
        leadTimeMillis: Long = 10 * 60 * 1000L,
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
