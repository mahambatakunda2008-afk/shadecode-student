package com.shadecode.student.desktop.platform

import com.shadecode.student.StudyCalendarEvent
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class WindowsStudyCalendarAdapterTest {
    @Test
    fun rejectsAnInvalidTimeRange() {
        val directory = Files.createTempDirectory("shadecode-calendar-invalid")
        try {
            val adapter = WindowsStudyCalendarAdapter(calendarDirectory = directory, desktop = null)
            val result = adapter.createEvent(
                StudyCalendarEvent("invalid", "Study", "", 2000L, 1000L, "Africa/Harare"),
            )
            assertFalse(result.successful)
            assertTrue(result.message.contains("after"))
            assertTrue(Files.list(directory).use { it.findAny().isEmpty })
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun writesAnIcsEventBeforeRequestingNativeCalendarImport() {
        val directory = Files.createTempDirectory("shadecode-calendar-export")
        try {
            val adapter = WindowsStudyCalendarAdapter(calendarDirectory = directory, desktop = null)
            val result = adapter.createEvent(
                StudyCalendarEvent(
                    id = "physics-revision",
                    title = "Physics revision",
                    description = "Mechanics, forces",
                    startEpochMillis = 1800000000000L,
                    endEpochMillis = 1800003600000L,
                    timeZoneId = "Africa/Harare",
                ),
            )
            assertFalse(result.successful)
            val file = directory.resolve("physics-revision.ics")
            assertTrue(Files.isRegularFile(file))
            val content = Files.readString(file)
            assertTrue(content.contains("BEGIN:VCALENDAR"))
            assertTrue(content.contains("SUMMARY:Physics revision"))
            assertTrue(content.contains("DESCRIPTION:Mechanics\\, forces"))
            assertTrue(content.contains("DTSTART:"))
            assertTrue(content.contains("DTEND:"))
        } finally {
            directory.toFile().deleteRecursively()
        }
    }
}
