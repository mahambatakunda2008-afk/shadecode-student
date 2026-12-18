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

/**
 * Catalogue-aware entry point. Draft and merely reviewed annotations never
 * reach the synthesis preparation layer.
 */
internal fun prepareShadecodeSpeechSynthesisFromCatalog(
    originalText: String,
    language: ShadecodeSpeechLanguage,
    catalog: ShadecodeSpeechPronunciationCatalog,
    style: ShadecodeSpeechStyle = ShadecodeSpeechStyle(),
    maxChunkLength: Int = 220,
): ShadecodeSpeechSynthesisPreparation = prepareShadecodeSpeechSynthesis(
    originalText = originalText,
    language = language,
    entries = catalog.releaseEntries,
    style = style,
    maxChunkLength = maxChunkLength,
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


/**
 * Prepares transcript tokens using only decisive word-level language evidence.
 * Uncertain and differently labelled spans are copied byte-for-byte at the
 * Kotlin String level. Whitespace is carried by each token, not reconstructed.
 */
/**
 * Catalogue-aware code-switch entry point. The same release filter is applied
 * before any token-level language decision can select a pronunciation hint.
 */
internal fun prepareShadecodeSpeechSynthesisFromTokensAndCatalog(
    originalText: String,
    tokens: List<ShadecodeSpeechTokenEvidence>,
    catalog: ShadecodeSpeechPronunciationCatalog,
    maxChunkLength: Int = 220,
): ShadecodeSpeechSynthesisPreparation = prepareShadecodeSpeechSynthesisFromTokens(
    originalText = originalText,
    tokens = tokens,
    entries = catalog.releaseEntries,
    maxChunkLength = maxChunkLength,
)

internal fun prepareShadecodeSpeechSynthesisFromTokens(
    originalText: String,
    tokens: List<ShadecodeSpeechTokenEvidence>,
    entries: List<ShadecodeSpeechPronunciationEntry> = emptyList(),
    maxChunkLength: Int = 220,
): ShadecodeSpeechSynthesisPreparation {
    require(tokens.joinToString(separator = "") { it.surface + it.whitespaceAfter } == originalText) {
        "Speech token evidence must cover the original text exactly."
    }
    // Also validates ordering and the same confidence/ambiguity policy used by
    // transcript interpretation.
    ShadecodeSpeechCodeSwitchDetector.analyze(tokens)

    val appliedIds = linkedSetOf<String>()
    var unmatched = 0
    val engineText = buildString {
        tokens.forEach { token ->
            val decision = ShadecodeSpeechLanguageRouter.route(token.hypotheses)
            val replacement = if (decision.isUncertain ||
                decision.language == ShadecodeSpeechLanguage.UNKNOWN
            ) {
                token.surface
            } else {
                val result = ShadecodeSpeechPronunciation.prepare(
                    originalText = token.surface,
                    entries = entries,
                    language = decision.language,
                    style = token.style,
                )
                appliedIds += result.appliedEntryIds
                unmatched += result.unmatchedWordCount
                result.engineText
            }
            append(replacement)
            append(token.whitespaceAfter)
        }
    }

    return ShadecodeSpeechSynthesisPreparation(
        originalText = originalText,
        engineText = engineText,
        chunks = prepareNativeSpeechText(
            title = "",
            content = engineText,
            maxChunkLength = maxChunkLength,
        ),
        appliedPronunciationEntryIds = appliedIds.toList(),
        unmatchedWordCount = unmatched,
    )
}
