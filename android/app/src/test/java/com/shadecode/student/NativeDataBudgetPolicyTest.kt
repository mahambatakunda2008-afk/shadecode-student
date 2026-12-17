package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeDataBudgetPolicyTest {
    @Test
    fun budgetThresholdsAreCalculatedWithoutBlockingEssentialSync() {
        val snapshot = NativeDataUsageSnapshot(
            usedBytesToday = 80L,
            dailyBudgetBytes = 100L,
            warningPercent = 80,
            supported = true,
            budgetReached = false,
            warningReached = true,
        )
        assertTrue(snapshot.warningReached)
        assertFalse(snapshot.budgetReached)
        assertEquals(20L, snapshot.remainingBytes)
        assertTrue(NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(snapshot, explicitlyApproved = true))
        assertFalse(NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(snapshot, explicitlyApproved = false))
        assertTrue(NativeDataBudgetPolicy.mayRunEssentialSync(snapshot))
    }

    @Test
    fun optionalLargeTransfersNeedExplicitApprovalAndRemainingBudget() {
        val belowBudget = NativeDataUsageSnapshot(50, 100, 80, true, false, false)
        val reachedBudget = NativeDataUsageSnapshot(100, 100, 80, true, true, true)
        assertFalse(NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(belowBudget, false))
        assertTrue(NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(belowBudget, true))
        assertFalse(NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(reachedBudget, true))
    }

    @Test
    fun unsupportedCountersFailClosedForOptionalTransfersOnly() {
        val unsupported = NativeDataUsageSnapshot(0, 100, 80, false, false, false)
        assertFalse(NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(unsupported, true))
        assertTrue(NativeDataBudgetPolicy.mayRunEssentialSync(unsupported))
    }
}
