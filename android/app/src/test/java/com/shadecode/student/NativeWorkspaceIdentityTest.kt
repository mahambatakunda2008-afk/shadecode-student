package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeWorkspaceIdentityTest {
    @Test fun createsValidDistinctWorkspaceIds() {
        val first = NativeWorkspaceIdentity.newId()
        val second = NativeWorkspaceIdentity.newId()

        assertTrue(NativeWorkspaceIdentity.isValid(first))
        assertTrue(NativeWorkspaceIdentity.isValid(second))
        assertNotEquals(first, second)
    }

    @Test fun rejectsAccountDeviceAndMalformedIds() {
        assertFalse(NativeWorkspaceIdentity.isValid("user-123"))
        assertFalse(NativeWorkspaceIdentity.isValid("device:123"))
        assertFalse(NativeWorkspaceIdentity.isValid("workspace:not-a-uuid"))
        assertFalse(NativeWorkspaceIdentity.isValid(""))
    }

    @Test fun normalizesWorkspaceLabels() {
        assertEquals("Learner workspace", NativeWorkspaceIdentity.normalizeLabel("   "))
        assertEquals("My learner workspace", NativeWorkspaceIdentity.normalizeLabel(" My   learner   workspace "))
        assertEquals(64, NativeWorkspaceIdentity.normalizeLabel("x".repeat(100)).length)
    }

    @Test fun workspaceDatabaseIsNotAnAccountDatabase() {
        val workspaceId = NativeWorkspaceIdentity.newId()
        val workspaceDb = NativeDatabase.workspaceDatabaseName(workspaceId)
        val accountDb = NativeDatabase.databaseName("account-123")

        assertTrue(workspaceDb.startsWith("shadecode_workspace_"))
        assertTrue(workspaceDb.endsWith(".db"))
        assertFalse(workspaceDb == accountDb)
    }

    @Test fun workspaceDatabaseRejectsUnverifiedAccountIds() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            NativeDatabase.workspaceDatabaseName("account-123")
        }
    }
}
