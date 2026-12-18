package com.shadecode.student.desktop

import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopStudyTimerState
import java.util.UUID

/**
 * Per-learner duration timer. System.nanoTime is monotonic, so wall-clock and
 * time-zone changes do not alter elapsed study time. A periodic durable
 * checkpoint limits lost time if Windows restarts unexpectedly.
 *
 * If the monotonic counter resets (normally a reboot), the timer restores
 * paused at its most recent checkpoint instead of guessing powered-off time.
 */
class DesktopStudyTimer(
    private val database: DesktopDatabase,
    private val monotonicNanos: () -> Long = System::nanoTime,
    private val wallClockMillis: () -> Long = System::currentTimeMillis,
) {
    enum class State { IDLE, RUNNING, PAUSED }

    data class Snapshot(
        val sessionId: String?,
        val state: State,
        val elapsedMillis: Long,
    )

    @Synchronized
    fun start(): Snapshot {
        val now = monotonicNanos()
        database.saveStudyTimerState(
            DesktopStudyTimerState(
                sessionId = UUID.randomUUID().toString(),
                state = State.RUNNING.name,
                accumulatedMillis = 0L,
                startedMonotonicNanos = now,
                updatedAt = wallClockMillis(),
            ),
        )
        return snapshot()
    }

    @Synchronized
    fun pause(): Snapshot {
        val current = snapshot()
        if (current.state != State.RUNNING) return current
        val stored = database.studyTimerState() ?: return Snapshot(null, State.IDLE, 0L)
        database.saveStudyTimerState(
            stored.copy(
                state = State.PAUSED.name,
                accumulatedMillis = current.elapsedMillis,
                startedMonotonicNanos = 0L,
                updatedAt = wallClockMillis(),
            ),
        )
        return Snapshot(current.sessionId, State.PAUSED, current.elapsedMillis)
    }

    @Synchronized
    fun resume(): Snapshot {
        val current = snapshot()
        if (current.state != State.PAUSED) return current
        val stored = database.studyTimerState() ?: return Snapshot(null, State.IDLE, 0L)
        database.saveStudyTimerState(
            stored.copy(
                state = State.RUNNING.name,
                startedMonotonicNanos = monotonicNanos(),
                updatedAt = wallClockMillis(),
            ),
        )
        return snapshot()
    }

    @Synchronized
    fun finish(): Snapshot {
        val current = snapshot()
        database.clearStudyTimerState()
        return Snapshot(current.sessionId, State.IDLE, current.elapsedMillis)
    }

    @Synchronized
    fun snapshot(): Snapshot {
        val stored = database.studyTimerState() ?: return Snapshot(null, State.IDLE, 0L)
        val state = runCatching { State.valueOf(stored.state) }.getOrDefault(State.IDLE)
        if (state == State.IDLE) return Snapshot(null, State.IDLE, 0L)
        if (state == State.PAUSED) {
            return Snapshot(stored.sessionId, State.PAUSED, stored.accumulatedMillis)
        }

        val now = monotonicNanos()
        if (now < stored.startedMonotonicNanos) {
            val paused = stored.copy(
                state = State.PAUSED.name,
                startedMonotonicNanos = 0L,
                updatedAt = wallClockMillis(),
            )
            database.saveStudyTimerState(paused)
            return Snapshot(stored.sessionId, State.PAUSED, stored.accumulatedMillis)
        }

        val deltaMillis = (now - stored.startedMonotonicNanos) / NANOS_PER_MILLI
        val elapsed = stored.accumulatedMillis + deltaMillis
        if (deltaMillis >= CHECKPOINT_INTERVAL_MILLIS) {
            database.saveStudyTimerState(
                stored.copy(
                    accumulatedMillis = elapsed,
                    startedMonotonicNanos = now,
                    updatedAt = wallClockMillis(),
                ),
            )
        }
        return Snapshot(stored.sessionId, State.RUNNING, elapsed)
    }

    private companion object {
        const val NANOS_PER_MILLI = 1_000_000L
        const val CHECKPOINT_INTERVAL_MILLIS = 30_000L
    }
}
