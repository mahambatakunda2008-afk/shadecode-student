package com.shadecode.student.desktop

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class DesktopReminderSchedulerTest {
    @Test
    fun weeklyReminderChoosesNextSelectedLocalDay() {
        val zone = ZoneId.of("Africa/Harare")
        val after = Instant.parse("2026-12-18T08:00:00Z") // Friday, 10:00 local
        val next = DesktopReminderScheduler.nextWeeklyOccurrence(
            after = after,
            localTime = LocalTime.of(8, 30),
            days = setOf(DayOfWeek.MONDAY, DayOfWeek.FRIDAY),
            zone = zone,
        )
        assertNotNull(next)
        assertEquals(DayOfWeek.MONDAY, next.dayOfWeek)
        assertEquals(LocalTime.of(8, 30), next.toLocalTime())
    }

    @Test
    fun weeklyReminderCanStillRunLaterOnTheSameSelectedDay() {
        val zone = ZoneId.of("Africa/Harare")
        val after = Instant.parse("2026-12-18T05:00:00Z") // Friday, 07:00 local
        val next = DesktopReminderScheduler.nextWeeklyOccurrence(
            after = after,
            localTime = LocalTime.of(8, 0),
            days = setOf(DayOfWeek.FRIDAY),
            zone = zone,
        )
        assertNotNull(next)
        assertEquals(DayOfWeek.FRIDAY, next.dayOfWeek)
        assertEquals(LocalTime.of(8, 0), next.toLocalTime())
    }

    @Test
    fun weeklyReminderResolvesDaylightSavingGapInSelectedZone() {
        val zone = ZoneId.of("Europe/London")
        val after = Instant.parse("2026-03-28T12:00:00Z")
        val next = DesktopReminderScheduler.nextWeeklyOccurrence(
            after = after,
            localTime = LocalTime.of(1, 30),
            days = setOf(DayOfWeek.SUNDAY),
            zone = zone,
        )
        assertNotNull(next)
        assertEquals(DayOfWeek.SUNDAY, next.dayOfWeek)
        assertEquals(LocalTime.of(2, 30), next.toLocalTime())
    }

    @Test
    fun emptyDaySetHasNoOccurrence() {
        assertNull(
            DesktopReminderScheduler.nextWeeklyOccurrence(
                after = Instant.parse("2026-12-18T08:00:00Z"),
                localTime = LocalTime.of(8, 0),
                days = emptySet(),
                zone = ZoneId.of("Africa/Harare"),
            ),
        )
    }
}
