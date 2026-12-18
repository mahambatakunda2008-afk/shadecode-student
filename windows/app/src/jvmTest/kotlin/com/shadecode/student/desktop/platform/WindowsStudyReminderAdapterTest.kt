package com.shadecode.student.desktop.platform

import com.shadecode.student.StudyReminderRequest
import java.nio.file.Files
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class WindowsStudyReminderAdapterTest {
    @Test
    fun rejectsPastReminderWithoutCreatingFilesOrTasks() {
        val directory = Files.createTempDirectory("shadecode-reminder-past")
        try {
            var invoked = false
            val adapter = WindowsStudyReminderAdapter(
                reminderDirectory = directory,
                processRunner = { invoked = true; 0 },
                nowMillis = { 10_000L },
                windowsHost = { true },
            )
            val result = adapter.schedule(StudyReminderRequest("physics", "Physics", "Start revision", 10_000L))
            assertFalse(result.successful)
            assertFalse(invoked)
            assertTrue(Files.list(directory).use { it.findAny().isEmpty })
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun persistsToastScriptAndRegistersAnInteractiveOneShotTask() {
        val directory = Files.createTempDirectory("shadecode-reminder-schedule")
        try {
            var command: List<String> = emptyList()
            val adapter = WindowsStudyReminderAdapter(
                reminderDirectory = directory,
                processRunner = { args -> command = args; 0 },
                nowMillis = { 1_700_000_000_000L },
                windowsHost = { true },
            )
            val result = adapter.schedule(
                StudyReminderRequest(
                    id = "physics-session-1",
                    title = "Physics <mechanics>",
                    message = "Your study session is starting & ready.",
                    triggerAtEpochMillis = 1_900_000_000_000L,
                ),
            )
            assertTrue(result.successful, result.message)
            assertEquals("schtasks.exe", command.first())
            assertTrue(command.contains("/Create"))
            assertTrue(command.contains("/SC"))
            assertTrue(command.contains("ONCE"))
            assertTrue(command.contains("/IT"))
            assertTrue(command.contains("/Z"))
            val date = command[command.indexOf("/SD") + 1]
            val time = command[command.indexOf("/ST") + 1]
            val scheduledAt = java.time.LocalDate.parse(date, java.time.format.DateTimeFormatter.ofPattern("MM/dd/yyyy", java.util.Locale.US))
                .atTime(java.time.LocalTime.parse(time))
                .atZone(java.time.ZoneId.systemDefault())
                .toInstant()
                .toEpochMilli()
            assertTrue(scheduledAt >= 1_900_000_000_000L, "Task Scheduler must not fire before the requested reminder time")
            assertTrue(scheduledAt - 1_900_000_000_000L < 60_000L, "Minute precision should add less than one minute of delay")

            val script = Files.list(directory).use { stream -> stream.findFirst().orElseThrow() }
            val scriptText = Files.readString(script)
            val encoded = Regex("FromBase64String\\('([^']+)'\\)").find(scriptText)?.groupValues?.get(1)
            assertTrue(encoded != null)
            val xml = String(Base64.getDecoder().decode(requireNotNull(encoded)), Charsets.UTF_8)
            assertTrue(xml.contains("Shadecode Student"))
            assertTrue(xml.contains("Physics &lt;mechanics&gt;"))
            assertTrue(xml.contains("starting &amp; ready"))
            assertTrue(scriptText.contains("CreateToastNotifier('Microsoft.Windows.PowerShell')"))
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun cancellationDeletesTheScheduledTaskAndLocalToastScript() {
        val directory = Files.createTempDirectory("shadecode-reminder-cancel")
        try {
            val commands = mutableListOf<List<String>>()
            val adapter = WindowsStudyReminderAdapter(
                reminderDirectory = directory,
                processRunner = { args -> commands += args; 0 },
                nowMillis = { 1_700_000_000_000L },
                windowsHost = { true },
            )
            val scheduled = adapter.schedule(
                StudyReminderRequest("chemistry", "Chemistry", "Start titration revision", 1_900_000_000_000L),
            )
            assertTrue(scheduled.successful)
            val cancelled = adapter.cancel("chemistry")
            assertTrue(cancelled.successful)
            assertEquals("/Delete", commands.last()[1])
            assertTrue(Files.list(directory).use { it.findAny().isEmpty })
        } finally {
            directory.toFile().deleteRecursively()
        }
    }
}
