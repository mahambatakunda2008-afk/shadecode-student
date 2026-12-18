package com.shadecode.student

/**
 * A reviewed, language-specific pronunciation hint for an embedded speech engine.
 *
 * engineForm is an orthographic reading hint, not IPA. It is applied only to an
 * exact token match with a release-approved annotation and cleared provenance.
 * Original transcript text is never changed.
 */
internal data class ShadecodeSpeechPronunciationEntry(
    val entryId: String,
    val writtenForm: String,
    val engineForm: String,
    val language: ShadecodeSpeechLanguage,
    val regionTags: Set<String> = emptySet(),
    val register: ShadecodeSpeechRegister = ShadecodeSpeechRegister.UNKNOWN,
    val review: ShadecodeSpeechKnowledgeReview,
    val provenance: ShadecodeSpeechAnnotationProvenance?,
) {
    init {
        require(entryId.isNotBlank() && entryId.length <= 96)
        require(writtenForm.isNotBlank() && writtenForm.length <= 160)
        require(engineForm.isNotBlank() && engineForm.length <= 160)
        require(language != ShadecodeSpeechLanguage.UNKNOWN)
        require(regionTags.size <= 12)
        require(regionTags.all { it.isNotBlank() && it.length <= 48 })
    }

    val releaseEligible: Boolean
        get() = review == ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE &&
            provenance?.releaseEligible == true
}

internal data class ShadecodeSpeechPronunciationResult(
    val originalText: String,
    val engineText: String,
    val appliedEntryIds: List<String>,
    val unmatchedWordCount: Int,
) {
    val changedForPronunciation: Boolean
        get() = originalText != engineText
}

/**
 * Produces a separate engine-facing reading while retaining the source text.
 * It deliberately handles exact single-token entries only: no guessed
 * transliteration, slang expansion, or automatic rewriting of code-switches.
 */
internal object ShadecodeSpeechPronunciation {
    private val tokenPattern = Regex("[\\p{L}\\p{M}\\p{N}]+|[^\\p{L}\\p{M}\\p{N}]+")
    private val wordPattern = Regex("[\\p{L}\\p{M}\\p{N}]+")

    private fun preserveTokenCase(source: String, replacement: String): String = when {
        source.all { !it.isLetter() || it.isUpperCase() } -> replacement.uppercase(java.util.Locale.ROOT)
        source.firstOrNull()?.isUpperCase() == true -> replacement.replaceFirstChar { it.uppercaseChar() }
        else -> replacement
    }

    fun prepare(
        originalText: String,
        entries: List<ShadecodeSpeechPronunciationEntry>,
        language: ShadecodeSpeechLanguage,
        style: ShadecodeSpeechStyle = ShadecodeSpeechStyle(),
    ): ShadecodeSpeechPronunciationResult {
        if (originalText.isEmpty()) {
            return ShadecodeSpeechPronunciationResult(originalText, originalText, emptyList(), 0)
        }

        val approved = entries.filter { entry ->
            entry.releaseEligible &&
                entry.language == language &&
                (entry.regionTags.isEmpty() || style.regionHint != null &&
                    entry.regionTags.any { it.equals(style.regionHint, ignoreCase = true) }) &&
                (entry.register == ShadecodeSpeechRegister.UNKNOWN ||
                    style.register != ShadecodeSpeechRegister.UNKNOWN &&
                    entry.register == style.register)
        }.groupBy { it.writtenForm.normalizedSpeechKey() }

        val appliedIds = linkedSetOf<String>()
        var unmatched = 0
        val rendered = tokenPattern.findAll(originalText).joinToString(separator = "") { match ->
            val token = match.value
            if (!wordPattern.matches(token)) {
                token
            } else {
                val candidates = approved[token.normalizedSpeechKey()].orEmpty()
                val forms = candidates.map { it.engineForm }.distinct()
                when {
                    forms.size == 1 -> {
                        candidates.filter { it.engineForm == forms.single() }
                            .forEach { appliedIds += it.entryId }
                        preserveTokenCase(token, forms.single())
                    }
                    else -> {
                        unmatched += 1
                        token
                    }
                }
            }
        }

        return ShadecodeSpeechPronunciationResult(
            originalText = originalText,
            engineText = rendered,
            appliedEntryIds = appliedIds.toList(),
            unmatchedWordCount = unmatched,
        )
    }
}
