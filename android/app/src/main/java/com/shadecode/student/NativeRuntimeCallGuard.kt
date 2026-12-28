package com.shadecode.student

/**
 * Keeps expected JNI/runtime exceptions from escaping into UI and coroutine callers.
 * JVM Errors (including OutOfMemoryError) deliberately remain visible to the process.
 */
internal inline fun <T> guardNativeRuntimeCall(
    fallback: T,
    onFailure: (Exception) -> Unit,
    operation: () -> T,
): T = try {
    operation()
} catch (failure: Exception) {
    onFailure(failure)
    fallback
}
