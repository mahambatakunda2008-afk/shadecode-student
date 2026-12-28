package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class NetworkAvailabilityTransitionTrackerTest {
    @Test
    fun firstOnlineObservationOffersOneRetry() {
        val tracker = NetworkAvailabilityTransitionTracker()
        assertTrue(tracker.shouldRetry(true))
        assertFalse(tracker.shouldRetry(true))
    }

    @Test
    fun offlineObservationsNeverRetry() {
        val tracker = NetworkAvailabilityTransitionTracker()
        assertFalse(tracker.shouldRetry(false))
        assertFalse(tracker.shouldRetry(false))
    }

    @Test
    fun offlineToOnlineTransitionOffersRetryOnce() {
        val tracker = NetworkAvailabilityTransitionTracker()
        assertTrue(tracker.shouldRetry(true))
        assertFalse(tracker.shouldRetry(true))
        assertFalse(tracker.shouldRetry(false))
        assertTrue(tracker.shouldRetry(true))
        assertFalse(tracker.shouldRetry(true))
    }
}
