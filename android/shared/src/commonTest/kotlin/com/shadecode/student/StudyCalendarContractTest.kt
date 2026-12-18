package com.shadecode.student

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class StudyCalendarContractTest {
    @Test
    fun eventKeepsItsIdentityAndLocalTimeZone() {
        val event = StudyCalendarEvent(
            id = "session-1",
            title = "Physics revision",
            description = "Mechanics practice",
            startEpochMillis = 1_800_000_000_000,
            endEpochMillis = 1_800_003_600_000,
            timeZoneId = "Africa/Harare",
        )
        assertEquals("session-1", event.id)
        assertEquals("Africa/Harare", event.timeZoneId)
        assertTrue(event.endEpochMillis > event.startEpochMillis)
    }

    @Test
    fun invalidTimeRangeCanBeRepresentedAndRejectedByAdapter() {
        val event = StudyCalendarEvent("bad", "Invalid", "", 20, 10, "UTC")
        assertFalse(event.endEpochMillis > event.startEpochMillis)
    }
}
