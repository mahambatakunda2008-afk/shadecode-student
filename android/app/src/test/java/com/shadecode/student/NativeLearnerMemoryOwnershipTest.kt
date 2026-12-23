package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeLearnerMemoryOwnershipTest {
    @Test fun memoryContextKeysAreDeterministicForTheSameOwnerAndTopic() {
        val first = NativeStore.learnerMemoryContextKeyName("learner-a", "Mathematics", "Algebra")
        val second = NativeStore.learnerMemoryContextKeyName("learner-a", "mathematics", "algebra")

        assertEquals(first, second)
        assertTrue(first.matches(Regex("learner_memory_[a-f0-9]{64}")))
    }

    @Test fun memoryContextKeysAreDifferentAcrossAccounts() {
        val first = NativeStore.learnerMemoryContextKeyName("learner-a", "Mathematics", "Algebra")
        val second = NativeStore.learnerMemoryContextKeyName("learner-b", "Mathematics", "Algebra")

        assertNotEquals(first, second)
    }

    @Test fun ownerIndexIsExplicitlyScopedToTheExactAccount() {
        assertEquals(
            "learner_memory_owner_index_learner-a",
            NativeStore.learnerMemoryOwnerIndexKeyName("learner-a"),
        )
        assertNotEquals(
            NativeStore.learnerMemoryOwnerIndexKeyName("learner-a"),
            NativeStore.learnerMemoryOwnerIndexKeyName("learner-b"),
        )
    }

    @Test fun blankIdentityCannotCreateMemoryKeysOrIndexes() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            NativeStore.learnerMemoryContextKeyName("", "Mathematics", "Algebra")
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            NativeStore.learnerMemoryOwnerIndexKeyName(" ")
        }
    }
}
