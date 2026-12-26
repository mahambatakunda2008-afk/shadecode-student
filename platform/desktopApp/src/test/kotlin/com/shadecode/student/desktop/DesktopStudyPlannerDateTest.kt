package com.shadecode.student.desktop

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopStudyPlannerDateTest {
    @Test
    fun includesBothMondayAndSundayInTheSelectedWeek() {
        val zone = ZoneId.of("Africa/Harare")
        val monday = LocalDate.parse("2026-12-21")
        val mondayStart = Instant.parse("2026-12-20T22:00:00Z").toEpochMilli()
        val sundayEnd = Instant.parse("2026-12-27T21:59:00Z").toEpochMilli()

        assertTrue(isWithinPlannerWeek(mondayStart, monday, zone))
        assertTrue(isWithinPlannerWeek(sundayEnd, monday, zone))
    }

    @Test
    fun excludesSessionsImmediatelyOutsideTheSelectedWeek() {
        val zone = ZoneId.of("Africa/Harare")
        val monday = LocalDate.parse("2026-12-21")
        val previousSunday = Instant.parse("2026-12-20T21:59:00Z").toEpochMilli()
        val nextMonday = Instant.parse("2026-12-28T00:00:00Z").toEpochMilli()

        assertFalse(isWithinPlannerWeek(previousSunday, monday, zone))
        assertFalse(isWithinPlannerWeek(nextMonday, monday, zone))
    }

    @Test
    fun weekMembershipUsesTheCalendarTimeZoneRatherThanUtcDate() {
        val zone = ZoneId.of("Africa/Harare")
        val monday = LocalDate.parse("2026-12-21")
        // This instant is still Sunday in UTC, but Monday in Harare.
        val shortlyAfterLocalMidnight = Instant.parse("2026-12-20T22:30:00Z").toEpochMilli()

        assertTrue(isWithinPlannerWeek(shortlyAfterLocalMidnight, monday, zone))
    }
}
