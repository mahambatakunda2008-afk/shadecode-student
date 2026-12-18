package com.shadecode.student

/**
 * Keeps the source text separate from the engine-facing reading and bounded chunks.
 * Language is supplied by an explicit user choice or a trusted segment decision;
 * UNKNOWN never activates language-specific pronunciation hints.
 */
internal data class ShadecodeSpeechSynthesisPreparation(
    val originalText: String,
    val engineText: String,
    val chunks: List<String>,
    val appliedPronunciationEntryIds: List<String>,
    val unmatchedWordCount: Int,
)

internal fun prepareShadecodeSpeechSynthesis(
    originalText: String,
    language: ShadecodeSpeechLanguage,
    entries: List<ShadecodeSpeechPronunciationEntry> = emptyList(),
    style: ShadecodeSpeechStyle = ShadecodeSpeechStyle(),
    maxChunkLength: Int = 220,
): ShadecodeSpeechSynthesisPreparation {
    val pronunciation = if (language == ShadecodeSpeechLanguage.UNKNOWN) {
        ShadecodeSpeechPronunciationResult(originalText, originalText, emptyList(), 0)
    } else {
        ShadecodeSpeechPronunciation.prepare(originalText, entries, language, style)
    }
    return ShadecodeSpeechSynthesisPreparation(
        originalText = originalText,
        engineText = pronunciation.engineText,
        chunks = prepareNativeSpeechText(
            title = "",
            content = pronunciation.engineText,
            maxChunkLength = maxChunkLength,
        ),
        appliedPronunciationEntryIds = pronunciation.appliedEntryIds,
        unmatchedWordCount = pronunciation.unmatchedWordCount,
    )
}
