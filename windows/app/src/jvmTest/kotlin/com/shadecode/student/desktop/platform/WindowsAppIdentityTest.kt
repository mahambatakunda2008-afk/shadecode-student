package com.shadecode.student.desktop.platform

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class WindowsAppIdentityTest {
    @Test
    fun exposesStableReverseDomainApplicationId() {
        assertEquals("com.shadecode.student.desktop", WindowsAppIdentity.APP_USER_MODEL_ID)
        assertTrue(WindowsAppIdentity.APP_USER_MODEL_ID.length <= 128)
    }
}
