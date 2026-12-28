package com.shadecode.student.desktop

import com.shadecode.student.core.StudySession
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class IcsStudyCalendarExporterTest {
    private fun session(id: String, start: Long, subject: String = "Mathematics") = StudySession(
        id = id,
        learnerId = "learner-1",
        planId = "plan-1",
        title = "Revision",
        subject = subject,
        topic = "Functions",
        startsAtEpochMillis = start,
        durationMinutes = 45,
    )

    @Test
    fun exportsUtcTimesAndKeepsCloudAndLocalSourcesDistinct() {
        val start = Instant.parse("2026-12-21T08:30:00Z").toEpochMilli()
        val calendar = IcsStudyCalendarExporter.createCalendar(
            cloudSessions = listOf(session("cloud-1", start)),
            quickSessions = listOf(session("quick-1", start + 3_600_000L, "Physics")),
            generatedAt = Instant.parse("2026-12-20T12:00:00Z"),
        )

        assertTrue(calendar.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"))
        assertTrue(calendar.contains("UID:cloud-1@study.shadecode"))
        assertTrue(calendar.contains("DTSTART:20261221T083000Z"))
        assertTrue(calendar.contains("DTEND:20261221T091500Z"))
        assertTrue(calendar.contains("Shadecode cloud study plan"))
        assertTrue(calendar.contains("Local-only quick session"))
        assertEquals(2, Regex("BEGIN:VEVENT").findAll(calendar).count())
        assertTrue(calendar.endsWith("END:VCALENDAR\r\n"))
    }

    @Test
    fun escapesIcalendarTextCharactersAndNewlines() {
        assertEquals(
            "A\\, B\\; C\\\\D\\nE",
            IcsStudyCalendarExporter.escapeText("A, B; C\\D\r\nE"),
        )
    }

    @Test
    fun foldsLongUtf8LinesAtNoMoreThan75Octets() {
        val folded = IcsStudyCalendarExporter.foldLine("SUMMARY:" + "Mathematics 📘 ".repeat(12))
        val physicalLines = folded.split("\r\n")
        assertTrue(physicalLines.size > 1)
        physicalLines.forEachIndexed { index, line ->
            assertTrue(line.toByteArray(Charsets.UTF_8).size <= 75)
            if (index > 0) assertTrue(line.startsWith(" "))
        }
    }
}
