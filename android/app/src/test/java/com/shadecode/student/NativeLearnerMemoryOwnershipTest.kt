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

    @Test fun accountPreferenceCleanupUsesExactAccountBoundaries() {
        assertTrue(NativeStore.accountScopedPreferenceKeyMatches("cached_tasks_learner-a", "learner-a"))
        assertTrue(NativeStore.accountScopedPreferenceKeyMatches("learner_subject_name_learner-a_math", "learner-a"))
        assertTrue(NativeStore.accountScopedPreferenceKeyMatches("learner_memory_owner_index_learner-a", "learner-a"))
        assertNotEquals(
            true,
            NativeStore.accountScopedPreferenceKeyMatches("cached_tasks_learner-ab", "learner-a"),
        )
        assertNotEquals(
            true,
            NativeStore.accountScopedPreferenceKeyMatches("learner_subject_name_learner-ab_math", "learner-a"),
        )
    }

    @Test fun accountPreferenceCleanupRejectsBlankOwners() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            NativeStore.accountScopedPreferenceKeyMatches("cached_tasks_learner-a", "")
        }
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
