package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class LlamaCppRuntimeLifecycleTest {
    @Test
    fun unloadIsAllowedOnlyWhenAtMostOneRuntimeWrapperIsActive() {
        val coordinator = NativeRuntimeCoordinator()
        assertTrue(coordinator.shouldUnloadSharedRuntime())
        coordinator.acquire()
        assertTrue(coordinator.shouldUnloadSharedRuntime())
        coordinator.acquire()
        assertFalse(coordinator.shouldUnloadSharedRuntime())
        coordinator.acquire()
        assertFalse(coordinator.shouldUnloadSharedRuntime())
    }

    @Test
    fun loadedModelIsReusedOnlyWhenTheExactPathMatches() {
        val coordinator = NativeRuntimeCoordinator()
        coordinator.markModelLoaded("/models/gemma.gguf")
        assertTrue(coordinator.shouldReuseLoadedModel(true, "/models/gemma.gguf"))
        assertFalse(coordinator.shouldReuseLoadedModel(false, "/models/gemma.gguf"))
        assertFalse(coordinator.shouldReuseLoadedModel(true, "/models/other.gguf"))
        coordinator.clearLoadedModel()
        assertFalse(coordinator.shouldReuseLoadedModel(true, "/models/gemma.gguf"))
    }

    @Test
    fun nativeOperationsAreSerializedByTheSharedCoordinator() {
        val coordinator = NativeRuntimeCoordinator()
        val firstEntered = CountDownLatch(1)
        val allowFirstToFinish = CountDownLatch(1)
        val secondEntered = CountDownLatch(1)
        val activeOperations = AtomicInteger(0)
        val maximumConcurrentOperations = AtomicInteger(0)

        fun operation(entered: CountDownLatch, waitForRelease: Boolean) = Thread {
            coordinator.withLock {
                val active = activeOperations.incrementAndGet()
                maximumConcurrentOperations.updateAndGet { previous -> maxOf(previous, active) }
                entered.countDown()
                if (waitForRelease) {
                    check(allowFirstToFinish.await(2, TimeUnit.SECONDS))
                }
                activeOperations.decrementAndGet()
            }
        }

        val first = operation(firstEntered, true)
        val second = operation(secondEntered, false)
        first.start()
        assertTrue(firstEntered.await(1, TimeUnit.SECONDS))
        second.start()

        // The second call must remain outside the critical section until the first exits.
        assertFalse(secondEntered.await(100, TimeUnit.MILLISECONDS))
        allowFirstToFinish.countDown()
        assertTrue(secondEntered.await(1, TimeUnit.SECONDS))
        first.join(1_000)
        second.join(1_000)

        assertEquals(1, maximumConcurrentOperations.get())
        assertEquals(0, activeOperations.get())
    }

    @Test
    fun cancelledQueuedOperationDoesNotEnterNativeCode() {
        val coordinator = NativeRuntimeCoordinator()
        val firstEntered = CountDownLatch(1)
        val allowFirstToFinish = CountDownLatch(1)
        val secondAttempting = CountDownLatch(1)
        val secondFinished = CountDownLatch(1)
        val cancelled = AtomicBoolean(false)
        val actionRan = AtomicBoolean(false)

        val first = Thread {
            coordinator.withLock {
                firstEntered.countDown()
                check(allowFirstToFinish.await(2, TimeUnit.SECONDS))
            }
        }
        first.start()
        assertTrue(firstEntered.await(1, TimeUnit.SECONDS))

        val second = Thread {
            secondAttempting.countDown()
            coordinator.withLockIf({ !cancelled.get() }) {
                actionRan.set(true)
            }
            secondFinished.countDown()
        }
        second.start()
        assertTrue(secondAttempting.await(1, TimeUnit.SECONDS))

        // Cancellation occurs while the request is blocked behind active inference.
        cancelled.set(true)
        allowFirstToFinish.countDown()

        assertTrue(secondFinished.await(1, TimeUnit.SECONDS))
        first.join(1_000)
        second.join(1_000)
        assertFalse(actionRan.get())
    }

    @Test
    fun finalReleaseWaitsForAnInFlightNativeOperation() {
        val coordinator = NativeRuntimeCoordinator()
        coordinator.acquire()

        val operationEntered = CountDownLatch(1)
        val allowOperationToFinish = CountDownLatch(1)
        val releaseAttempting = CountDownLatch(1)
        val releaseFinished = CountDownLatch(1)
        val unloaded = AtomicBoolean(false)

        val operation = Thread {
            coordinator.withLock {
                operationEntered.countDown()
                check(allowOperationToFinish.await(2, TimeUnit.SECONDS))
            }
        }
        operation.start()
        assertTrue(operationEntered.await(1, TimeUnit.SECONDS))

        val release = Thread {
            releaseAttempting.countDown()
            coordinator.release { unloaded.set(true) }
            releaseFinished.countDown()
        }
        release.start()
        assertTrue(releaseAttempting.await(1, TimeUnit.SECONDS))

        // The release callback must not run while the native operation owns the gate.
        assertFalse(releaseFinished.await(100, TimeUnit.MILLISECONDS))
        assertFalse(unloaded.get())

        allowOperationToFinish.countDown()
        assertTrue(releaseFinished.await(1, TimeUnit.SECONDS))
        operation.join(1_000)
        release.join(1_000)
        assertTrue(unloaded.get())
        assertEquals(0, coordinator.activeWrapperCount())
    }

    @Test
    fun releasingOneOfSeveralWrappersKeepsTheSharedRuntimeAlive() {
        val coordinator = NativeRuntimeCoordinator()
        coordinator.acquire()
        coordinator.acquire()
        val unloadCount = AtomicInteger(0)

        coordinator.release { unloadCount.incrementAndGet() }
        assertEquals(1, coordinator.activeWrapperCount())
        assertEquals(0, unloadCount.get())

        coordinator.release { unloadCount.incrementAndGet() }
        assertEquals(0, coordinator.activeWrapperCount())
        assertEquals(1, unloadCount.get())
    }
}
