package com.shadecode.student

import java.text.Normalizer
import java.util.Locale

/**
 * Evidence-backed lexical knowledge for Shadecode Speech.
 *
 * The runtime deliberately ships no guessed Shona slang meanings. Entries are
 * admitted only with a traceable annotation source and review state. A resolver
 * returns candidates and ambiguity instead of forcing one translation.
 */
internal enum class ShadecodeSpeechKnowledgeReview {
    UNREVIEWED,
    NATIVE_SPEAKER_REVIEWED,
    APPROVED_FOR_RELEASE,
}

internal enum class ShadecodeSpeechConsentBasis {
    SPEAKER_CONSENTED,
    PUBLIC_LICENSE,
    TEXT_ONLY,
    UNKNOWN,
}

internal enum class ShadecodeSpeechRightsReview {
    CLEARED,
    RESTRICTED,
    PENDING,
}

/**
 * Minimal, non-identifying provenance required before a phrase can ship.
 * annotator IDs must be pseudonyms, never names or contact details.
 */
internal data class ShadecodeSpeechAnnotationProvenance(
    val sourceReference: String,
    val consentBasis: ShadecodeSpeechConsentBasis,
    val rightsReview: ShadecodeSpeechRightsReview,
    val nativeSpeakerReviewerIds: Set<String>,
) {
    init {
        require(sourceReference.isNotBlank() && sourceReference.length <= 240)
        require(nativeSpeakerReviewerIds.size <= 20)
        require(nativeSpeakerReviewerIds.all { it.isNotBlank() && it.length <= 64 })
    }

    val releaseEligible: Boolean
        get() = consentBasis != ShadecodeSpeechConsentBasis.UNKNOWN &&
            rightsReview == ShadecodeSpeechRightsReview.CLEARED &&
            nativeSpeakerReviewerIds
                .map { it.trim().lowercase(Locale.ROOT) }
                .distinct()
                .size >= 2
}

internal data class ShadecodeSpeechExpressionVariant(
    val text: String,
    val language: ShadecodeSpeechLanguage,
    val regionTags: Set<String> = emptySet(),
    val register: ShadecodeSpeechRegister = ShadecodeSpeechRegister.UNKNOWN,
) {
    init {
        require(text.isNotBlank())
        require(text.length <= 160)
        require(regionTags.size <= 12)
        require(regionTags.all { it.isNotBlank() && it.length <= 48 })
    }
}

internal data class ShadecodeSpeechExpressionSense(
    val senseId: String,
    val gloss: String,
    val explanation: String,
    val contextTags: Set<String> = emptySet(),
    val exampleTranslation: String? = null,
) {
    init {
        require(senseId.isNotBlank() && senseId.length <= 96)
        require(gloss.isNotBlank() && gloss.length <= 160)
        require(explanation.length <= 600)
        require(contextTags.size <= 16)
        require(exampleTranslation == null || exampleTranslation.length <= 240)
    }
}

internal data class ShadecodeSpeechExpressionEntry(
    val entryId: String,
    val variants: List<ShadecodeSpeechExpressionVariant>,
    val senses: List<ShadecodeSpeechExpressionSense>,
    val sourceId: String,
    val annotationVersion: String,
    val review: ShadecodeSpeechKnowledgeReview,
    val provenance: ShadecodeSpeechAnnotationProvenance? = null,
) {
    init {
        require(entryId.isNotBlank() && entryId.length <= 96)
        require(variants.isNotEmpty() && variants.size <= 32)
        require(senses.isNotEmpty() && senses.size <= 12)
        require(sourceId.isNotBlank() && sourceId.length <= 160)
        require(annotationVersion.isNotBlank() && annotationVersion.length <= 48)
        require(variants.map { it.text.normalizedSpeechKey() }.distinct().size == variants.size)
        require(senses.map { it.senseId }.distinct().size == senses.size)
    }
}

internal data class ShadecodeSpeechExpressionCandidate(
    val entryId: String,
    val sense: ShadecodeSpeechExpressionSense,
    val matchedVariant: ShadecodeSpeechExpressionVariant,
    val contextOverlap: Int,
)

internal data class ShadecodeSpeechExpressionResolution(
    val candidates: List<ShadecodeSpeechExpressionCandidate>,
    val isAmbiguous: Boolean,
    val requiresClarification: Boolean,
) {
    val bestCandidate: ShadecodeSpeechExpressionCandidate?
        get() = candidates.firstOrNull()?.takeUnless { isAmbiguous }
}

internal object ShadecodeSpeechKnowledgeResolver {
    /**
     * Only release-approved entries are exposed to normal resolution. Context
     * can rank meanings, but cannot erase a genuine tie.
     */
    fun resolve(
        expression: String,
        entries: List<ShadecodeSpeechExpressionEntry>,
        language: ShadecodeSpeechLanguage? = null,
        contextTags: Set<String> = emptySet(),
        regionHint: String? = null,
        register: ShadecodeSpeechRegister? = null,
    ): ShadecodeSpeechExpressionResolution {
        val key = expression.normalizedSpeechKey()
        if (key.isEmpty()) return unresolved()

        val candidates = entries
            .asSequence()
            .filter {
                it.review == ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE &&
                    it.provenance?.releaseEligible == true
            }
            .flatMap { entry ->
                entry.variants.asSequence()
                    .filter { it.text.normalizedSpeechKey() == key }
                    .filter { language == null || it.language == language }
                    .filter { variant ->
                        regionHint == null || variant.regionTags.isEmpty() ||
                            variant.regionTags.any { it.equals(regionHint, ignoreCase = true) }
                    }
                    .filter { variant ->
                        register == null || variant.register == ShadecodeSpeechRegister.UNKNOWN ||
                            variant.register == register
                    }
                    .flatMap { variant ->
                        entry.senses.asSequence().map { sense ->
                            ShadecodeSpeechExpressionCandidate(
                                entryId = entry.entryId,
                                sense = sense,
                                matchedVariant = variant,
                                contextOverlap = sense.contextTags.count { tag ->
                                    contextTags.any { it.equals(tag, ignoreCase = true) }
                                },
                            )
                        }
                    }
            }
            .sortedWith(
                compareByDescending<ShadecodeSpeechExpressionCandidate> { it.contextOverlap }
                    .thenBy { it.entryId }
                    .thenBy { it.sense.senseId },
            )
            .toList()

        if (candidates.isEmpty()) return unresolved()

        val topScore = candidates.first().contextOverlap
        val top = candidates.filter { it.contextOverlap == topScore }
        val ambiguous = top.map { it.entryId to it.sense.senseId }.distinct().size > 1
        return ShadecodeSpeechExpressionResolution(
            candidates = candidates,
            isAmbiguous = ambiguous,
            requiresClarification = ambiguous || candidates.size > 1 && topScore == 0,
        )
    }

    private fun unresolved() = ShadecodeSpeechExpressionResolution(
        candidates = emptyList(),
        isAmbiguous = false,
        requiresClarification = true,
    )
}

internal fun String.normalizedSpeechKey(): String =
    Normalizer.normalize(this, Normalizer.Form.NFKC)
        .trim()
        .replace(Regex("\\s+"), " ")
        .lowercase(Locale.ROOT)
