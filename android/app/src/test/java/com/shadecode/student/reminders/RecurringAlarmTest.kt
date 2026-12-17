package com.shadecode.student.reminders

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

class RecurringAlarmTest {
    @Test
    fun weekdayAlarmUsesNextLocalWeekday() {
        val zone = ZoneId.of("Africa/Harare")
        val now = Instant.parse("2026-12-17T05:00:00Z").toEpochMilli() // Thursday, 07:00 local
        val next = ShadecodeReminderScheduler.nextOccurrence(
            now,
            LocalTime.of(8, 0),
            setOf(1, 2, 3, 4, 5),
            zone,
        )!!
        assertEquals(Instant.parse("2026-12-17T06:00:00Z").toEpochMilli(), next)
    }

    @Test
    fun alarmAtExactTimeMovesToNextSelectedDay() {
        val zone = ZoneId.of("Africa/Harare")
        val now = Instant.parse("2026-12-17T06:00:00Z").toEpochMilli()
        val next = ShadecodeReminderScheduler.nextOccurrence(
            now,
            LocalTime.of(8, 0),
            setOf(4),
            zone,
        )!!
        assertEquals(Instant.parse("2026-12-24T06:00:00Z").toEpochMilli(), next)
    }

    @Test
    fun recurringLocalTimeFollowsDaylightSavingTransition() {
        val zone = ZoneId.of("America/New_York")
        val now = Instant.parse("2026-03-07T15:00:00Z").toEpochMilli()
        val next = ShadecodeReminderScheduler.nextOccurrence(
            now,
            LocalTime.of(9, 0),
            setOf(7),
            zone,
        )!!
        // After the spring transition, 09:00 New York is 13:00 UTC.
        assertEquals(Instant.parse("2026-03-08T13:00:00Z").toEpochMilli(), next)
        assertTrue(next > now)
    }
}
