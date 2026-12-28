package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeRuntimeCallGuardTest {
    @Test
    fun returnsOperationResultWhenNativeCallSucceeds() {
        var failureReported = false

        val result = guardNativeRuntimeCall(
            fallback = "unavailable",
            onFailure = { failureReported = true },
        ) { "Cortex is ready" }

        assertEquals("Cortex is ready", result)
        assertTrue(!failureReported)
    }

    @Test
    fun returnsSafeFallbackAndReportsRuntimeException() {
        val expected = IllegalStateException("simulated JNI failure")
        var reported: Exception? = null

        val result = guardNativeRuntimeCall(
            fallback = null as String?,
            onFailure = { reported = it },
        ) { throw expected }

        assertEquals(null, result)
        assertSame(expected, reported)
    }

    @Test
    fun doesNotSwallowJvmErrors() {
        val expected = OutOfMemoryError("simulated allocation failure")
        var caught: Throwable? = null

        try {
            guardNativeRuntimeCall(
                fallback = false,
                onFailure = { },
            ) { throw expected }
        } catch (failure: Throwable) {
            caught = failure
        }

        assertSame(expected, caught)
    }
}
