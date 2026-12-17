package com.shadecode.student.desktop

import java.awt.Color
import java.awt.Graphics2D
import java.awt.SystemTray
import java.awt.TrayIcon
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.Properties
import javax.swing.JOptionPane

/**
 * Schedules a one-shot reminder with the Windows Task Scheduler. The task
 * launches the installed Shadecode executable with a data-file argument.
 * This keeps the reminder independent of the main app process.
 *
 * Tasks are created for the current interactive Windows user. They do not
 * attempt to wake a powered-off PC or bypass Windows sign-in.
 */
object DesktopReminderScheduler {
    data class ScheduledReminder(val taskName: String, val scheduledAtMillis: Long)

    fun schedule(
        reminderId: String,
        title: String,
        message: String,
        triggerAtEpochMillis: Long,
    ): ScheduledReminder {
        require(reminderId.isNotBlank() && title.isNotBlank())
        require(triggerAtEpochMillis > System.currentTimeMillis()) { "Reminder time must be in the future." }
        check(isWindows()) { "Windows scheduled reminders are available in the Windows desktop app." }

        val executable = installedExecutable()
            ?: error("Install Shadecode Student before scheduling reminders that must work while the app is closed.")

        val requested = Instant.ofEpochMilli(triggerAtEpochMillis).atZone(ZoneId.systemDefault())
        val minute = requested.withSecond(0).withNano(0).let {
            if (it.toInstant().toEpochMilli() < triggerAtEpochMillis) it.plusMinutes(1) else it
        }
        val root = reminderDirectory()
        Files.createDirectories(root)
        val safeKey = MessageDigest.getInstance("SHA-256").digest(reminderId.toByteArray(Charsets.UTF_8))\n            .take(12).joinToString("") { byte -> "%02x".format(byte) }
        val payload = root.resolve("$safeKey.properties")
        val properties = Properties().apply {
            setProperty("title", title)
            setProperty("message", message)
        }
        Files.newOutputStream(payload).use { properties.store(it, "Shadecode Student reminder") }

        val taskName = "\\ShadecodeStudent-$safeKey"
        val action = "\"$executable\" --shadecode-reminder-file \"$payload\""
        val date = minute.format(DateTimeFormatter.ofPattern("MM/dd/yyyy", Locale.US))
        val time = minute.format(DateTimeFormatter.ofPattern("HH:mm", Locale.US))
        val result = runCatching {
            ProcessBuilder(
                "schtasks.exe", "/Create", "/SC", "ONCE",
                "/SD", date, "/ST", time,
                "/TN", taskName, "/TR", action, "/F", "/IT",
            ).redirectErrorStream(true).start().let { process ->
                val output = process.inputStream.bufferedReader().use { it.readText() }
                val exit = process.waitFor()
                if (exit != 0) error("Windows could not schedule this reminder: $output")
            }
        }
        if (result.isFailure) {
            Files.deleteIfExists(payload)
            throw result.exceptionOrNull()!!
        }
        return ScheduledReminder(taskName, minute.toInstant().toEpochMilli())
    }

    fun cancelById(reminderId: String) {\n        require(reminderId.isNotBlank())\n        val safeKey = MessageDigest.getInstance("SHA-256").digest(reminderId.toByteArray(Charsets.UTF_8))\n            .take(12).joinToString("") { byte -> "%02x".format(byte) }\n        cancel("\\\\ShadecodeStudent-$safeKey")\n        Files.deleteIfExists(reminderDirectory().resolve("$safeKey.properties"))\n    }\n\n    fun cancel(taskName: String) {
        require(taskName.startsWith("\\ShadecodeStudent-")) { "Not a Shadecode reminder task." }
        val process = ProcessBuilder("schtasks.exe", "/Delete", "/TN", taskName, "/F")
            .redirectErrorStream(true).start()
        val output = process.inputStream.bufferedReader().use { it.readText() }
        val exit = process.waitFor()
        if (exit != 0 && !output.contains("cannot find", ignoreCase = true)) {
            error("Windows could not cancel this reminder: $output")
        }
    }

    /** Entry point used by a scheduled Windows task, even if the main app is closed. */
    fun showFromFile(file: Path) {
        val properties = Properties()
        Files.newInputStream(file).use(properties::load)
        val title = properties.getProperty("title")?.takeIf { it.isNotBlank() } ?: "Shadecode Student"
        val message = properties.getProperty("message")?.takeIf { it.isNotBlank() }
            ?: "It is time for your planned activity."

        if (SystemTray.isSupported()) {
            val image = BufferedImage(16, 16, BufferedImage.TYPE_INT_ARGB)
            val graphics = image.createGraphics()
            try {
                graphics.color = Color(0x62, 0xD9, 0xF5)
                graphics.fillRoundRect(1, 1, 14, 14, 5, 5)
                graphics.color = Color(0x0A, 0x10, 0x20)
                graphics.drawString("S", 4, 12)
            } finally {
                graphics.dispose()
            }
            val tray = SystemTray.getSystemTray()
            val icon = TrayIcon(image, "Shadecode Student").apply { isImageAutoSize = true }
            tray.add(icon)
            try {
                icon.displayMessage(title, message, TrayIcon.MessageType.INFO)
                Thread.sleep(7_000L)
            } finally {
                tray.remove(icon)
            }
        } else {
            JOptionPane.showMessageDialog(null, message, title, JOptionPane.INFORMATION_MESSAGE)
        }
        Files.deleteIfExists(file)
    }

    private fun installedExecutable(): String? =
        System.getProperty("jpackage.app-path")?.takeIf { it.isNotBlank() && Files.isRegularFile(Path.of(it)) }

    private fun reminderDirectory(): Path {
        val local = System.getenv("LOCALAPPDATA")?.takeIf { it.isNotBlank() }
        val base = if (local != null) Path.of(local) else Path.of(System.getProperty("user.home"), "AppData", "Local")
        return base.resolve("Shadecode").resolve("Student").resolve("reminders")
    }

    private fun isWindows(): Boolean =
        System.getProperty("os.name").orEmpty().startsWith("Windows", ignoreCase = true)
}
