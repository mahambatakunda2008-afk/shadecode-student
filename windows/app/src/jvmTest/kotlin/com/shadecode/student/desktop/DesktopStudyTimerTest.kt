package com.shadecode.student.desktop

import com.shadecode.student.desktop.storage.DesktopDatabase
import java.nio.file.Files
import java.util.concurrent.atomic.AtomicLong
import kotlin.test.Test
import kotlin.test.assertEquals

class DesktopStudyTimerTest {
    @Test
    fun timerUsesMonotonicTimeAndSurvivesApplicationRestart() {
        val root = Files.createTempDirectory("shadecode-study-timer")
        val monotonic = AtomicLong(10_000_000_000L)
        val wallClock = AtomicLong(1_000L)
        val first = DesktopDatabase.open(root, "learner-a")
        val timer = DesktopStudyTimer(first, monotonic::get, wallClock::get)

        assertEquals(DesktopStudyTimer.State.RUNNING, timer.start().state)
        monotonic.addAndGet(125_000_000_000L)
        wallClock.addAndGet(9_000_000_000L) // wall clock changes do not affect elapsed duration
        assertEquals(125_000L, timer.snapshot().elapsedMillis)
        first.close()

        DesktopDatabase.open(root, "learner-a").use { reopened ->
            val restored = DesktopStudyTimer(reopened, monotonic::get, wallClock::get)
            assertEquals(125_000L, restored.snapshot().elapsedMillis)
            assertEquals(DesktopStudyTimer.State.PAUSED, restored.pause().state)
            assertEquals(125_000L, restored.resume().elapsedMillis)
            monotonic.addAndGet(5_000_000_000L)
            assertEquals(130_000L, restored.finish().elapsedMillis)
            assertEquals(DesktopStudyTimer.State.IDLE, restored.snapshot().state)
        }
        root.toFile().deleteRecursively()
    }

    @Test
    fun timerRecoversPausedWhenMonotonicCounterResetsAfterReboot() {
        val root = Files.createTempDirectory("shadecode-study-timer-reboot")
        val monotonic = AtomicLong(90_000_000_000L)
        DesktopDatabase.open(root, "learner-a").use { database ->
            val timer = DesktopStudyTimer(database, monotonic::get, { 1_000L })
            timer.start()
            monotonic.addAndGet(35_000_000_000L)
            assertEquals(35_000L, timer.snapshot().elapsedMillis) // durable checkpoint
            monotonic.set(2_000_000L) // simulated new boot, uptime restarted
            val recovered = timer.snapshot()
            assertEquals(DesktopStudyTimer.State.PAUSED, recovered.state)
            assertEquals(35_000L, recovered.elapsedMillis)
        }
        root.toFile().deleteRecursively()
    }
}
