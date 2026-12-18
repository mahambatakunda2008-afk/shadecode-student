package com.shadecode.student.calendar

import android.Manifest
import android.content.ContentResolver
import android.content.Context
import android.content.pm.PackageManager
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import java.time.ZoneId

/**
 * Read-only adapter over calendars already synced to the Android device.
 *
 * Google and Outlook accounts appear here only when Android has synced them
 * through a calendar provider and the learner grants READ_CALENDAR access.
 * This adapter never requests credentials and never writes to provider events.
 */
class AndroidCalendarProvider(private val context: Context) {
    data class Event(
        val id: String,
        val source: String,
        val externalId: String,
        val title: String,
        val description: String,
        val location: String,
        val startAt: Long,
        val endAt: Long,
        val allDay: Boolean,
        val timeZoneId: String,
        val calendarName: String,
        val accountName: String,
        val accountType: String,
    )

    fun hasReadPermission(): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALENDAR) ==
            PackageManager.PERMISSION_GRANTED

    /**
     * Reads events overlapping [fromInclusive, toExclusive]. Call only after
     * the UI has obtained runtime READ_CALENDAR consent.
     */
    fun events(fromInclusive: Long, toExclusive: Long): List<Event> {
        require(toExclusive >= fromInclusive) { "Calendar range is invalid." }
        check(hasReadPermission()) { "Calendar access has not been granted." }

        val uri = CalendarContract.Instances.CONTENT_URI.buildUpon()
            .appendPath(fromInclusive.toString())
            .appendPath(toExclusive.toString())
            .build()
        data class CalendarMeta(val name: String, val accountName: String, val accountType: String)
        val resolver: ContentResolver = context.contentResolver
        val calendars = mutableMapOf<String, CalendarMeta>()
        resolver.query(
            CalendarContract.Calendars.CONTENT_URI,
            arrayOf(
                CalendarContract.Calendars._ID,
                CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
                CalendarContract.Calendars.ACCOUNT_NAME,
                CalendarContract.Calendars.ACCOUNT_TYPE,
            ),
            null,
            null,
            null,
        )?.use { cursor ->
            val id = cursor.getColumnIndexOrThrow(CalendarContract.Calendars._ID)
            val name = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.CALENDAR_DISPLAY_NAME)
            val account = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.ACCOUNT_NAME)
            val type = cursor.getColumnIndexOrThrow(CalendarContract.Calendars.ACCOUNT_TYPE)
            while (cursor.moveToNext()) {
                calendars[cursor.getLong(id).toString()] = CalendarMeta(
                    cursor.getString(name).orEmpty(),
                    cursor.getString(account).orEmpty(),
                    cursor.getString(type).orEmpty(),
                )
            }
        }

        val projection = arrayOf(
            CalendarContract.Instances.EVENT_ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.DESCRIPTION,
            CalendarContract.Instances.EVENT_LOCATION,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,
            CalendarContract.Instances.ALL_DAY,
            CalendarContract.Instances.EVENT_TIMEZONE,
            CalendarContract.Instances.CALENDAR_ID,
        )
        val result = mutableListOf<Event>()
        resolver.query(
            uri,
            projection,
            null,
            null,
            CalendarContract.Instances.BEGIN + " ASC",
        )?.use { cursor ->
            val eventId = cursor.getColumnIndexOrThrow(CalendarContract.Instances.EVENT_ID)
            val title = cursor.getColumnIndexOrThrow(CalendarContract.Instances.TITLE)
            val description = cursor.getColumnIndexOrThrow(CalendarContract.Instances.DESCRIPTION)
            val location = cursor.getColumnIndexOrThrow(CalendarContract.Instances.EVENT_LOCATION)
            val begin = cursor.getColumnIndexOrThrow(CalendarContract.Instances.BEGIN)
            val end = cursor.getColumnIndexOrThrow(CalendarContract.Instances.END)
            val allDay = cursor.getColumnIndexOrThrow(CalendarContract.Instances.ALL_DAY)
            val timeZone = cursor.getColumnIndexOrThrow(CalendarContract.Instances.EVENT_TIMEZONE)
            val calendarId = cursor.getColumnIndexOrThrow(CalendarContract.Instances.CALENDAR_ID)
            while (cursor.moveToNext()) {
                val providerEventId = cursor.getLong(eventId).toString()
                val providerCalendarId = cursor.getLong(calendarId).toString()
                val isAllDay = cursor.getInt(allDay) != 0
                val zone = if (isAllDay) "UTC" else cursor.getString(timeZone)?.takeIf { it.isNotBlank() }
                    ?: ZoneId.systemDefault().id
                val meta = calendars[providerCalendarId] ?: CalendarMeta("", "", "")
                result += Event(
                    id = "android-calendar:$providerCalendarId:$providerEventId",
                    source = "android-calendar:$providerCalendarId",
                    externalId = providerEventId,
                    title = cursor.getString(title).orEmpty(),
                    description = cursor.getString(description).orEmpty(),
                    location = cursor.getString(location).orEmpty(),
                    startAt = cursor.getLong(begin),
                    endAt = cursor.getLong(end),
                    allDay = isAllDay,
                    timeZoneId = zone,
                    calendarName = meta.name,
                    accountName = meta.accountName,
                    accountType = meta.accountType,
                )
            }
        }
        return result
    }
}
