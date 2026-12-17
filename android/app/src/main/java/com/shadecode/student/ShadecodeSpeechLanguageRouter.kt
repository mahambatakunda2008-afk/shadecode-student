package com.shadecode.student

/**
 * Language routing policy for Shadecode Speech.
 *
 * This layer does not pretend a small keyword list can identify Shona or slang.
 * It consumes hypotheses from a future ASR/language-identification engine,
 * preserves uncertainty, and carries register metadata independently from
 * language identity. Modern/urban speech and code-switching are first-class.
 */
internal enum class ShadecodeSpeechLanguage(val tag: String) {
    ENGLISH_ZIMBABWE("en-ZW"),
    SHONA("sn"),
    NDEBELE("nd"),
    NDAU("ndc"),
    TONGA("toi"),
    KALANGA("kck"),
    UNKNOWN("und"),
}

internal enum class ShadecodeSpeechRegister {
    FORMAL,
    CONVERSATIONAL,
    URBAN,
    YOUTH_SLANG,
    ACADEMIC,
    UNKNOWN,
}

internal data class ShadecodeLanguageHypothesis(
    val language: ShadecodeSpeechLanguage,
    val confidence: Float,
) {
    init {
        require(confidence in 0f..1f) { "Language confidence must be between zero and one." }
    }
}

internal data class ShadecodeSpeechRoutingDecision(
    val language: ShadecodeSpeechLanguage,
    val confidence: Float?,
    val isUncertain: Boolean,
    val alternatives: List<ShadecodeLanguageHypothesis>,
)

/** A recognizer may return several hypotheses; ties and weak evidence stay unresolved. */
internal object ShadecodeSpeechLanguageRouter {
    const val MIN_CONFIDENCE = 0.70f
    const val MIN_LEAD = 0.12f

    fun route(hypotheses: List<ShadecodeLanguageHypothesis>): ShadecodeSpeechRoutingDecision {
        val ranked = hypotheses
            .filter { it.language != ShadecodeSpeechLanguage.UNKNOWN }
            .groupBy { it.language }
            .map { (language, entries) -> ShadecodeLanguageHypothesis(language, entries.maxOf { it.confidence }) }
            .sortedByDescending { it.confidence }

        val best = ranked.firstOrNull()
            ?: return uncertain(emptyList())

        val runnerUp = ranked.getOrNull(1)
        val decisive = best.confidence >= MIN_CONFIDENCE &&
            (runnerUp == null || best.confidence - runnerUp.confidence >= MIN_LEAD)

        return if (decisive) {
            ShadecodeSpeechRoutingDecision(
                language = best.language,
                confidence = best.confidence,
                isUncertain = false,
                alternatives = ranked.drop(1),
            )
        } else {
            uncertain(ranked)
        }
    }

    private fun uncertain(ranked: List<ShadecodeLanguageHypothesis>) =
        ShadecodeSpeechRoutingDecision(
            language = ShadecodeSpeechLanguage.UNKNOWN,
            confidence = ranked.firstOrNull()?.confidence,
            isUncertain = true,
            alternatives = ranked,
        )
}

/**
 * A phrase can be Shona in an urban/conversational register and contain English
 * spans. Register is descriptive metadata, not a reason to rewrite the words.
 */
internal data class ShadecodeSpeechStyle(
    val register: ShadecodeSpeechRegister = ShadecodeSpeechRegister.UNKNOWN,
    val regionHint: String? = null,
    val notes: String? = null,
) {
    init {
        require(regionHint == null || regionHint.length <= 64)
        require(notes == null || notes.length <= 240)
    }
}
