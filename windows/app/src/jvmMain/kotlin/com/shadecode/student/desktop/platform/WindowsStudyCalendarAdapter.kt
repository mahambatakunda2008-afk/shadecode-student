package com.shadecode.student.desktop.platform

import com.shadecode.student.CalendarActionResult
import com.shadecode.student.StudyCalendarAdapter
import com.shadecode.student.StudyCalendarEvent
import java.awt.Desktop
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Opens a learner-approved .ics import in the Windows default calendar application. */
class WindowsStudyCalendarAdapter(
    private val calendarDirectory: Path = defaultCalendarDirectory(),
    private val desktop: Desktop? = if (Desktop.isDesktopSupported()) Desktop.getDesktop() else null,
    private val processLauncher: (String) -> Process = { command ->
        ProcessBuilder("cmd.exe", "/c", "start", "", command).start()
    },
) : StudyCalendarAdapter {

    override fun createEvent(event: StudyCalendarEvent): CalendarActionResult {
        if (event.id.isBlank() || event.title.isBlank()) {
            return CalendarActionResult(false, "A calendar event needs an ID and title.")
        }
        if (event.endEpochMillis <= event.startEpochMillis) {
            return CalendarActionResult(false, "The event end must be after its start.")
        }
        val zone = runCatching { ZoneId.of(event.timeZoneId) }.getOrElse {
            return CalendarActionResult(false, "The selected time zone is not recognised.")
        }
        return runCatching {
            Files.createDirectories(calendarDirectory)
            val file = calendarDirectory.resolve("${safeFileName(event.id)}.ics")
            val content = buildString {
                appendLine("BEGIN:VCALENDAR")
                appendLine("VERSION:2.0")
                appendLine("PRODID:-//Shadecode//Student//EN")
                appendLine("CALSCALE:GREGORIAN")
                appendLine("METHOD:PUBLISH")
                appendLine("BEGIN:VEVENT")
                appendLine("UID:${escape(event.id)}@shadecode.student")
                appendLine("DTSTAMP:${utc(Instant.now())}")
                appendLine("DTSTART;TZID=${event.timeZoneId}:${local(event.startEpochMillis, zone)}")
                appendLine("DTEND;TZID=${event.timeZoneId}:${local(event.endEpochMillis, zone)}")
                appendLine("SUMMARY:${escape(event.title)}")
                if (event.description.isNotBlank()) appendLine("DESCRIPTION:${escape(event.description)}")
                appendLine("END:VEVENT")
                appendLine("END:VCALENDAR")
            }
            Files.writeString(file, content, StandardCharsets.UTF_8)
            val handler = desktop ?: error("No desktop calendar file handler is available.")
            handler.open(file.toFile())
            CalendarActionResult(true, "Calendar file opened. Review and save it in your calendar app.")
        }.getOrElse { failure ->
            CalendarActionResult(false, failure.message ?: "Could not open the calendar event.")
        }
    }

    override fun openClock(): CalendarActionResult = runCatching {
        processLauncher("ms-clock:")
        CalendarActionResult(true, "Opening the Windows Clock app.")
    }.getOrElse { failure ->
        CalendarActionResult(false, failure.message ?: "Windows Clock could not be opened.")
    }

    companion object {
        private val utcFormatter = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'", Locale.ROOT).withZone(ZoneId.of("UTC"))
        private val localFormatter = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss", Locale.ROOT)

        fun defaultCalendarDirectory(): Path =
            Path.of(System.getProperty("user.home"), "Documents", "Shadecode Student", "Calendar")

        private fun utc(value: Instant): String = utcFormatter.format(value)
        private fun local(epochMillis: Long, zone: ZoneId): String =
            localFormatter.format(Instant.ofEpochMilli(epochMillis).atZone(zone))

        private fun escape(value: String): String = value
            .replace("\\", "\\\\")
            .replace(";", "\\;")
            .replace(",", "\\,")
            .replace("\r\n", "\\n")
            .replace("\n", "\\n")
            .replace("\r", "\\n")

        private fun safeFileName(value: String): String =
            value.replace(Regex("[^A-Za-z0-9._-]"), "_").take(80).ifBlank { "study-session" }
    }
}
