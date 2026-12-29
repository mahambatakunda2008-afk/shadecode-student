package com.shadecode.student

/**
 * Execute the local lane first when permitted, then use cloud only when the
 * selected policy allows it. Kept independent of Android so the actual
 * fallback boundary can be unit-tested with fake providers.
 */
internal suspend fun <T : Any> executeNativeWithPolicy(
    mode: NativeExecutionMode,
    local: suspend () -> T?,
    cloud: suspend () -> T?,
): T? {
    val permission = NativeExecutionPolicy.permissions(mode)
    if (permission.mayUseLocal) {
        local()?.let { return it }
    }
    if (!permission.mayUseCloud) return null
    return cloud()
}
