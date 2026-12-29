package com.shadecode.student

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeCortexExecutionPolicyTest {
    @Test
    fun autoAllowsLocalAndCloudFallback() {
        val permission = NativeExecutionPolicy.permissions(NativeExecutionMode.AUTO)
        assertTrue(permission.mayUseLocal)
        assertTrue(permission.mayUseCloud)
    }

    @Test
    fun localOnlyNeverAllowsCloudFallback() {
        val permission = NativeExecutionPolicy.permissions(NativeExecutionMode.LOCAL_ONLY)
        assertTrue(permission.mayUseLocal)
        assertFalse(permission.mayUseCloud)
    }

    @Test
    fun cloudOnlyNeverRunsOnDeviceModels() {
        val permission = NativeExecutionPolicy.permissions(NativeExecutionMode.CLOUD_ONLY)
        assertFalse(permission.mayUseLocal)
        assertTrue(permission.mayUseCloud)
    }
}
