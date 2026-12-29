package com.shadecode.student

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LlamaCppRuntimeLifecycleTest {
    @Test
    fun unloadIsAllowedOnlyWhenAtMostOneRuntimeWrapperIsActive() {
        assertTrue(shouldUnloadSharedNativeRuntime(0))
        assertTrue(shouldUnloadSharedNativeRuntime(1))
        assertFalse(shouldUnloadSharedNativeRuntime(2))
        assertFalse(shouldUnloadSharedNativeRuntime(3))
    }

    @Test
    fun loadedModelIsReusedOnlyWhenTheExactPathMatches() {
        assertTrue(shouldReuseLoadedNativeModel(true, "/models/gemma.gguf", "/models/gemma.gguf"))
        assertFalse(shouldReuseLoadedNativeModel(false, "/models/gemma.gguf", "/models/gemma.gguf"))
        assertFalse(shouldReuseLoadedNativeModel(true, null, "/models/gemma.gguf"))
        assertFalse(shouldReuseLoadedNativeModel(true, "/models/other.gguf", "/models/gemma.gguf"))
    }
}
