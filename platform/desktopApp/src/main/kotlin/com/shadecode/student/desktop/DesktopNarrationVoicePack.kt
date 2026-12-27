package com.shadecode.student.desktop

import java.nio.file.Path

/**
 * Metadata for a locally installed VITS voice pack.
 *
 * The repository that creates this value is responsible for verifying the
 * pack's checksum, provenance, redistribution rights and any required user
 * licence acceptance before exposing it to the engine.
 */
internal data class DesktopNarrationVoicePack(
    val id: String,
    val languageTag: String,
    val modelFileName: String,
    val tokensFileName: String,
    val lexiconFileName: String,
    val sampleRateHz: Int,
    val speakerId: Int = 0,
) {
    init {
        require(id.matches(VOICE_PACK_ID)) { "Voice-pack identity is invalid." }
        require(languageTag.matches(LANGUAGE_TAG)) { "Voice-pack language tag is invalid." }
        require(isSafeFileName(modelFileName)) { "Voice-pack model filename is invalid." }
        require(isSafeFileName(tokensFileName)) { "Voice-pack tokens filename is invalid." }
        require(isSafeFileName(lexiconFileName)) { "Voice-pack lexicon filename is invalid." }
        require(sampleRateHz in MIN_SAMPLE_RATE_HZ..MAX_SAMPLE_RATE_HZ) {
            "Voice-pack sample rate is outside the supported range."
        }
        require(speakerId >= 0) { "Voice-pack speaker ID cannot be negative." }
    }

    private companion object {
        val VOICE_PACK_ID = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")
        val LANGUAGE_TAG = Regex("^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
        const val MIN_SAMPLE_RATE_HZ = 8_000
        const val MAX_SAMPLE_RATE_HZ = 48_000

        fun isSafeFileName(value: String): Boolean =
            value.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")) &&
                value != "." &&
                value != ".." &&
                Path.of(value).fileName.toString() == value
    }
}
