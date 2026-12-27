package com.shadecode.student.desktop

import kotlinx.coroutines.flow.Flow

/**
 * Explicit no-voice implementation used until a production voice pack passes
 * provenance, rights, compatibility and user-consent checks.
 */
internal object DesktopNarrationUnavailableEngine : DesktopNarrationEngine {
    private val unavailable = DesktopNarrationCapabilities(
        runtimeId = "no-approved-voice-pack",
        offline = false,
        supportedLanguageTags = emptySet(),
        installedVoicePackIds = emptySet(),
    )

    override fun capabilities(): DesktopNarrationCapabilities = unavailable

    override suspend fun synthesize(
        request: DesktopNarrationRequest,
    ): Flow<DesktopNarrationPcmChunk> {
        error("Offline narration is unavailable because no approved voice pack is installed.")
    }
}
