package com.shadecode.student

/**
 * Connects ASR language segmentation to the reviewed expression knowledge.
 * Original transcript text is never replaced by a gloss or normalized phrase.
 */
internal data class ShadecodeSpeechInterpretedSegment(
    val source: ShadecodeSpeechLanguageSegment,
    val expression: ShadecodeSpeechExpressionResolution,
)

internal data class ShadecodeSpeechTranscriptInterpretation(
    val originalText: String,
    val segments: List<ShadecodeSpeechInterpretedSegment>,
    val hasUncertainLanguage: Boolean,
    val requiresClarification: Boolean,
)

internal object ShadecodeSpeechTranscriptInterpreter {
    fun interpret(
        analysis: ShadecodeCodeSwitchAnalysis,
        entries: List<ShadecodeSpeechExpressionEntry>,
        contextTags: Set<String> = emptySet(),
    ): ShadecodeSpeechTranscriptInterpretation {
        val interpreted = analysis.segments.map { segment ->
            val resolution = if (segment.isUncertain || segment.language == ShadecodeSpeechLanguage.UNKNOWN) {
                ShadecodeSpeechExpressionResolution(
                    candidates = emptyList(),
                    isAmbiguous = false,
                    requiresClarification = true,
                )
            } else {
                ShadecodeSpeechKnowledgeResolver.resolve(
                    expression = segment.text,
                    entries = entries,
                    language = segment.language,
                    contextTags = contextTags,
                    regionHint = segment.style.regionHint,
                    register = segment.style.register.takeUnless {
                        it == ShadecodeSpeechRegister.UNKNOWN
                    },
                )
            }
            ShadecodeSpeechInterpretedSegment(segment, resolution)
        }

        return ShadecodeSpeechTranscriptInterpretation(
            originalText = analysis.originalText,
            segments = interpreted,
            hasUncertainLanguage = analysis.hasUncertainSpans,
            requiresClarification = interpreted.any { it.expression.requiresClarification },
        )
    }
}
