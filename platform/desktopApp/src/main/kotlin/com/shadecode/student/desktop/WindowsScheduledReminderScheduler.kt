package com.shadecode.student.desktop

import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest

/**
 * Schedules reminders with Windows Task Scheduler so delivery does not depend on
 * Shadecode Student remaining open. Delivery runs in the signed-in interactive
 * user's session and uses the Windows notification-area balloon API.
 *
 * Windows may defer a missed task until the user signs in. Sleep, sign-out, Focus
 * Assist and notification settings remain controlled by Windows.
 */
internal class WindowsScheduledReminderScheduler(
    private val dataDirectory: Path,
    private val powershellExecutable: String = "powershell.exe",
    private val processRunner: (List<String>) -> Unit = ::runProcess,
) {
    fun schedule(reminder: DesktopStudyReminder): Boolean {
        if (!isWindows() || reminder.remindAtEpochMillis <= System.currentTimeMillis()) return false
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
        val marker = markerPathFor(taskName(learnerId, sessionId))
        if (!Files.isRegularFile(marker)) return false
        Files.deleteIfExists(marker)
        return true
    }

    fun cancel(learnerId: String, sessionId: String) {
        if (!isWindows()) return
        installHelperScript()
        val taskName = taskName(learnerId, sessionId)
        val payload = payloadPath(taskName)
        processRunner(listOf(
            powershellExecutable, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
            "-File", scriptPath().toString(), "-Cancel",
            "-TaskName", taskName, "-PayloadPath", payload.toString(),
        ))
        Files.deleteIfExists(payload)
        Files.deleteIfExists(markerPathFor(taskName))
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

    private fun isWindows(): Boolean =
        System.getProperty("os.name").startsWith("Windows", ignoreCase = true)

    companion object {
        internal fun taskName(learnerId: String, sessionId: String): String {
            val digest = MessageDigest.getInstance("SHA-256")
                .digest("$learnerId\u0000$sessionId".toByteArray(Charsets.UTF_8))
                .take(12)
                .joinToString("") { "%02x".format(it) }
            return "ShadecodeStudent-Reminder-$digest"
        }

        private fun runProcess(command: List<String>) {
            val process = ProcessBuilder(command).redirectErrorStream(true).start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            val exitCode = process.waitFor()
            check(exitCode == 0) {
                "Windows reminder scheduling failed (exit $exitCode): " + output.take(1200)
            }
        }

        private val POWERSHELL_SCRIPT = """
param(
    [switch]${'Register,
    [switch]$Show,
    [switch]$Cancel,
    [string]$TaskName,
    [long]$AtEpochMs,
    [string]$PayloadPath
)
$ErrorActionPreference = 'Stop'

if ($Register) {
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}Register,
    [switch]${'Show,
    [switch]$Cancel,
    [string]$TaskName,
    [long]$AtEpochMs,
    [string]$PayloadPath
)
$ErrorActionPreference = 'Stop'

if ($Register) {
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}Show,
    [switch]${'Cancel,
    [string]$TaskName,
    [long]$AtEpochMs,
    [string]$PayloadPath
)
$ErrorActionPreference = 'Stop'

if ($Register) {
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}Cancel,
    [string]${'TaskName,
    [long]$AtEpochMs,
    [string]$PayloadPath
)
$ErrorActionPreference = 'Stop'

if ($Register) {
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}TaskName,
    [long]${'AtEpochMs,
    [string]$PayloadPath
)
$ErrorActionPreference = 'Stop'

if ($Register) {
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}AtEpochMs,
    [string]${'PayloadPath
)
$ErrorActionPreference = 'Stop'

if ($Register) {
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PayloadPath
)
${'ErrorActionPreference = 'Stop'

if ($Register) {
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}ErrorActionPreference = 'Stop'

if (${'Register) {
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}Register) {
    ${'at = [DateTimeOffset]::FromUnixTimeMilliseconds($AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}at = [DateTimeOffset]::FromUnixTimeMilliseconds(${'AtEpochMs).LocalDateTime
    if ($at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}AtEpochMs).LocalDateTime
    if (${'at -le (Get-Date)) { exit 0 }
    $quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}at -le (Get-Date)) { exit 0 }
    ${'quotedScript = '"' + $PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}quotedScript = '"' + ${'PSCommandPath + '"'
    $quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PSCommandPath + '"'
    ${'quotedPayload = '"' + $PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}quotedPayload = '"' + ${'PayloadPath + '"'
    $arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PayloadPath + '"'
    ${'arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        $quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' +
        ${'quotedScript + ' -Show -TaskName "' + $TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}quotedScript + ' -Show -TaskName "' + ${'TaskName + '" -PayloadPath ' + $quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}TaskName + '" -PayloadPath ' + ${'quotedPayload
    $action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}quotedPayload
    ${'action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}action = New-ScheduledTaskAction -Execute (Join-Path ${'PSHOME 'powershell.exe') -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PSHOME 'powershell.exe') -Argument ${'arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}arguments
    ${'trigger = New-ScheduledTaskTrigger -Once -At $at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}trigger = New-ScheduledTaskTrigger -Once -At ${'at
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}at
    ${'user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    ${'principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}principal = New-ScheduledTaskPrincipal -UserId ${'user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}user -LogonType Interactive -RunLevel Limited
    ${'settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    Register-ScheduledTask -TaskName ${'TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}TaskName -Action ${'action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}action -Trigger ${'trigger -Principal $principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}trigger -Principal ${'principal -Settings $settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}principal -Settings ${'settings -Force | Out-Null
    exit 0
}

if ($Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}settings -Force | Out-Null
    exit 0
}

if (${'Cancel) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}Cancel) {
    Unregister-ScheduledTask -TaskName ${'TaskName -Confirm:$false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}TaskName -Confirm:${'false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}false -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath ${'PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PayloadPath) { Remove-Item -LiteralPath ${'PayloadPath -Force }
    exit 0
}

if ($Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PayloadPath -Force }
    exit 0
}

if (${'Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        $payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}Show) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        ${'payload = Get-Content -LiteralPath $PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}payload = Get-Content -LiteralPath ${'PayloadPath -Raw | ConvertFrom-Json
        $notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PayloadPath -Raw | ConvertFrom-Json
        ${'notify = New-Object System.Windows.Forms.NotifyIcon
        $notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}notify = New-Object System.Windows.Forms.NotifyIcon
        ${'notify.Icon = [System.Drawing.SystemIcons]::Information
        $notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}notify.Icon = [System.Drawing.SystemIcons]::Information
        ${'notify.Visible = $true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}notify.Visible = ${'true
        $notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}true
        ${'notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        $notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
        ${'notify.BalloonTipTitle = [string]$payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}notify.BalloonTipTitle = [string]${'payload.subject
        $notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}payload.subject
        ${'notify.BalloonTipText = [string]$payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}notify.BalloonTipText = [string]${'payload.title
        $notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}payload.title
        ${'notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath ($PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}notify.ShowBalloonTip(10000)
        Set-Content -LiteralPath (${'PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        $notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PayloadPath + '.delivered') -Value ([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
        Start-Sleep -Seconds 12
        ${'notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}notify.Dispose()
    }
    finally {
        Unregister-ScheduledTask -TaskName ${'TaskName -Confirm:$false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}TaskName -Confirm:${'false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}false -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath ${'PayloadPath) { Remove-Item -LiteralPath $PayloadPath -Force }
    }
}
}PayloadPath) { Remove-Item -LiteralPath ${'PayloadPath -Force }
    }
}
}PayloadPath -Force }
    }
}
""".trimIndent()
    }
}
