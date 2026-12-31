package com.shadecode.student

import kotlinx.coroutines.CancellationException

/**
 * Small, testable boundary around delivery of a durable Room sync row.
 * A row is removed only after delivery succeeds and the same learner account
 * is still active. A failed delivery or account switch leaves it queued.
 */
internal enum class NativeRoomSyncDeliveryResult {
    DELIVERED,
    ACCOUNT_CHANGED,
    RETRY,
}

internal class NativeSyncAccountChangedException : Exception("The active learner account changed during sync.")

internal suspend fun deliverNativeRoomSyncItem(
    workerAccountId: String,
    item: NativePendingSyncEntity,
    readActiveAccountId: suspend () -> String?,
    deliver: suspend () -> Unit,
    remove: suspend () -> Unit,
): NativeRoomSyncDeliveryResult {
    if (item.accountId != workerAccountId ||
        !isNativeSyncForActiveAccount(readActiveAccountId(), workerAccountId)
    ) {
        return NativeRoomSyncDeliveryResult.ACCOUNT_CHANGED
    }

    try {
        deliver()
    } catch (_: NativeSyncAccountChangedException) {
        return NativeRoomSyncDeliveryResult.ACCOUNT_CHANGED
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        return NativeRoomSyncDeliveryResult.RETRY
    }

    if (!isNativeSyncForActiveAccount(readActiveAccountId(), workerAccountId)) {
        return NativeRoomSyncDeliveryResult.ACCOUNT_CHANGED
    }

    return try {
        remove()
        NativeRoomSyncDeliveryResult.DELIVERED
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        // The server may already have accepted the idempotent operation.
        // Keep the durable row so a later run can safely retry it.
        NativeRoomSyncDeliveryResult.RETRY
    }
}
