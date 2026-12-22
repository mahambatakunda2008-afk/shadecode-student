package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue
import java.nio.file.Path

class WindowsScheduledReminderSchedulerTest {
    @Test
    fun taskIdentityIsStableForTheSameLearnerAndSession() {
        val first = WindowsScheduledReminderScheduler.taskName("learner-a", "session-1")
        val second = WindowsScheduledReminderScheduler.taskName("learner-a", "session-1")

        assertEquals(first, second)
        assertTrue(first.startsWith("ShadecodeStudent-Reminder-"))
        assertTrue(first.length <= 64)
    }

    @Test
    fun taskIdentityIsIsolatedAcrossLearnersAndSessions() {
        val original = WindowsScheduledReminderScheduler.taskName("learner-a", "session-1")

        assertNotEquals(original, WindowsScheduledReminderScheduler.taskName("learner-b", "session-1"))
        assertNotEquals(original, WindowsScheduledReminderScheduler.taskName("learner-a", "session-2"))
    }

    @Test
    fun taskIdentityDoesNotExposeLearnerOrSessionIdentifiers() {
        val taskName = WindowsScheduledReminderScheduler.taskName("learner-private-id", "session-private-id")

        assertTrue(!taskName.contains("learner-private-id"))
        assertTrue(!taskName.contains("session-private-id"))
    }

    @Test
    fun storeNotificationTagIsStableAndWithinWindowsLengthLimit() {
        val first = WindowsScheduledReminderScheduler.notificationTag("learner-a", "session-1")
        val second = WindowsScheduledReminderScheduler.notificationTag("learner-a", "session-1")

        assertEquals(first, second)
        assertEquals(16, first.length)
        assertTrue(first.all { it.isLetterOrDigit() })
    }

    @Test
    fun storeNotificationTagIsLearnerScopedAndDoesNotExposeIdentifiers() {
        val original = WindowsScheduledReminderScheduler.notificationTag("learner-a", "session-1")

        assertNotEquals(original, WindowsScheduledReminderScheduler.notificationTag("learner-b", "session-1"))
        assertNotEquals(original, WindowsScheduledReminderScheduler.notificationTag("learner-a", "session-2"))
        assertTrue(!original.contains("learner-a"))
        assertTrue(!original.contains("session-1"))
    }

    @Test
    fun packagedBridgeSchedulesWithOpaqueTagWithoutLaunchingPowerShell() {
        val commands = mutableListOf<List<String>>()
        val scheduler = WindowsScheduledReminderScheduler(
            dataDirectory = Path.of("test-data"),
            processRunner = { error("Store package must not launch PowerShell") },
            notificationBridgeExecutable = Path.of("Shadecode.WindowsNotifications.exe"),
            bridgeProcessRunner = { command -> commands += command; "{\"ok\":true}" },
            windowsPlatform = { true },
        )
        val now = System.currentTimeMillis()
        val reminder = DesktopStudyReminder(
            learnerId = "learner-private-id",
            sessionId = "session-private-id",
            title = "Mathematics revision",
            startsAtEpochMillis = now + 20 * 60_000L,
            remindAtEpochMillis = now + 10 * 60_000L,
        )

        assertTrue(scheduler.schedule(reminder))
        assertEquals("schedule", commands.single()[1])
        assertEquals(16, commands.single()[2].length)
        assertTrue(commands.single().none { it.contains("learner-private-id") || it.contains("session-private-id") })
    }

    @Test
    fun packagedBridgeFailureKeepsReminderLocalWithoutPowerShellFallback() {
        var powershellInvoked = false
        val scheduler = WindowsScheduledReminderScheduler(
            dataDirectory = Path.of("test-data"),
            processRunner = { powershellInvoked = true },
            notificationBridgeExecutable = Path.of("Shadecode.WindowsNotifications.exe"),
            bridgeProcessRunner = { "{\\"ok\\":false,\\"error\\":\\"notifications disabled\\"}" },
            windowsPlatform = { true },
        )
        val now = System.currentTimeMillis()
        val reminder = DesktopStudyReminder(
            learnerId = "learner-a",
            sessionId = "session-1",
            title = "Physics revision",
            startsAtEpochMillis = now + 20 * 60_000L,
            remindAtEpochMillis = now + 10 * 60_000L,
        )

        assertTrue(!scheduler.schedule(reminder))
        assertTrue(!powershellInvoked)
    }

    @Test
    fun packagedBridgeCancellationDoesNotLaunchPowerShell() {
        val commands = mutableListOf<List<String>>()
        val scheduler = WindowsScheduledReminderScheduler(
            dataDirectory = Path.of("test-data"),
            processRunner = { error("Store package must not launch PowerShell") },
            notificationBridgeExecutable = Path.of("Shadecode.WindowsNotifications.exe"),
            bridgeProcessRunner = { command -> commands += command; "{\"ok\":true}" },
            windowsPlatform = { true },
        )

        scheduler.cancel("learner-a", "session-1")

        assertEquals("cancel", commands.single()[1])
        assertEquals(16, commands.single()[2].length)
    }

    @Test
    fun packagedBridgeUsesNotificationHistoryToDetectDelivery() {
        val commands = mutableListOf<List<String>>()
        val scheduler = WindowsScheduledReminderScheduler(
            dataDirectory = Path.of("test-data"),
            notificationBridgeExecutable = Path.of("Shadecode.WindowsNotifications.exe"),
            bridgeProcessRunner = { command -> commands += command; "{\"ok\":true,\"delivered\":true}" },
            windowsPlatform = { true },
        )

        assertTrue(scheduler.consumeDeliveredMarker("learner-a", "session-1"))
        assertEquals("was-delivered", commands.single()[1])
    }

    @Test
    fun deliveryMarkerPathMatchesThePowerShellHelperConvention() {
        val scheduler = WindowsScheduledReminderScheduler(Path.of("test-data"))
        val taskName = WindowsScheduledReminderScheduler.taskName("learner-a", "session-1")

        assertEquals(
            Path.of("test-data", "windows-reminders", "$taskName.json.delivered"),
            scheduler.markerPathFor(taskName),
        )
    }

    @Test
    fun embeddedPowerShellKeepsItsRuntimeVariablesLiteral() {
        val script = WindowsScheduledReminderScheduler.powershellScriptForTest()

        assertTrue(script.contains("[switch]${'$'}Register"))
        assertTrue(script.contains("${'$'}ErrorActionPreference = 'Stop'"))
        assertTrue(script.contains("if (${'$'}Register)"))
        assertTrue(script.contains("Register-ScheduledTask -TaskName ${'$'}TaskName"))
        assertTrue(script.contains("Set-Content -LiteralPath (${'$'}PayloadPath + '.delivered')"))
    }
}
