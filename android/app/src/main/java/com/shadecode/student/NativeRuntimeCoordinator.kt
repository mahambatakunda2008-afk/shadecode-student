package com.shadecode.student

/**
 * Serializes access to llama.cpp's process-wide native state and tracks wrappers
 * that may still be using it. Production JNI calls and lifecycle cleanup share
 * this same monitor, so final release cannot race an in-flight generation.
 */
internal class NativeRuntimeCoordinator {
    private val lock = Any()
    private var activeWrappers = 0
    private var loadedModelPath: String? = null

    fun acquire() = synchronized(lock) {
        activeWrappers++
    }

    fun <T> withLock(action: () -> T): T = synchronized(lock, action)

    /**
     * Checks cancellation/closure only after acquiring the native gate. A
     * coroutine cancelled while waiting therefore never starts JNI work.
     * Active inference has a separate request-scoped cancellation signal; this
     * gate still serializes all access to the process-wide native runtime.
     */
    fun <T> withLockIf(shouldProceed: () -> Boolean, action: () -> T): T? =
        synchronized(lock) {
            if (!shouldProceed()) null else action()
        }

    fun release(onFinalRelease: () -> Unit) = synchronized(lock) {
        if (activeWrappers > 0) activeWrappers--
        if (activeWrappers == 0) {
            try {
                onFinalRelease()
            } finally {
                loadedModelPath = null
            }
        }
    }

    fun shouldUnloadSharedRuntime(): Boolean = synchronized(lock) {
        activeWrappers <= 1
    }

    fun shouldReuseLoadedModel(isLoaded: Boolean, requestedPath: String): Boolean =
        synchronized(lock) {
            isLoaded && loadedModelPath == requestedPath
        }

    fun markModelLoaded(path: String) = synchronized(lock) {
        loadedModelPath = path
    }

    fun clearLoadedModel() = synchronized(lock) {
        loadedModelPath = null
    }

    fun activeWrapperCount(): Int = synchronized(lock) {
        activeWrappers
    }
}
