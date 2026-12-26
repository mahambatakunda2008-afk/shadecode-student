package com.shadecode.student.desktop

import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest

/**
 * Prefers the Store-packaged Windows App SDK scheduled-notification bridge.
 * Unpackaged builds without the bridge use the experimental Task Scheduler
 * notification-area helper. If the packaged bridge fails, the reminder stays
 * local and is checked while the app is running; it does not fall back.
 *
 * Native scheduled notifications can be dropped when Windows is unavailable
 * beyond its documented delivery window. Local reminders remain authoritative.
 */
internal class WindowsScheduledReminderScheduler(
    private val dataDirectory: Path,
    private val powershellExecutable: String = "powershell.exe",
    private val processRunner: (List<String>) -> Unit = ::runProcess,
    private val notificationBridgeExecutable: Path? = resolveNotificationBridgeExecutable(),
    private val bridgeProcessRunner: (List<String>) -> String = ::runBridgeProcess,
    private val windowsPlatform: () -> Boolean = { System.getProperty("os.name").startsWith("Windows", ignoreCase = true) },
) {
    fun schedule(reminder: DesktopStudyReminder): Boolean {
        if (!isWindows() || reminder.remindAtEpochMillis <= System.currentTimeMillis()) return false
        notificationBridgeExecutable?.let { bridge ->
            return runCatching {
                val output = bridgeProcessRunner(listOf(
                    bridge.toString(),
                    "schedule",
                    notificationTag(reminder.learnerId, reminder.sessionId),
                    reminder.title.take(180),
                    java.time.Instant.ofEpochMilli(reminder.remindAtEpochMillis).toString(),
                ))
                check(org.json.JSONObject(output).optBoolean("ok")) { "Windows notification bridge rejected the schedule." }
                true
            }.getOrDefault(false)
        }
        installHelperScript()
        val taskName = taskName(reminder.learnerId, reminder.sessionId)
        val payload = payloadPath(taskName)
        Files.createDirectories(payload.parent)
        writeAtomically(payload, JSONObject()
            .put("title", reminder.title)
            .put("subject", "Shadecode Student")
            .toString())
        try {
            processRunner(listOf(
                powershellExecutable, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                "-File", scriptPath().toString(), "-Register",
                "-TaskName", taskName,
                "-AtEpochMs", reminder.remindAtEpochMillis.toString(),
                "-PayloadPath", payload.toString(),
            ))
        } catch (error: Exception) {
            throw error
        }
        return true
    }

    fun consumeDeliveredMarker(learnerId: String, sessionId: String): Boolean {
        if (!isWindows()) return false
        notificationBridgeExecutable?.let { bridge ->
            val delivered = runCatching {
                val output = bridgeProcessRunner(listOf(bridge.toString(), "was-delivered", notificationTag(learnerId, sessionId)))
                org.json.JSONObject(output).optBoolean("delivered")
            }.getOrDefault(false)
            if (delivered) return true
        }
        val marker = markerPathFor(taskName(learnerId, sessionId))
        if (!Files.isRegularFile(marker)) return false
        Files.deleteIfExists(marker)
        return true
    }

    fun cancel(learnerId: String, sessionId: String) {
        if (!isWindows()) return
        val taskName = taskName(learnerId, sessionId)
        val payload = payloadPath(taskName)
        notificationBridgeExecutable?.let { bridge ->
            val output = bridgeProcessRunner(listOf(bridge.toString(), "cancel", notificationTag(learnerId, sessionId)))
            check(org.json.JSONObject(output).optBoolean("ok")) {
                "Could not confirm cancellation of the Store-native Windows notification."
            }
            if (Files.exists(payload)) Files.deleteIfExists(payload)
            val marker = markerPathFor(taskName)
            if (Files.exists(marker)) Files.deleteIfExists(marker)
            return
        }
        installHelperScript()
        processRunner(listOf(
            powershellExecutable, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
            "-File", scriptPath().toString(), "-Cancel",
            "-TaskName", taskName, "-PayloadPath", payload.toString(),
        ))
        if (Files.exists(payload)) Files.deleteIfExists(payload)
        val marker = markerPathFor(taskName)
        if (Files.exists(marker)) Files.deleteIfExists(marker)
    }

    fun reconcile(reminders: List<DesktopStudyReminder>) {
        if (!isWindows()) return
        reminders.filter { it.remindAtEpochMillis > System.currentTimeMillis() }.forEach(::schedule)
    }

    private fun scriptPath(): Path = dataDirectory.resolve("windows-reminder-notification.ps1")
    private fun payloadPath(taskName: String): Path =
        dataDirectory.resolve("windows-reminders").resolve("$taskName.json")
    internal fun markerPathFor(taskName: String): Path =
        dataDirectory.resolve("windows-reminders").resolve("$taskName.json.delivered")

    private fun writeAtomically(target: Path, content: String) {
        val temp = Files.createTempFile(target.parent, "reminder-", ".tmp")
        try {
            Files.writeString(temp, content)
            try {
                Files.move(temp, target, ATOMIC_MOVE, REPLACE_EXISTING)
            } catch (_: java.nio.file.AtomicMoveNotSupportedException) {
                Files.move(temp, target, REPLACE_EXISTING)
            }
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    private fun installHelperScript() {
        Files.createDirectories(dataDirectory)
        val target = scriptPath()
        if (!Files.isRegularFile(target) || Files.readString(target) != POWERSHELL_SCRIPT) {
            writeAtomically(target, POWERSHELL_SCRIPT)
        }
    }

    private fun isWindows(): Boolean = windowsPlatform()

    companion object {
        internal fun taskName(learnerId: String, sessionId: String): String {
            val digest = MessageDigest.getInstance("SHA-256")
                .digest("$learnerId\u0000$sessionId".toByteArray(Charsets.UTF_8))
                .take(12)
                .joinToString("") { "%02x".format(it) }
            return "ShadecodeStudent-Reminder-$digest"
        }

        private fun resolveNotificationBridgeExecutable(): Path? {
            val launcher = System.getProperty("jpackage.app-path")
                ?.takeIf { it.isNotBlank() }
                ?.let { runCatching { Path.of(it) }.getOrNull() }
            val candidates = buildList {
                launcher?.parent?.resolve("app")?.resolve("windows-notifications")
                    ?.resolve("Shadecode.WindowsNotifications.exe")?.let(::add)
                add(Path.of("platform", "windows-notifications", "publish", "win-x64", "Shadecode.WindowsNotifications.exe").toAbsolutePath())
            }
            return candidates.firstOrNull { Files.isRegularFile(it) }
        }

        private fun runBridgeProcess(command: List<String>): String {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            check(exitCode == 0) {
                "Windows App SDK notification bridge failed (exit $exitCode): " + output.take(1200)
            }
            return output.trim()
        }

        internal fun notificationTag(learnerId: String, sessionId: String): String {
            val digest = MessageDigest.getInstance("SHA-256")
                .digest("$learnerId\u0000$sessionId".toByteArray(Charsets.UTF_8))
                .take(8)
                .joinToString("") { "%02x".format(it) }
            return digest
        }

        private fun runProcess(command: List<String>) {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            check(exitCode == 0) {
                "Windows reminder scheduling failed (exit $exitCode): " + output.take(1200)
            }
        }

        internal fun powershellScriptForTest(): String = POWERSHELL_SCRIPT

        private val POWERSHELL_SCRIPT = """
param(
    [switch]${'$'}Register,
    [switch]${'$'}Show,
    [switch]${'$'}Cancel,
    [string]${'$'}TaskName,
    [long]${'$'}AtEpochMs,
    [string]${'$'}PayloadPath
)
${'$'}ErrorActionPreference = 'Stop'

if (${'$'}Register) {
    ${'$'}at = [DateTimeOffset]::FromUnixTimeMilliseconds(${'$'}AtEpochMs).LocalDateTime
    if (${'$'}at -le (Get-Date)) { exit 0 }
    ${'$'}quotedScript = '"' + ${'$'}PSCommandPath + '"'
    ${'$'}quotedPayload = '"' + ${'$'}PayloadPath + '"'
    ${'$'}arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        ${'$'}quotedScript + ' -Show -TaskName "' + ${'$'}TaskName + '" -PayloadPath ' + ${'$'}quotedPayload
    ${'$'}action = New-ScheduledTaskAction -Execute (Join-Path ${'$'}PSHOME 'powershell.exe') -Argument ${'$'}arguments
    ${'$'}trigger = New-ScheduledTaskTrigger -Once -At ${'$'}at
    ${'$'}user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    ${'$'}principal = New-ScheduledTaskPrincipal -UserId ${'$'}user -LogonType Interactive -RunLevel Limited
    ${'$'}settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName ${'$'}TaskName -Action ${'$'}action -Trigger ${'$'}trigger -Principal ${'$'}principal -Settings ${'$'}settings -Force | Out-Null
    exit 0
}

if (${'$'}Cancel) {
    Unregister-ScheduledTask -TaskName ${'$'}TaskName -Confirm:${'$'}false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath ${'$'}PayloadPath) { Remove-Item -LiteralPath ${'$'}PayloadPath -Force }
    exit 0
}

if (${'$'}Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        ${'$'}payload = Get-Content -LiteralPath ${'$'}PayloadPath -Raw | ConvertFrom-Json
        ${'$'}notify = New-Object System.Windows.Forms.NotifyIcon
        ${'$'}notify.Icon = [System.Drawing.SystemIcons]::Information
        ${'$'}notify.Visible = ${'$'}true
        ${'$'}notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        ${'$'}notify.BalloonTipTitle = [string]${'$'}payload.subject
        ${'$'}notify.BalloonTipText = [string]${'$'}payload.title
        ${'$'}notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath (${'$'}PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        ${'$'}notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName ${'$'}TaskName -Confirm:${'$'}false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath ${'$'}PayloadPath) { Remove-Item -LiteralPath ${'$'}PayloadPath -Force }
    }
}
""".trimIndent()
    }
}
