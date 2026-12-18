package com.shadecode.student.desktop.platform

import com.shadecode.student.StudyReminderActionResult
import com.shadecode.student.StudyReminderAdapter
import com.shadecode.student.StudyReminderPolicy
import com.shadecode.student.StudyReminderRequest
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Base64
import java.util.Locale

/**
 * Persists one-shot reminders in Windows Task Scheduler. The task is configured
 * for the interactive user session, so the learner does not need to keep this app
 * open. Windows may delay a task while the PC is asleep or the user is signed out.
 *
 * The scheduled PowerShell script raises a Windows toast through the built-in
 * Windows PowerShell notification identity. The visible toast content is branded
 * as Shadecode Student; the OS notification sender identity is PowerShell.
 */
class WindowsStudyReminderAdapter(
    private val reminderDirectory: Path = defaultReminderDirectory(),
    private val processRunner: (List<String>) -> Int = ::runProcess,
    private val nowMillis: () -> Long = System::currentTimeMillis,
    private val windowsHost: () -> Boolean = { System.getProperty("os.name").startsWith("Windows", ignoreCase = true) },
) : StudyReminderAdapter {

    override fun schedule(request: StudyReminderRequest): StudyReminderActionResult {
        if (request.id.isBlank() || request.title.isBlank()) {
            return StudyReminderActionResult(false, "A study reminder needs an ID and title.")
        }
        if (!StudyReminderPolicy.isSchedulable(request.triggerAtEpochMillis, nowMillis())) {
            return StudyReminderActionResult(false, "Choose a study session in the future.")
        }
        if (!windowsHost()) {
            return StudyReminderActionResult(false, "Windows reminders are available in the Windows desktop app.")
        }

        return runCatching {
            Files.createDirectories(reminderDirectory)
            val key = stableKey(request.id)
            val script = reminderDirectory.resolve("$key.ps1")
            Files.writeString(script, toastScript(request), StandardCharsets.UTF_8)

            // schtasks accepts minute precision. Round up so a reminder is never
            // deliberately scheduled before the requested trigger instant.
            val zone = ZoneId.systemDefault()
            var scheduledAt = Instant.ofEpochMilli(request.triggerAtEpochMillis).atZone(zone)
                .withSecond(0).withNano(0)
            if (scheduledAt.toInstant().toEpochMilli() < request.triggerAtEpochMillis) {
                scheduledAt = scheduledAt.plusMinutes(1)
            }
            val date = scheduledAt.format(DateTimeFormatter.ofPattern("MM/dd/yyyy", Locale.US))
            val time = scheduledAt.format(DateTimeFormatter.ofPattern("HH:mm", Locale.US))
            val taskName = taskName(key)
            val action = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"$script\""
            val exitCode = processRunner(
                listOf(
                    "schtasks.exe", "/Create", "/SC", "ONCE",
                    "/SD", date, "/ST", time,
                    "/TN", taskName, "/TR", action,
                    "/F", "/IT", "/Z",
                ),
            )
            check(exitCode == 0) { "Windows Task Scheduler could not save this reminder (exit code $exitCode)." }
            StudyReminderActionResult(
                true,
                "Reminder saved in Windows Task Scheduler. It can appear while Shadecode Student is closed; Windows may delay it while the PC is asleep or you are signed out.",
            )
        }.getOrElse { failure ->
            StudyReminderActionResult(false, failure.message ?: "Could not save the Windows study reminder.")
        }
    }

    override fun cancel(reminderId: String): StudyReminderActionResult {
        if (reminderId.isBlank()) return StudyReminderActionResult(false, "Choose a reminder to cancel.")
        if (!windowsHost()) return StudyReminderActionResult(false, "Windows reminders are available in the Windows desktop app.")
        val key = stableKey(reminderId)
        val script = reminderDirectory.resolve("$key.ps1")
        return runCatching {
            val exitCode = processRunner(listOf("schtasks.exe", "/Delete", "/TN", taskName(key), "/F"))
            if (exitCode == 0) {
                Files.deleteIfExists(script)
                StudyReminderActionResult(true, "Study reminder cancelled.")
            } else {
                StudyReminderActionResult(false, "Windows Task Scheduler could not find or cancel that reminder.")
            }
        }.getOrElse { failure ->
            StudyReminderActionResult(false, failure.message ?: "Could not cancel the Windows study reminder.")
        }
    }

    private fun toastScript(request: StudyReminderRequest): String {
        val xml = """<toast><visual><binding template="ToastGeneric"><text>Shadecode Student</text><text>${xmlEscape(request.title)}</text><text>${xmlEscape(request.message)}</text></binding></visual></toast>"""
        val encoded = Base64.getEncoder().encodeToString(xml.toByteArray(StandardCharsets.UTF_8))
        return listOf(
            "\$ErrorActionPreference = 'Stop'",
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
            "[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null",
            "\$xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))",
            "\$document = New-Object Windows.Data.Xml.Dom.XmlDocument",
            "\$document.LoadXml(\$xml)",
            "\$toast = [Windows.UI.Notifications.ToastNotification]::new(\$document)",
            "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show(\$toast)",
        ).joinToString("\n")
    }
    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}ErrorActionPreference = 'Stop'
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}ErrorActionPreference = 'Stop'
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}ErrorActionPreference = 'Stop'
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}ErrorActionPreference = 'Stop'
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}ErrorActionPreference = 'Stop'
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}ErrorActionPreference = 'Stop'
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}ErrorActionPreference = 'Stop'
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
}ErrorActionPreference = 'Stop'
            [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
            [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
            $xml = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('$encoded'))
            $document = New-Object Windows.Data.Xml.Dom.XmlDocument
            $document.LoadXml($xml)
            $toast = [Windows.UI.Notifications.ToastNotification]::new($document)
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Microsoft.Windows.PowerShell').Show($toast)
        """.trimIndent()
    }

    private fun taskName(key: String) = "ShadecodeStudent-Reminder-$key"

    private fun stableKey(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun xmlEscape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    companion object {
        fun defaultReminderDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) {
                Path.of(localAppData, "Shadecode", "Student", "reminders")
            } else {
                Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student", "reminders")
            }
        }

        private fun runProcess(command: List<String>): Int {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            if (exitCode != 0 && output.isNotBlank()) {
                throw IllegalStateException(output.trim())
            }
            return exitCode
        }
    }
}
