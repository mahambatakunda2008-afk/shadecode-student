package com.shadecode.student.reminders

import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import java.util.UUID

/**
 * A persistent duration timer based on elapsedRealtime, not wall-clock time.
 * Changing the date, time, or time zone cannot make a study session jump.
 *
 * If Android reboots while a timer is running, the boot counter changes and
 * the timer safely restores as paused at its last durable checkpoint. It does
 * not invent elapsed study time while the device was powered off.
 */
class ShadecodeStudyTimer(context: Context) {
    enum class State { IDLE, RUNNING, PAUSED }

    data class Snapshot(
        val sessionId: String?,
        val state: State,
        val elapsedMillis: Long,
    )

    private val prefs = context.applicationContext.getSharedPreferences("shadecode_study_timer", Context.MODE_PRIVATE)

    @Synchronized
    fun start(): Snapshot {
        val id = UUID.randomUUID().toString()
        val boot = currentBootCount()
        check(prefs.edit()
            .putString(KEY_ID, id)
            .putLong(KEY_ACCUMULATED, 0L)
            .putLong(KEY_STARTED_ELAPSED, SystemClock.elapsedRealtime())
            .putInt(KEY_BOOT_COUNT, boot)
            .putString(KEY_STATE, State.RUNNING.name)
            .commit()) { "Could not save the study timer." }
        return snapshot()
    }

    @Synchronized
    fun pause(): Snapshot {
        val current = snapshot()
        if (current.state != State.RUNNING) return current
        val now = SystemClock.elapsedRealtime()
        val accumulated = current.elapsedMillis
        check(prefs.edit()
            .putLong(KEY_ACCUMULATED, accumulated)
            .putLong(KEY_STARTED_ELAPSED, 0L)
            .putString(KEY_STATE, State.PAUSED.name)
            .commit()) { "Could not pause the study timer." }
        return Snapshot(current.sessionId, State.PAUSED, accumulated)
    }

    @Synchronized
    fun resume(): Snapshot {
        val current = snapshot()
        if (current.state != State.PAUSED) return current
        check(prefs.edit()
            .putLong(KEY_STARTED_ELAPSED, SystemClock.elapsedRealtime())
            .putInt(KEY_BOOT_COUNT, currentBootCount())
            .putString(KEY_STATE, State.RUNNING.name)
            .commit()) { "Could not resume the study timer." }
        return snapshot()
    }

    @Synchronized
    fun finish(): Snapshot {
        val current = snapshot()
        val final = Snapshot(current.sessionId, State.IDLE, current.elapsedMillis)
        prefs.edit().clear().commit()
        return final
    }

    @Synchronized
    fun snapshot(): Snapshot {
        val id = prefs.getString(KEY_ID, null)
        val state = runCatching {
            State.valueOf(prefs.getString(KEY_STATE, State.IDLE.name) ?: State.IDLE.name)
        }.getOrDefault(State.IDLE)
        val accumulated = prefs.getLong(KEY_ACCUMULATED, 0L).coerceAtLeast(0L)
        if (id == null || state == State.IDLE) return Snapshot(null, State.IDLE, 0L)

        val savedBoot = prefs.getInt(KEY_BOOT_COUNT, -1)
        val bootNow = currentBootCount()
        if (state == State.RUNNING && savedBoot != bootNow) {
            // Monotonic timestamps reset on reboot. Freeze at the last durable
            // checkpoint rather than substituting wall-clock time.
            prefs.edit()
                .putLong(KEY_ACCUMULATED, accumulated)
                .putLong(KEY_STARTED_ELAPSED, 0L)
                .putString(KEY_STATE, State.PAUSED.name)
                .putInt(KEY_BOOT_COUNT, bootNow)
                .commit()
            return Snapshot(id, State.PAUSED, accumulated)
        }

        val elapsed = if (state == State.RUNNING) {
            val started = prefs.getLong(KEY_STARTED_ELAPSED, SystemClock.elapsedRealtime())
            accumulated + (SystemClock.elapsedRealtime() - started).coerceAtLeast(0L)
        } else accumulated
        return Snapshot(id, state, elapsed)
    }

    private fun currentBootCount(): Int =
        runCatching { Settings.Global.getInt(appContext.contentResolver, Settings.Global.BOOT_COUNT) }
            .getOrDefault(-1)

    // SharedPreferences does not expose its Context. Capture the boot count
    // through the application context supplied to this timer instance.
    private val appContext = context.applicationContext
    private fun prefsContext() = appContext

    private companion object {
        const val KEY_ID = "session_id"
        const val KEY_STATE = "state"
        const val KEY_ACCUMULATED = "accumulated_ms"
        const val KEY_STARTED_ELAPSED = "started_elapsed_ms"
        const val KEY_BOOT_COUNT = "boot_count"
    }
}

/** Convenience bridge for a task due instant (epoch milliseconds). */
object ShadecodeTaskReminders {
    fun scheduleDueReminder(
        context: Context,
        taskId: String,
        taskTitle: String,
        dueAtEpochMillis: Long,
        leadTimeMillis: Long = 15 * 60 * 1000L,
    ) {
        require(taskId.isNotBlank() && taskTitle.isNotBlank())
        require(leadTimeMillis >= 0L)
        val reminderAt = dueAtEpochMillis - leadTimeMillis
        ShadecodeReminderScheduler.scheduleReminder(
            context = context,
            id = "task:$taskId",
            title = "Study task due",
            message = taskTitle,
            triggerAtMillis = reminderAt,
        )
    }

    fun cancelDueReminder(context: Context, taskId: String) {
        ShadecodeReminderScheduler.cancelReminder(context, "task:$taskId")
    }
}
