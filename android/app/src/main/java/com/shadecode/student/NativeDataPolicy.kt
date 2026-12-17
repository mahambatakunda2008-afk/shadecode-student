package com.shadecode.student

enum class NativeMediaMode {
    OFFLINE_TEXT,
    TEXT_AND_VECTOR,
    TEXT_AND_AUDIO,
    VIDEO_ON_EXPLICIT_REQUEST,
}

data class NativeConnectionProfile(
    val connected: Boolean,
    val metered: Boolean,
    val dataSaverEnabled: Boolean = false,
    val downstreamKbps: Int? = null,
    val userAllowsMeteredBulkDownloads: Boolean = false,
)

/** Pure, testable data-cost decisions shared by native sync and media features. */
object NativeDataPolicy {
    fun maySyncEssentialChanges(connection: NativeConnectionProfile): Boolean =
        connection.connected

    fun mayPrefetchLearningContent(connection: NativeConnectionProfile): Boolean =
        connection.connected && !connection.metered && !connection.dataSaverEnabled

    fun mayDownloadLargeContent(connection: NativeConnectionProfile): Boolean =
        connection.connected &&
            (!connection.metered || connection.userAllowsMeteredBulkDownloads) &&
            !connection.dataSaverEnabled

    /** Video is never started automatically, even on fast unmetered connections. */
    fun preferredMediaMode(connection: NativeConnectionProfile): NativeMediaMode {
        if (!connection.connected) return NativeMediaMode.OFFLINE_TEXT
        if (connection.dataSaverEnabled || connection.metered) return NativeMediaMode.TEXT_AND_VECTOR
        val bandwidth = connection.downstreamKbps ?: return NativeMediaMode.TEXT_AND_VECTOR
        return when {
            bandwidth < 96 -> NativeMediaMode.TEXT_AND_VECTOR
            bandwidth < 512 -> NativeMediaMode.TEXT_AND_AUDIO
            else -> NativeMediaMode.VIDEO_ON_EXPLICIT_REQUEST
        }
    }
}
