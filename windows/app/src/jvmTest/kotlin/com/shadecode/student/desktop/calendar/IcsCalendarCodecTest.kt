package com.shadecode.student.desktop.calendar

import java.time.Instant
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class IcsCalendarCodecTest {
    @Test
    fun importsTimedEventsWithTimezoneAndUnescapesText() {
        val input = """BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:lesson-42@example.test
DTSTART;TZID=Africa/Harare:20261218T160000
DTEND;TZID=Africa/Harare:20261218T170000
SUMMARY:Physics\, revision
DESCRIPTION:Vectors\nand motion
LOCATION:Study desk
END:VEVENT
END:VCALENDAR
"""
        val event = IcsCalendarCodec.parse(input).single()
        val zone = ZoneId.of("Africa/Harare")
        assertEquals("Physics, revision", event.title)
        assertEquals("Vectors\nand motion", event.description)
        assertEquals("Study desk", event.location)
        assertEquals("lesson-42@example.test", event.externalId)
        assertEquals(Instant.parse("2026-12-18T14:00:00Z").toEpochMilli(), event.startAt)
        assertEquals(zone.id, event.timeZoneId)
        assertTrue(!event.allDay)
    }

    @Test
    fun allDayEventsKeepExclusiveEndDateAcrossRoundTrip() {
        val input = """BEGIN:VCALENDAR
BEGIN:VEVENT
UID:holiday-1
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261226
SUMMARY:Holiday
END:VEVENT
END:VCALENDAR
"""
        val imported = IcsCalendarCodec.parse(input, ZoneId.of("Africa/Harare")).single()
        assertTrue(imported.allDay)
        val exported = IcsCalendarCodec.export(listOf(imported))
        assertTrue(exported.contains("DTSTART;VALUE=DATE:20261225"))
        assertTrue(exported.contains("DTEND;VALUE=DATE:20261226"))
        val restored = IcsCalendarCodec.parse(exported, ZoneId.of("Africa/Harare")).single()
        assertEquals(imported.startAt, restored.startAt)
        assertEquals(imported.endAt, restored.endAt)
    }

    @Test
    fun foldedSummaryLinesAreUnfoldedAccordingToIcalendarRules() {
        val input = """BEGIN:VCALENDAR
BEGIN:VEVENT
UID:folded-1
DTSTART:20261218T140000Z
DTEND:20261218T150000Z
SUMMARY:An advanced 
 calculus session
END:VEVENT
END:VCALENDAR
"""
        val event = IcsCalendarCodec.parse(input).single()
        assertEquals("An advanced calculus session", event.title)
    }

    @Test
    fun utcEventsWithoutEndDefaultToOneHour() {
        val input = """BEGIN:VCALENDAR
BEGIN:VEVENT
UID:utc-1
DTSTART:20261218T140000Z
SUMMARY:UTC event
END:VEVENT
END:VCALENDAR
"""
        val event = IcsCalendarCodec.parse(input).single()
        assertEquals(Instant.parse("2026-12-18T14:00:00Z").toEpochMilli(), event.startAt)
        assertEquals(Instant.parse("2026-12-18T15:00:00Z").toEpochMilli(), event.endAt)
        assertEquals("Z", event.timeZoneId)
    }

}
