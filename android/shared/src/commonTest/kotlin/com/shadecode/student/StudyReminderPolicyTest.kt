package com.shadecode.student

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class StudyReminderPolicyTest {
    @Test
    fun reminderDefaultsToTenMinutesBeforeSession() {
        val sessionStart = 1_800_000_000_000L
        assertEquals(
            sessionStart - 10L * 60L * 1000L,
            StudyReminderPolicy.triggerBefore(sessionStart),
        )
    }

    @Test
    fun customLeadTimeIsRespected() {
        assertEquals(9_400L, StudyReminderPolicy.triggerBefore(10_000L, 600L))
    }

    @Test
    fun onlyFutureTriggersCanBeScheduled() {
        assertTrue(StudyReminderPolicy.isSchedulable(2_001L, 2_000L))
        assertFalse(StudyReminderPolicy.isSchedulable(2_000L, 2_000L))
        assertFalse(StudyReminderPolicy.isSchedulable(1_999L, 2_000L))
    }
}
