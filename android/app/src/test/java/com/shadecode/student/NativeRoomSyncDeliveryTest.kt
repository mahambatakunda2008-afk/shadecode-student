package com.shadecode.student

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeRoomSyncDeliveryTest {
    private fun queued(accountId: String = "learner-a") = NativePendingSyncEntity(
        operation = "lesson_progress",
        accountId = accountId,
        operationId = "progress-event-1",
        payload = """{"lessonId":"lesson-1","progress":0.6}""",
    )

    @Test
    fun successfulDeliveryRemovesTheQueueRowOnlyAfterTheServerCallReturns() = runBlocking {
        var activeAccount: String? = "learner-a"
        var delivered = false
        var removed = false

        val result = deliverNativeRoomSyncItem(
            workerAccountId = "learner-a",
            item = queued(),
            readActiveAccountId = { activeAccount },
            deliver = {
                assertFalse(removed)
                delivered = true
            },
            remove = {
                assertTrue(delivered)
                removed = true
            },
        )

        assertEquals(NativeRoomSyncDeliveryResult.DELIVERED, result)
        assertTrue(delivered)
        assertTrue(removed)
    }

    @Test
    fun failedDeliveryLeavesTheQueueRowForRetry() = runBlocking {
        var removed = false
        val result = deliverNativeRoomSyncItem(
            workerAccountId = "learner-a",
            item = queued(),
            readActiveAccountId = { "learner-a" },
            deliver = { throw IllegalStateException("temporary network failure") },
            remove = { removed = true },
        )

        assertEquals(NativeRoomSyncDeliveryResult.RETRY, result)
        assertFalse(removed)
    }

    @Test
    fun accountMismatchNeverStartsDeliveryOrDeletesTheRow() = runBlocking {
        var delivered = false
        var removed = false
        val result = deliverNativeRoomSyncItem(
            workerAccountId = "learner-a",
            item = queued(accountId = "learner-b"),
            readActiveAccountId = { "learner-a" },
            deliver = { delivered = true },
            remove = { removed = true },
        )

        assertEquals(NativeRoomSyncDeliveryResult.ACCOUNT_CHANGED, result)
        assertFalse(delivered)
        assertFalse(removed)
    }

    @Test
    fun accountSwitchDuringNetworkDeliveryKeepsTheRowQueued() = runBlocking {
        var activeAccount: String? = "learner-a"
        var removed = false
        val result = deliverNativeRoomSyncItem(
            workerAccountId = "learner-a",
            item = queued(),
            readActiveAccountId = { activeAccount },
            deliver = { activeAccount = "learner-b" },
            remove = { removed = true },
        )

        assertEquals(NativeRoomSyncDeliveryResult.ACCOUNT_CHANGED, result)
        assertFalse(removed)
    }

    @Test
    fun accountSwitchDetectedDuringCredentialRefreshDoesNotDeleteTheRow() = runBlocking {
        var removed = false
        val result = deliverNativeRoomSyncItem(
            workerAccountId = "learner-a",
            item = queued(),
            readActiveAccountId = { "learner-a" },
            deliver = { throw NativeSyncAccountChangedException() },
            remove = { removed = true },
        )

        assertEquals(NativeRoomSyncDeliveryResult.ACCOUNT_CHANGED, result)
        assertFalse(removed)
    }

    @Test
    fun coroutineCancellationIsPropagatedInsteadOfConvertedIntoRetry() = runBlocking {
        var removed = false
        try {
            deliverNativeRoomSyncItem(
                workerAccountId = "learner-a",
                item = queued(),
                readActiveAccountId = { "learner-a" },
                deliver = { throw CancellationException("worker stopped") },
                remove = { removed = true },
            )
            throw AssertionError("Expected coroutine cancellation to propagate.")
        } catch (cancelled: CancellationException) {
            assertEquals("worker stopped", cancelled.message)
        }
        assertFalse(removed)
    }

    @Test
    fun databaseDeleteFailureRequestsRetryInsteadOfLosingTheQueueItem() = runBlocking {
        val result = deliverNativeRoomSyncItem(
            workerAccountId = "learner-a",
            item = queued(),
            readActiveAccountId = { "learner-a" },
            deliver = {},
            remove = { throw IllegalStateException("database temporarily unavailable") },
        )

        assertEquals(NativeRoomSyncDeliveryResult.RETRY, result)
    }
}
