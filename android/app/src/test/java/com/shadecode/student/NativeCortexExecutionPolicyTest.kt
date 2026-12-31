package com.shadecode.student

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.assertFalse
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
    fun warmupRespectsTheSelectedExecutionLane() {
        assertTrue(NativeExecutionPolicy.mayWarmLocalModel(NativeExecutionMode.AUTO))
        assertTrue(NativeExecutionPolicy.mayWarmLocalModel(NativeExecutionMode.LOCAL_ONLY))
        assertFalse(NativeExecutionPolicy.mayWarmLocalModel(NativeExecutionMode.CLOUD_ONLY))
    }

    @Test
    fun cloudOnlyNeverRunsOnDeviceModels() {
        val permission = NativeExecutionPolicy.permissions(NativeExecutionMode.CLOUD_ONLY)
        assertFalse(permission.mayUseLocal)
        assertTrue(permission.mayUseCloud)
    }

    @Test
    fun localOnlyRunsLocalAndNeverCallsCloudWhenLocalFails() = runBlocking {
        var localCalls = 0
        var cloudCalls = 0

        val result = executeNativeWithPolicy(
            NativeExecutionMode.LOCAL_ONLY,
            local = { localCalls++; null },
            cloud = { cloudCalls++; "cloud" },
        )

        assertNull(result)
        assertEquals(1, localCalls)
        assertEquals(0, cloudCalls)
    }

    @Test
    fun cloudOnlySkipsLocalAndCallsCloud() = runBlocking {
        var localCalls = 0
        var cloudCalls = 0

        val result = executeNativeWithPolicy(
            NativeExecutionMode.CLOUD_ONLY,
            local = { localCalls++; "local" },
            cloud = { cloudCalls++; "cloud" },
        )

        assertEquals("cloud", result)
        assertEquals(0, localCalls)
        assertEquals(1, cloudCalls)
    }

    @Test
    fun automaticModeFallsBackToCloudAfterLocalFailure() = runBlocking {
        var localCalls = 0
        var cloudCalls = 0

        val result = executeNativeWithPolicy(
            NativeExecutionMode.AUTO,
            local = { localCalls++; null },
            cloud = { cloudCalls++; "cloud" },
        )

        assertEquals("cloud", result)
        assertEquals(1, localCalls)
        assertEquals(1, cloudCalls)
    }

    @Test
    fun automaticModeReturnsLocalResultWithoutCallingCloud() = runBlocking {
        var cloudCalls = 0

        val result = executeNativeWithPolicy(
            NativeExecutionMode.AUTO,
            local = { "local" },
            cloud = { cloudCalls++; "cloud" },
        )

        assertEquals("local", result)
        assertEquals(0, cloudCalls)
    }
}
