package com.shadecode.student.desktop

import java.time.Instant
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class IcsStudyCalendarImporterTest {
    @Test
    fun importsUtcAndTimezoneLocalEventsAndDeduplicatesByUid() {
        val ics = """
            BEGIN:VCALENDAR
            VERSION:2.0
            BEGIN:VEVENT
            UID:revision-1@example.test
            DTSTART:20261221T083000Z
            DTEND:20261221T091500Z
            SUMMARY:Math\, Algebra
            DESCRIPTION:Functions\nPractice
            END:VEVENT
            BEGIN:VEVENT
            UID:revision-1@example.test
            DTSTART;TZID=Africa/Harare:20261221T120000
            DURATION:PT30M
            SUMMARY:Duplicate UID
            END:VEVENT
            END:VCALENDAR
        """.trimIndent().replace("\n", "\r\n")
        val result = IcsStudyCalendarImporter.parse(
            ics, "learner-1", "quick-plan", ZoneId.of("Africa/Harare"),
        )
        assertEquals(2, result.sessions.size)
        assertEquals(result.sessions[0].id, result.sessions[1].id)
        assertEquals("Math, Algebra", result.sessions[0].title)
        assertEquals("Functions\nPractice", result.sessions[0].topic)
        assertEquals(Instant.parse("2026-12-21T08:30:00Z").toEpochMilli(), result.sessions[0].startsAtEpochMillis)
        assertEquals(45, result.sessions[0].durationMinutes)
        assertEquals(30, result.sessions[1].durationMinutes)
        assertTrue(result.sessions.all { it.learnerId == "learner-1" && it.planId == "quick-plan" })
    }

    @Test
    fun skipsRecurringAndAllDayEventsRatherThanMisrepresentingThem() {
        val ics = """
            BEGIN:VCALENDAR
            BEGIN:VEVENT
            UID:recurring
            DTSTART:20261221T080000Z
            RRULE:FREQ=WEEKLY
            SUMMARY:Weekly
            END:VEVENT
            BEGIN:VEVENT
            UID:allday
            DTSTART;VALUE=DATE:20261222
            SUMMARY:Holiday
            END:VEVENT
            END:VCALENDAR
        """.trimIndent()
        val result = IcsStudyCalendarImporter.parse(
            ics, "learner-1", "quick-plan", ZoneId.of("UTC"),
        )
        assertEquals(1, result.skippedRecurringEvents)
        assertTrue(result.sessions.isEmpty())
    }

    @Test
    fun rejectsOversizedCalendarFiles() {
        val error = runCatching {
            IcsStudyCalendarImporter.parse(
                "x".repeat(2 * 1024 * 1024 + 1),
                "learner-1", "quick-plan", ZoneId.of("UTC"),
            )
        }.exceptionOrNull()
        assertTrue(error is IllegalArgumentException)
    }
}
