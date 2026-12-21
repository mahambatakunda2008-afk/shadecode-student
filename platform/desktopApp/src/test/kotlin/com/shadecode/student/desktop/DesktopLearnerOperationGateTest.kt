package com.shadecode.student.desktop

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopLearnerOperationGateTest {
    @Test
    fun quiesceCancelsAndJoinsOnlyTheTargetLearner() = runBlocking {
        val gate = DesktopLearnerOperationGate()
        val started = CompletableDeferred<Unit>()
        val target = launch {
            gate.runOrNull("learner-a") {
                started.complete(Unit)
                try {
                    delay(Long.MAX_VALUE)
                } finally {
                    // Completion of this finally block is part of cancelAndJoin.
                }
            }
        }
        val otherStarted = CompletableDeferred<Unit>()
        val other = launch {
            gate.runOrNull("learner-b") {
                otherStarted.complete(Unit)
                delay(50)
            }
        }
        started.await()
        otherStarted.await()

        assertTrue(gate.quiesce("learner-a"))
        assertTrue(target.isCancelled)
        assertTrue(gate.isBlocked("learner-a"))
        assertFalse(gate.isBlocked("learner-b"))
        assertEquals("still available", gate.runOrNull("learner-b") { "still available" })
        assertNull(gate.runOrNull("learner-a") { "must not start" })
        other.join()
    }

    @Test
    fun quiesceClosesAdmissionBeforeCancellingExistingWork() = runBlocking {
        val gate = DesktopLearnerOperationGate()
        val started = CompletableDeferred<Unit>()
        val worker = launch {
            gate.runOrNull("learner-a") {
                started.complete(Unit)
                delay(Long.MAX_VALUE)
            }
        }
        started.await()

        val result = withTimeout(2_000) { async { gate.quiesce("learner-a") }.await() }
        assertTrue(result)
        assertNull(gate.runOrNull("learner-a") { "late write" })
        worker.cancelAndJoin()
    }


    @Test
    fun pendingMarkerSurvivesGateRecreationWithoutStoringRawLearnerId() = runBlocking {
        val markerDirectory = Files.createTempDirectory("shadecode-erasure-marker-test")
        val firstProcessGate = DesktopLearnerOperationGate(markerDirectory)

        assertTrue(firstProcessGate.quiesce("learner-private-id"))

        val restartedGate = DesktopLearnerOperationGate(markerDirectory)
        assertTrue(restartedGate.isBlocked("learner-private-id"))
        assertNull(restartedGate.runOrNull("learner-private-id") { "must remain blocked" })
        val markerNames = Files.list(markerDirectory).use { paths ->
            paths.map { it.fileName.toString() }.toList()
        }
        assertEquals(1, markerNames.size)
        assertFalse(markerNames.single().contains("learner-private-id"))
        assertTrue(markerNames.single().endsWith(".pending"))
    }


    @Test
    fun markerPersistenceFailureFailsClosed() = runBlocking {
        val fileInsteadOfDirectory = Files.createTempFile("shadecode-erasure-marker-blocker", ".tmp")
        val gate = DesktopLearnerOperationGate(fileInsteadOfDirectory.resolve("markers"))

        assertFalse(gate.quiesce("learner-a"))
        assertTrue(gate.isBlocked("learner-a"))
        assertNull(gate.runOrNull("learner-a") { "must stay blocked" })
    }

    @Test
    fun blankLearnerIdsAreRejected() = runBlocking {
        val gate = DesktopLearnerOperationGate()
        kotlin.test.assertFailsWith<IllegalArgumentException> {
            runBlocking { gate.quiesce(" ") }
        }
    }
}
