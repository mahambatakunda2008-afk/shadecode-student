package com.shadecode.student

/**
 * Word-level language evidence supplied by an ASR/alignment engine.
 * The detector deliberately does not infer language from a hand-written
 * slang dictionary: modern vocabulary changes quickly and overlaps languages.
 */
internal data class ShadecodeSpeechTokenEvidence(
    val surface: String,
    val whitespaceAfter: String = " ",
    val startMs: Long,
    val endMs: Long,
    val hypotheses: List<ShadecodeLanguageHypothesis>,
    val style: ShadecodeSpeechStyle = ShadecodeSpeechStyle(),
) {
    init {
        require(surface.isNotBlank())
        require(whitespaceAfter.all(Char::isWhitespace))
        require(startMs >= 0L && endMs >= startMs)
    }
}

internal data class ShadecodeSpeechLanguageSegment(
    val language: ShadecodeSpeechLanguage,
    val text: String,
    val startMs: Long,
    val endMs: Long,
    val confidence: Float?,
    val isUncertain: Boolean,
    val style: ShadecodeSpeechStyle,
)

internal data class ShadecodeCodeSwitchAnalysis(
    val originalText: String,
    val segments: List<ShadecodeSpeechLanguageSegment>,
    val languageTransitions: Int,
    val containsCodeSwitching: Boolean,
    val hasUncertainSpans: Boolean,
)

/**
 * Groups adjacent recognizer-labelled tokens. It preserves every surface form
 * and whitespace exactly; unknown or ambiguous tokens remain explicit spans.
 */
internal object ShadecodeSpeechCodeSwitchDetector {
    fun analyze(tokens: List<ShadecodeSpeechTokenEvidence>): ShadecodeCodeSwitchAnalysis {
        require(tokens.zipWithNext().all { (a, b) -> b.startMs >= a.startMs }) {
            "Speech tokens must be ordered by start time."
        }

        val classified = tokens.map { token ->
            token to ShadecodeSpeechLanguageRouter.route(token.hypotheses)
        }
        val groups = mutableListOf<MutableList<Pair<ShadecodeSpeechTokenEvidence, ShadecodeSpeechRoutingDecision>>>()

        classified.forEach { item ->
            val previous = groups.lastOrNull()?.lastOrNull()
            val sameResolvedLanguage = previous != null &&
                !previous.second.isUncertain &&
                !item.second.isUncertain &&
                previous.second.language == item.second.language
            if (sameResolvedLanguage) {
                groups.last().add(item)
            } else {
                groups.add(mutableListOf(item))
            }
        }

        val segments = groups.map { group ->
            val first = group.first()
            val last = group.last()
            val decision = first.second
            ShadecodeSpeechLanguageSegment(
                language = decision.language,
                text = group.joinToString(separator = "") { (token, _) -> token.surface + token.whitespaceAfter }.trimEnd(),
                startMs = first.first.startMs,
                endMs = last.first.endMs,
                confidence = group.mapNotNull { it.second.confidence }.minOrNull(),
                isUncertain = group.any { it.second.isUncertain },
                style = group.firstOrNull { it.first.style != ShadecodeSpeechStyle() }?.first?.style
                    ?: ShadecodeSpeechStyle(),
            )
        }

        val resolvedLanguages = segments.filterNot { it.isUncertain }.map { it.language }
        val transitions = resolvedLanguages.zipWithNext().count { (a, b) -> a != b }
        return ShadecodeCodeSwitchAnalysis(
            originalText = tokens.joinToString(separator = "") { it.surface + it.whitespaceAfter }.trimEnd(),
            segments = segments,
            languageTransitions = transitions,
            containsCodeSwitching = transitions > 0,
            hasUncertainSpans = segments.any { it.isUncertain },
        )
    }
}
