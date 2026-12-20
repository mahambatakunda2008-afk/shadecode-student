package com.shadecode.student.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class PlatformContractsTest {
    @Test
    fun learnerIdentityRejectsBlankIdentifiers() {
        assertFailsWith<IllegalArgumentException> { LearnerIdentity(" ", "Student") }
    }

    @Test
    fun pendingOperationIsBoundToALearner() {
        val operation = PendingOperation("op-1", "learner-1", "lesson.progress", 100)
        assertEquals("learner-1", operation.learnerId)
    }

    @Test
    fun connectivityHasAnExplicitUnknownState() {
        assertEquals("UNKNOWN", ConnectivityState.UNKNOWN.name)
    }
}
