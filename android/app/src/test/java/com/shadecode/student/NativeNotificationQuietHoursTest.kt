package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalTime

class NativeNotificationQuietHoursTest {
    private val start = LocalTime.of(21, 0)
    private val end = LocalTime.of(8, 0)

    @Test fun overnightWindowCoversLateNightAndEarlyMorning() {
        assertTrue(isWithinNativeQuietHours(LocalTime.of(22, 30), start, end))
        assertTrue(isWithinNativeQuietHours(LocalTime.of(7, 59), start, end))
    }

    @Test fun overnightWindowExcludesDaytime() {
        assertFalse(isWithinNativeQuietHours(LocalTime.of(8, 0), start, end))
        assertFalse(isWithinNativeQuietHours(LocalTime.of(14, 0), start, end))
        assertFalse(isWithinNativeQuietHours(LocalTime.of(20, 59), start, end))
    }

    @Test fun boundariesAreInclusiveAtStartAndExclusiveAtEnd() {
        assertTrue(isWithinNativeQuietHours(start, start, end))
        assertFalse(isWithinNativeQuietHours(end, start, end))
    }

    @Test fun daytimeWindowAndEqualEndpointsAreHandled() {
        assertTrue(isWithinNativeQuietHours(LocalTime.of(12, 0), LocalTime.of(9, 0), LocalTime.of(17, 0)))
        assertFalse(isWithinNativeQuietHours(LocalTime.of(18, 0), LocalTime.of(9, 0), LocalTime.of(17, 0)))
        assertFalse(isWithinNativeQuietHours(LocalTime.NOON, LocalTime.NOON, LocalTime.NOON))
    }

    @Test fun scheduledRemindersRespectOvernightQuietHoursInTheSelectedTimezone() {
        val utc = java.time.ZoneId.of("UTC")
        val lateNight = java.time.Instant.parse("2026-12-16T22:30:00Z")
        val earlyMorning = java.time.Instant.parse("2026-12-16T07:59:00Z")
        val daytime = java.time.Instant.parse("2026-12-16T14:00:00Z")
        assertTrue(isNativeReminderInQuietHours(lateNight, "UTC", "21:00", "08:00"))
        assertTrue(isNativeReminderInQuietHours(earlyMorning, "UTC", "21:00", "08:00"))
        assertFalse(isNativeReminderInQuietHours(daytime, "UTC", "21:00", "08:00"))
        // 22:30 UTC is 00:30 in Harare, so it is still inside quiet hours.
        assertTrue(isNativeReminderInQuietHours(lateNight, "Africa/Harare", "21:00", "08:00"))
        assertFalse(isNativeReminderInQuietHours(daytime, "Africa/Harare", "21:00", "08:00"))
    }

    @Test fun scheduledReminderDefersUntilQuietHoursEndInSelectedTimezone() {
        val lateHarare = java.time.Instant.parse("2026-12-16T21:30:00Z")
        val expectedHarare = java.time.Instant.parse("2026-12-17T06:00:00Z")
        assertEquals(
            expectedHarare,
            nativeReminderNextAllowedInstant(lateHarare, "Africa/Harare", "21:00", "08:00"),
        )
        val earlyMorning = java.time.Instant.parse("2026-12-16T04:00:00Z")
        val expectedMorning = java.time.Instant.parse("2026-12-16T06:00:00Z")
        assertEquals(
            expectedMorning,
            nativeReminderNextAllowedInstant(earlyMorning, "Africa/Harare", "21:00", "08:00"),
        )
        assertEquals(
            earlyMorning,
            nativeReminderNextAllowedInstant(earlyMorning, "Africa/Harare", "08:00", "08:00"),
        )
    }

    @Test fun remindersRequireTheSameNonBlankActiveAccount() {
        assertTrue(isReminderForActiveAccount("learner-a", "learner-a"))
        assertFalse(isReminderForActiveAccount("learner-a", "learner-b"))
        assertFalse(isReminderForActiveAccount(null, "learner-a"))
        assertFalse(isReminderForActiveAccount("", "learner-a"))
        assertFalse(isReminderForActiveAccount("learner-a", null))
        assertFalse(isReminderForActiveAccount("learner-a", ""))
    }

    @Test fun notificationRefreshCannotOverwriteAChangedOrRotatedSession() {
        assertTrue(isNativeNotificationRefreshStillOwned("learner-a", "refresh-a", "learner-a", "refresh-a"))
        assertFalse(isNativeNotificationRefreshStillOwned("learner-b", "refresh-b", "learner-a", "refresh-a"))
        assertFalse(isNativeNotificationRefreshStillOwned("learner-a", "refresh-b", "learner-a", "refresh-a"))
        assertFalse(isNativeNotificationRefreshStillOwned(null, "refresh-a", "learner-a", "refresh-a"))
        assertFalse(isNativeNotificationRefreshStillOwned("learner-a", null, "learner-a", "refresh-a"))
    }

    @Test fun notificationTapRoutesToTheIntendedNativeDestination() {
        assertEquals("tasks", nativeNotificationDestinationForHref("/tasks?filter=due").substringBefore("/"))
        assertEquals("focus", nativeNotificationDestinationForHref("/focus"))
        assertEquals("exam-sim", nativeNotificationDestinationForHref("/exam-sim"))
        assertEquals("past-papers/physics", nativeNotificationDestinationForHref("/past-papers/physics"))
        assertEquals("exam", nativeNotificationDestinationForHref("/exam"))
        assertEquals("learn/physics", nativeNotificationDestinationForHref("/learn/physics"))
        assertEquals("timetable", nativeNotificationDestinationForHref("/timetable"))
        assertEquals("home", nativeNotificationDestinationForHref("https://example.com/exam-sim"))
        assertEquals("home", nativeNotificationDestinationForHref("/../../exam-sim"))
    }

    @Test fun backgroundSyncRequiresTheSameActiveAccount() {
        assertTrue(isNativeSyncForActiveAccount("learner-a", "learner-a"))
        assertFalse(isNativeSyncForActiveAccount("learner-b", "learner-a"))
        assertFalse(isNativeSyncForActiveAccount(null, "learner-a"))
        assertFalse(isNativeSyncForActiveAccount("", "learner-a"))
        assertFalse(isNativeSyncForActiveAccount("learner-a", ""))
    }
}
