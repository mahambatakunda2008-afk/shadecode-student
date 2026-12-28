package com.shadecode.student.desktop

import com.shadecode.student.core.StudySession
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Builds an RFC 5545 iCalendar document without network access or external calendar permissions.
 * Each session is exported as a one-off event; no recurrence is inferred.
 */
internal object IcsStudyCalendarExporter {
    private val utcFormat = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
        .withZone(ZoneOffset.UTC)

    fun createCalendar(
        cloudSessions: List<StudySession>,
        quickSessions: List<StudySession>,
        generatedAt: Instant = Instant.now(),
    ): String {
        val events = buildList {
            cloudSessions.forEach { add(it to "Shadecode cloud study plan") }
            quickSessions.forEach { add(it to "Local-only quick session") }
        }
        val lines = buildList {
            add("BEGIN:VCALENDAR")
            add("VERSION:2.0")
            add("PRODID:-//Shadecode//Student Study Planner//EN")
            add("CALSCALE:GREGORIAN")
            add("METHOD:PUBLISH")
            events.forEach { (session, source) ->
                val start = Instant.ofEpochMilli(session.startsAtEpochMillis)
                val end = start.plusSeconds(session.durationMinutes.coerceAtLeast(1).toLong() * 60L)
                add("BEGIN:VEVENT")
                add("UID:${escapeText(session.id)}@study.shadecode")
                add("DTSTAMP:${utcFormat.format(generatedAt)}")
                add("DTSTART:${utcFormat.format(start)}")
                add("DTEND:${utcFormat.format(end)}")
                add("SUMMARY:${escapeText(session.subject.ifBlank { session.title })}")
                val description = listOfNotNull(
                    session.title.takeIf { it.isNotBlank() },
                    session.topic?.takeIf { it.isNotBlank() },
                    source,
                    "Planned duration: ${session.durationMinutes} minutes",
                ).joinToString("\n")
                add("DESCRIPTION:${escapeText(description)}")
                add("END:VEVENT")
            }
            add("END:VCALENDAR")
        }
        return lines.joinToString("\r\n", postfix = "\r\n") { foldLine(it) }
    }

    internal fun escapeText(value: String): String = value
        .replace("\\", "\\\\")
        .replace("\r\n", "\n")
        .replace("\r", "\n")
        .replace("\n", "\\n")
        .replace(",", "\\,")
        .replace(";", "\\;")

    /** RFC 5545 limits content lines to 75 octets; continuation lines start with one space. */
    internal fun foldLine(line: String): String {
        val output = StringBuilder()
        var octets = 0
        var index = 0
        while (index < line.length) {
            val codePoint = line.codePointAt(index)
            val character = String(Character.toChars(codePoint))
            val size = character.toByteArray(Charsets.UTF_8).size
            if (octets + size > 75) {
                output.append("\r\n ")
                octets = 1
            }
            output.append(character)
            octets += size
            index += Character.charCount(codePoint)
        }
        return output.toString()
    }
}
