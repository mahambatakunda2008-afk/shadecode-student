package com.shadecode.student.reminders

import android.content.Context
import android.os.SystemClock
import android.provider.Settings

/**
 * Durable focus countdown. It is anchored to elapsedRealtime so wall-clock
 * edits cannot alter a session. A reboot restores the last safe checkpoint
 * paused instead of guessing how long the device was off.
 */
class ShadecodeFocusCountdown(context: Context, learnerKey: String) {
    data class Snapshot(
        val durationSeconds: Int,
        val remainingSeconds: Int,
        val running: Boolean,
    )

    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(
        "shadecode_focus_" + learnerKey.hashCode().toUInt().toString(16),
        Context.MODE_PRIVATE,
    )

    @Synchronized
    fun snapshot(): Snapshot {
        val duration = prefs.getInt(KEY_DURATION, DEFAULT_DURATION).coerceIn(60, 7_200)
        val remaining = prefs.getInt(KEY_REMAINING, duration).coerceIn(0, duration)
        val running = prefs.getBoolean(KEY_RUNNING, false)
        if (!running) return Snapshot(duration, remaining, false)

        val savedBoot = prefs.getInt(KEY_BOOT, -1)
        val currentBoot = bootCount()
        if (savedBoot != currentBoot) {
            prefs.edit().putBoolean(KEY_RUNNING, false).putInt(KEY_BOOT, currentBoot).commit()
            return Snapshot(duration, remaining, false)
        }

        val nowElapsed = SystemClock.elapsedRealtime()
        val startedAt = prefs.getLong(KEY_STARTED, nowElapsed)
        if (startedAt > nowElapsed) {
            // Fallback when the OS does not expose a boot counter: elapsedRealtime
            // resets on reboot, so never count backwards or infer powered-off time.
            prefs.edit().putBoolean(KEY_RUNNING, false).putLong(KEY_STARTED, 0L).commit()
            return Snapshot(duration, remaining, false)
        }
        val elapsedSeconds = ((nowElapsed - startedAt) / 1_000L).toInt()
        val currentRemaining = (remaining - elapsedSeconds).coerceAtLeast(0)
        if (currentRemaining == 0) {
            prefs.edit().putInt(KEY_REMAINING, 0).putBoolean(KEY_RUNNING, false).commit()
            return Snapshot(duration, 0, false)
        }
        return Snapshot(duration, currentRemaining, true)
    }

    @Synchronized
    fun setDuration(seconds: Int): Snapshot {
        require(seconds in 60..7_200) { "Focus duration must be between 1 and 120 minutes." }
        prefs.edit()
            .putInt(KEY_DURATION, seconds)
            .putInt(KEY_REMAINING, seconds)
            .putBoolean(KEY_RUNNING, false)
            .putLong(KEY_STARTED, 0L)
            .putInt(KEY_BOOT, bootCount())
            .commit()
        return snapshot()
    }

    @Synchronized
    fun start(seconds: Int = snapshot().durationSeconds): Snapshot {
        val safeDuration = seconds.coerceIn(60, 7_200)
        prefs.edit()
            .putInt(KEY_DURATION, safeDuration)
            .putInt(KEY_REMAINING, safeDuration)
            .putLong(KEY_STARTED, SystemClock.elapsedRealtime())
            .putInt(KEY_BOOT, bootCount())
            .putBoolean(KEY_RUNNING, true)
            .commit()
        return snapshot()
    }

    @Synchronized
    fun resume(): Snapshot {
        val current = snapshot()
        if (current.remainingSeconds <= 0) return current
        prefs.edit()
            .putLong(KEY_STARTED, SystemClock.elapsedRealtime())
            .putInt(KEY_BOOT, bootCount())
            .putBoolean(KEY_RUNNING, true)
            .commit()
        return snapshot()
    }

    @Synchronized
    fun pause(): Snapshot {
        val current = snapshot()
        prefs.edit()
            .putInt(KEY_REMAINING, current.remainingSeconds)
            .putBoolean(KEY_RUNNING, false)
            .putLong(KEY_STARTED, 0L)
            .commit()
        return Snapshot(current.durationSeconds, current.remainingSeconds, false)
    }

    @Synchronized
    fun finish(): Snapshot {
        val current = snapshot()
        prefs.edit().putInt(KEY_REMAINING, 0).putBoolean(KEY_RUNNING, false).commit()
        return Snapshot(current.durationSeconds, 0, false)
    }

    private fun bootCount(): Int =
        runCatching { Settings.Global.getInt(appContext.contentResolver, Settings.Global.BOOT_COUNT) }
            .getOrDefault(-1)

    private companion object {
        const val DEFAULT_DURATION = 25 * 60
        const val KEY_DURATION = "duration_seconds"
        const val KEY_REMAINING = "remaining_seconds"
        const val KEY_RUNNING = "running"
        const val KEY_STARTED = "started_elapsed"
        const val KEY_BOOT = "boot_count"
    }
}
