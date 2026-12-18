package com.shadecode.student.desktop

import java.awt.Color
import java.awt.SystemTray
import java.awt.TrayIcon
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.Properties
import javax.swing.JOptionPane

/**
 * Schedules reminders with Windows Task Scheduler. Tasks run for the current
 * interactive user and do not wake a powered-off PC or bypass Windows sign-in.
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
        val requested = Instant.ofEpochMilli(triggerAtEpochMillis).atZone(ZoneId.systemDefault())
        val minute = requested.withSecond(0).withNano(0).let {
            if (it.toInstant().toEpochMilli() < triggerAtEpochMillis) it.plusMinutes(1) else it
        }
        return createTask(reminderId, title, message, minute, recurring = false, days = emptySet())
    }

    /** Weekly local-time reminder. Day values use java.time.DayOfWeek. */
    fun scheduleWeekly(
        reminderId: String,
        title: String,
        message: String,
        localTime: LocalTime,
        days: Set<DayOfWeek>,
        zone: ZoneId = ZoneId.systemDefault(),
    ): ScheduledReminder {
        require(reminderId.isNotBlank() && title.isNotBlank())
        require(days.isNotEmpty()) { "Choose at least one day for a recurring reminder." }
        require(zone == ZoneId.systemDefault()) {
            "Windows Task Scheduler uses the computer time zone. Change the Windows time zone before scheduling in another zone."
        }
        val minuteTime = localTime.withSecond(0).withNano(0).let {
            if (it < localTime) it.plusMinutes(1) else it
        }
        val first = nextWeeklyOccurrence(Instant.now(), minuteTime, days, zone)
            ?: error("Could not calculate the next recurring reminder.")
        return createTask(reminderId, title, message, first, recurring = true, days = days)
    }

    internal fun nextWeeklyOccurrence(
        after: Instant,
        localTime: LocalTime,
        days: Set<DayOfWeek>,
        zone: ZoneId,
    ): ZonedDateTime? {
        if (days.isEmpty()) return null
        val now = after.atZone(zone)
        for (offset in 0L..7L) {
            val date = now.toLocalDate().plusDays(offset)
            if (date.dayOfWeek !in days) continue
            val candidate = ZonedDateTime.of(date, localTime, zone)
            if (candidate.toInstant().isAfter(after)) return candidate
        }
        return null
    }

    private fun createTask(
        reminderId: String,
        title: String,
        message: String,
        scheduled: ZonedDateTime,
        recurring: Boolean,
        days: Set<DayOfWeek>,
    ): ScheduledReminder {
        check(isWindows()) { "Windows scheduled reminders are available in the Windows desktop app." }
        val executable = installedExecutable()
            ?: error("Install Shadecode Student before scheduling reminders that must work while the app is closed.")
        val root = reminderDirectory()
        Files.createDirectories(root)
        val safeKey = keyFor(reminderId)
        val payload = root.resolve("$safeKey.properties")
        val properties = Properties().apply {
            setProperty("title", title)
            setProperty("message", message)
            setProperty("recurring", recurring.toString())
        }
        Files.newOutputStream(payload).use { properties.store(it, "Shadecode Student reminder") }

        val taskName = "\\ShadecodeStudent-$safeKey"
        val action = "\"$executable\" --shadecode-reminder-file \"$payload\""
        val date = scheduled.format(DateTimeFormatter.ofPattern("MM/dd/yyyy", Locale.US))
        val time = scheduled.format(DateTimeFormatter.ofPattern("HH:mm", Locale.US))
        val args = mutableListOf(
            "schtasks.exe", "/Create",
            "/SC", if (recurring) "WEEKLY" else "ONCE",
        )
        if (recurring) {
            args += listOf("/MO", "1", "/D", days.sortedBy { it.value }.joinToString(",") { it.toWindowsDay() })
        }
        args += listOf("/SD", date, "/ST", time, "/TN", taskName, "/TR", action, "/F", "/IT")
        val result = runCatching {
            ProcessBuilder(args).redirectErrorStream(true).start().let { process ->
                val output = process.inputStream.bufferedReader().use { it.readText() }
                val exit = process.waitFor()
                if (exit != 0) error("Windows could not schedule this reminder: $output")
            }
        }
        if (result.isFailure) {
            Files.deleteIfExists(payload)
            throw result.exceptionOrNull()!!
        }
        return ScheduledReminder(taskName, scheduled.toInstant().toEpochMilli())
    }

    /** Checks the real Windows Task Scheduler entry, not just Shadecode metadata. */
    fun isScheduled(reminderId: String): Boolean {
        require(reminderId.isNotBlank())
        check(isWindows()) { "Windows scheduled reminders are available in the Windows desktop app." }
        val taskName = "\\\\ShadecodeStudent-${keyFor(reminderId)}"
        val process = ProcessBuilder("schtasks.exe", "/Query", "/TN", taskName)
            .redirectErrorStream(true).start()
        process.inputStream.bufferedReader().use { it.readText() }
        return process.waitFor() == 0
    }

    fun cancelById(reminderId: String) {
        require(reminderId.isNotBlank())
        val safeKey = keyFor(reminderId)
        cancel("\\ShadecodeStudent-$safeKey")
        Files.deleteIfExists(reminderDirectory().resolve("$safeKey.properties"))
    }

    fun cancel(taskName: String) {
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
        // Weekly tasks reuse the same payload on every occurrence.
        if (!properties.getProperty("recurring").toBoolean()) Files.deleteIfExists(file)
    }

    private fun keyFor(id: String): String =
        MessageDigest.getInstance("SHA-256").digest(id.toByteArray(Charsets.UTF_8))
            .take(12).joinToString("") { byte -> "%02x".format(byte) }

    private fun DayOfWeek.toWindowsDay(): String = when (this) {
        DayOfWeek.MONDAY -> "MON"
        DayOfWeek.TUESDAY -> "TUE"
        DayOfWeek.WEDNESDAY -> "WED"
        DayOfWeek.THURSDAY -> "THU"
        DayOfWeek.FRIDAY -> "FRI"
        DayOfWeek.SATURDAY -> "SAT"
        DayOfWeek.SUNDAY -> "SUN"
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
