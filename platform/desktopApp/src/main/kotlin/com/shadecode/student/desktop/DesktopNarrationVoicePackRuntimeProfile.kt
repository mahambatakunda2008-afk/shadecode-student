package com.shadecode.student.desktop

import java.nio.file.Path

/**
 * Sherpa runtime parameters that must travel inside the authenticated catalogue
 * release. These values are model-specific and must never be guessed by the app.
 */
internal data class DesktopNarrationVoicePackRuntimeProfile(
    val modelFileName: String,
    val tokensFileName: String,
    val lexiconFileName: String,
    val sampleRateHz: Int,
    val speakerId: Int,
) {
    init {
        require(isSafeFileName(modelFileName)) { "Runtime model filename is invalid." }
        require(isSafeFileName(tokensFileName)) { "Runtime tokens filename is invalid." }
        require(isSafeFileName(lexiconFileName)) { "Runtime lexicon filename is invalid." }
        require(
            modelFileName == VoicePackAsset.MODEL.fileName &&
                tokensFileName == VoicePackAsset.TOKENS.fileName &&
                lexiconFileName == VoicePackAsset.LEXICON.fileName,
        ) { "Runtime filenames must match the verified installer package layout." }
        require(sampleRateHz in 8_000..48_000) { "Runtime sample rate is outside the supported range." }
        require(speakerId >= 0) { "Runtime speaker ID cannot be negative." }
    }

    private fun isSafeFileName(value: String): Boolean =
        value.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")) &&
            value != "." && value != ".." && Path.of(value).fileName.toString() == value
}
