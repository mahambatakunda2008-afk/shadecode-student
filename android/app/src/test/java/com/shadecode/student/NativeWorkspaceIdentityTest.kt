package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeWorkspaceIdentityTest {
    @Test fun createsValidDistinctWorkspaceIds() {
        val first = NativeWorkspaceIdentity.newId()
        val second = NativeWorkspaceIdentity.newId()

        assertTrue(NativeWorkspaceIdentity.isValid(first))
        assertTrue(NativeWorkspaceIdentity.isValid(second))
        assertFalse(first == second)
    }

    @Test fun rejectsAccountDeviceAndMalformedIds() {
        assertFalse(NativeWorkspaceIdentity.isValid("user-123"))
        assertFalse(NativeWorkspaceIdentity.isValid("device:123"))
        assertFalse(NativeWorkspaceIdentity.isValid("workspace:not-a-uuid"))
        assertFalse(NativeWorkspaceIdentity.isValid(""))
    }

    @Test fun normalizesLabelsAndUsesSafeFallback() {
        assertEquals("Learner workspace", NativeWorkspaceIdentity.normalizeLabel("   "))
        assertEquals("My learner workspace", NativeWorkspaceIdentity.normalizeLabel(" My   learner   workspace "))
        assertTrue(NativeWorkspaceIdentity.normalizeLabel("x".repeat(100)).length <= 64)
    }
}
