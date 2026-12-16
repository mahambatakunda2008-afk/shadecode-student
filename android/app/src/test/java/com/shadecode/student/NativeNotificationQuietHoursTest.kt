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
        assertEquals("tasks", nativeNotificationDestinationForHref("/tasks?filter=due"))
        assertEquals("focus", nativeNotificationDestinationForHref("/focus"))
        assertEquals("exam-sim", nativeNotificationDestinationForHref("/exam-sim"))
        assertEquals("exam", nativeNotificationDestinationForHref("/past-papers/physics"))
        assertEquals("exam", nativeNotificationDestinationForHref("/exam"))
        assertEquals("learn", nativeNotificationDestinationForHref("/learn/physics"))
        assertEquals("plan", nativeNotificationDestinationForHref("/timetable"))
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
