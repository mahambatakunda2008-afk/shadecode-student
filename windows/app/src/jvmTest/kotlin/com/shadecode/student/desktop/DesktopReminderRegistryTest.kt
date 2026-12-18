package com.shadecode.student.desktop

import java.time.DayOfWeek
import java.time.LocalTime
import java.time.ZoneId
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class DesktopReminderRegistryTest {
    @Test
    fun reminderMetadataSurvivesReloadAndCanBeRemoved() {
        val id = "registry-test:" + UUID.randomUUID()
        val reminder = DesktopReminderRegistry.Reminder(
            id = id,
            title = "Study mathematics",
            message = "Revise integration by parts",
            localTime = LocalTime.of(17, 45),
            days = setOf(DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY, DayOfWeek.FRIDAY),
            zoneId = ZoneId.of("Africa/Harare").id,
        )

        try {
            DesktopReminderRegistry.save(reminder)
            assertEquals(reminder, DesktopReminderRegistry.all().single { it.id == id })
        } finally {
            DesktopReminderRegistry.remove(id)
        }

        assertNull(DesktopReminderRegistry.all().singleOrNull { it.id == id })
    }
}
