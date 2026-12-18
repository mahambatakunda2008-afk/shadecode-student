package com.shadecode.student

/**
 * Platform-neutral calendar contract shared by Android and Windows clients.
 * Platform adapters must request any cloud-account permissions explicitly.
 */
data class StudyCalendarEvent(
    val id: String,
    val title: String,
    val description: String,
    val startEpochMillis: Long,
    val endEpochMillis: Long,
    val timeZoneId: String,
)

data class CalendarActionResult(
    val successful: Boolean,
    val message: String,
)

interface StudyCalendarAdapter {
    /** Creates or exports an event through the platform's native calendar workflow. */
    fun createEvent(event: StudyCalendarEvent): CalendarActionResult

    /** Opens the platform clock application without requiring a cloud connection. */
    fun openClock(): CalendarActionResult
}
