package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeDatabaseIsolationTest {
    @Test fun databaseFileIsStableForTheSameAccount() {
        val first = NativeDatabase.databaseName("learner-a")
        val second = NativeDatabase.databaseName("learner-a")

        assertEquals(first, second)
        assertTrue(first.startsWith("shadecode_student_"))
        assertTrue(first.endsWith(".db"))
        assertTrue(NativeDatabase.accountStorageKey("learner-a").matches(Regex("[a-f0-9]{64}")))
    }

    @Test fun differentAccountsReceiveDifferentDatabaseFiles() {
        val first = NativeDatabase.databaseName("learner-a")
        val second = NativeDatabase.databaseName("learner-b")

        assertNotEquals(first, second)
        assertNotEquals(
            NativeDatabase.accountStorageKey("learner-a"),
            NativeDatabase.accountStorageKey("learner-b"),
        )
    }

    @Test fun databaseFileNameDoesNotExposeAccountIdentifier() {
        val accountId = "private-user-id-12345"
        val name = NativeDatabase.databaseName(accountId)

        assertFalse(name.contains(accountId))
        assertFalse(name.contains("private-user-id"))
        assertFalse(NativeDatabase.accountStorageKey(accountId).contains(accountId))
    }

    @Test fun blankAccountCannotOpenSharedLocalDatabase() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            NativeDatabase.databaseName(" ")
        }
    }

    @Test fun accountPreferenceMatcherUsesExactDelimitedOwner() {
        assertTrue(isNativeAccountPreferenceKey("cached_profile_learner-a", "learner-a"))
        assertTrue(isNativeAccountPreferenceKey("learner_subject_name_learner-a_math", "learner-a"))
        assertFalse(isNativeAccountPreferenceKey("cached_profile_learner-ab", "learner-a"))
        assertFalse(isNativeAccountPreferenceKey("cached_profile_learner-a", ""))
    }
}
