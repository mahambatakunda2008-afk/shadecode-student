package com.shadecode.student

/**
 * A transcript span keeps what the recognizer heard separate from any
 * optional display/teaching normalization. Language labels are hypotheses,
 * never destructive rewrites of the original words.
 */
internal data class ShadecodeAudioSpan(
    val text: String,
    val startMs: Long,
    val endMs: Long,
    val languageTag: String?,
    val confidence: Float?,
    val normalizedText: String? = null,
    val speechStyle: ShadecodeSpeechStyle = ShadecodeSpeechStyle(),
) {
    init {
        require(text.isNotBlank()) { "Transcript span text must not be blank." }
        require(startMs >= 0L) { "Transcript start must not be negative." }
        require(endMs >= startMs) { "Transcript end must not precede its start." }
        require(confidence == null || confidence in 0f..1f) {
            "Confidence must be between zero and one."
        }
        require(languageTag == null || languageTag.matches(Regex("[a-z]{2,3}(-[A-Za-z0-9]{2,8})*"))) {
            "Language tags must use a bounded BCP-47-like form."
        }
    }
}

internal enum class ShadecodeTranscriptMode {
    VERBATIM,
    READABLE_CAPTIONS,
    EDUCATIONAL_NORMALIZATION,
}

internal data class ShadecodeAudioTranscript(
    val spans: List<ShadecodeAudioSpan>,
    val mode: ShadecodeTranscriptMode = ShadecodeTranscriptMode.VERBATIM,
) {
    init {
        require(spans.zipWithNext().all { (a, b) -> b.startMs >= a.startMs }) {
            "Transcript spans must be ordered by start time."
        }
    }

    /** Original recognition text is always retained, regardless of display mode. */
    val verbatimText: String
        get() = spans.joinToString(separator = " ") { it.text }

    /** Normalization is opt-in and falls back to the original span text. */
    val displayText: String
        get() = spans.joinToString(separator = " ") {
            if (mode == ShadecodeTranscriptMode.EDUCATIONAL_NORMALIZATION) {
                it.normalizedText?.takeIf(String::isNotBlank) ?: it.text
            } else {
                it.text
            }
        }

    val hasUncertainLanguage: Boolean
        get() = spans.any { it.languageTag == null || (it.confidence != null && it.confidence < 0.55f) }
}
