package com.shadecode.student.platform

import android.content.Context
import android.content.Intent
import android.provider.AlarmClock
import android.provider.CalendarContract
import com.shadecode.student.CalendarActionResult
import com.shadecode.student.StudyCalendarAdapter
import com.shadecode.student.StudyCalendarEvent

/**
 * Android adapter hands calendar creation to the user's chosen calendar app.
 * No calendar database permission or Google account access is requested by SC Student.
 */
class AndroidStudyCalendarAdapter(private val context: Context) : StudyCalendarAdapter {
    override fun createEvent(event: StudyCalendarEvent): CalendarActionResult {
        if (event.id.isBlank() || event.title.isBlank()) {
            return CalendarActionResult(false, "A calendar event needs an ID and title.")
        }
        if (event.endEpochMillis <= event.startEpochMillis) {
            return CalendarActionResult(false, "The event end must be after its start.")
        }
        return runCatching {
            val intent = Intent(Intent.ACTION_INSERT).apply {
                data = CalendarContract.Events.CONTENT_URI
                putExtra(CalendarContract.Events.TITLE, event.title)
                putExtra(CalendarContract.Events.DESCRIPTION, event.description)
                putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, event.startEpochMillis)
                putExtra(CalendarContract.EXTRA_EVENT_END_TIME, event.endEpochMillis)
                putExtra(CalendarContract.Events.EVENT_TIMEZONE, event.timeZoneId)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (intent.resolveActivity(context.packageManager) == null) {
                error("No calendar app is available on this device.")
            }
            context.startActivity(intent)
            CalendarActionResult(true, "Your calendar app opened. Review and save the event there.")
        }.getOrElse { failure ->
            CalendarActionResult(false, failure.message ?: "Could not open the calendar app.")
        }
    }

    override fun openClock(): CalendarActionResult = runCatching {
        val intent = Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (intent.resolveActivity(context.packageManager) == null) {
            error("No compatible clock app is available on this device.")
        }
        context.startActivity(intent)
        CalendarActionResult(true, "Opening your device clock.")
    }.getOrElse { failure ->
        CalendarActionResult(false, failure.message ?: "Could not open the clock app.")
    }
}
