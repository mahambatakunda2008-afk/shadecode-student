package com.shadecode.student.desktop

import kotlinx.coroutines.flow.Flow

/**
 * Provider-neutral request for app-managed desktop narration.
 *
 * A missing voicePackId means "use the engine's explicitly documented default"
 * only when that default is included in [DesktopNarrationCapabilities].
 */
internal data class DesktopNarrationRequest(
    val text: String,
    val languageTag: String,
    val voicePackId: String? = null,
) {
    init {
        require(text.isNotBlank()) { "Narration text must not be blank." }
        require(text.length <= MAX_TEXT_CHARS) { "Narration text exceeds the desktop request limit." }
        require(languageTag.matches(LANGUAGE_TAG)) { "Narration language must be an explicit BCP-47-style tag." }
        require(voicePackId == null || voicePackId.matches(VOICE_PACK_ID)) {
            "Voice-pack identity contains unsupported characters."
        }
    }

    private companion object {
        const val MAX_TEXT_CHARS = 12_000
        val LANGUAGE_TAG = Regex("^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
        val VOICE_PACK_ID = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")
    }
}

/** Runtime facts exposed to UI without leaking provider-specific types. */
internal data class DesktopNarrationCapabilities(
    val runtimeId: String,
    val offline: Boolean,
    val supportedLanguageTags: Set<String>,
    val installedVoicePackIds: Set<String>,
    /** Explicit default voice pack for languages where callers omit voicePackId. */
    val defaultVoicePackIdsByLanguage: Map<String, String> = emptyMap(),
) {
    init {
        require(runtimeId.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")))
        require(supportedLanguageTags.all { it.matches(Regex("^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$")) })
        require(installedVoicePackIds.all { it.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")) })
        require(defaultVoicePackIdsByLanguage.keys.all { it in supportedLanguageTags }) {
            "Default voice packs can only be declared for supported languages."
        }
        require(defaultVoicePackIdsByLanguage.values.all { it in installedVoicePackIds }) {
            "Every declared default voice pack must be installed."
        }
    }

    fun supports(request: DesktopNarrationRequest): Boolean {
        if (request.languageTag !in supportedLanguageTags) return false
        val voicePackId = request.voicePackId
            ?: defaultVoicePackIdsByLanguage[request.languageTag]
            ?: return false
        return voicePackId in installedVoicePackIds
    }
}

/**
 * One bounded mono PCM16 segment. A provider must emit chunks in ascending
 * sequenceNumber order and mark exactly its final segment with lastChunk=true.
 * The consumer must still validate ordering because streams are external input.
 */
internal data class DesktopNarrationPcmChunk(
    val sequenceNumber: Int,
    val sampleRateHz: Int,
    val samples: ShortArray,
    val lastChunk: Boolean,
) {
    init {
        require(sequenceNumber >= 0) { "Narration chunk sequence cannot be negative." }
        require(sampleRateHz in MIN_SAMPLE_RATE_HZ..MAX_SAMPLE_RATE_HZ) {
            "Narration sample rate is outside the supported range."
        }
        require(
            samples.isNotEmpty() &&
                samples.size.toLong() <= sampleRateHz.toLong() * MAX_CHUNK_DURATION_SECONDS
        ) {
            "Narration PCM chunk is empty or exceeds the five-second bound."
        }
    }

    private companion object {
        const val MIN_SAMPLE_RATE_HZ = 8_000
        const val MAX_SAMPLE_RATE_HZ = 48_000
        const val MAX_CHUNK_DURATION_SECONDS = 5
    }
}

/**
 * Implementations must perform synthesis off the UI thread, honour coroutine
 * cancellation, emit bounded PCM chunks, and never silently use a cloud or
 * operating-system speech fallback. Collecting the Flow owns the session.
 */
internal interface DesktopNarrationEngine {
    fun capabilities(): DesktopNarrationCapabilities

    suspend fun synthesize(request: DesktopNarrationRequest): Flow<DesktopNarrationPcmChunk>
}
