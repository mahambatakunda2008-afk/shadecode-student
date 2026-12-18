package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechSynthesisPreparationTest {
    private fun approvedShonaEntry() = ShadecodeSpeechPronunciationEntry(
        entryId = "reviewed-mwana",
        writtenForm = "mwana",
        engineForm = "mwaana",
        language = ShadecodeSpeechLanguage.SHONA,
        review = ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE,
        provenance = ShadecodeSpeechAnnotationProvenance(
            sourceReference = "reviewed-test-fixture",
            consentBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
            rightsReview = ShadecodeSpeechRightsReview.CLEARED,
            nativeSpeakerReviewerIds = setOf("reviewer-a", "reviewer-b"),
        ),
    )

    @Test
    fun unknownLanguageNeverAppliesLanguageSpecificPronunciation() {
        val source = "mwana has a lesson."
        val prepared = prepareShadecodeSpeechSynthesis(
            originalText = source,
            language = ShadecodeSpeechLanguage.UNKNOWN,
            entries = listOf(approvedShonaEntry()),
        )

        assertEquals(source, prepared.originalText)
        assertEquals(source, prepared.engineText)
        assertTrue(prepared.appliedPronunciationEntryIds.isEmpty())
        assertEquals(listOf(source), prepared.chunks)
    }

    @Test
    fun explicitLanguageCanUseOnlyApprovedExactPronunciation() {
        val source = "Mwana has a lesson."
        val prepared = prepareShadecodeSpeechSynthesis(
            originalText = source,
            language = ShadecodeSpeechLanguage.SHONA,
            entries = listOf(approvedShonaEntry()),
        )

        assertEquals(source, prepared.originalText)
        assertEquals("Mwaana has a lesson.", prepared.engineText)
        assertEquals(listOf("reviewed-mwana"), prepared.appliedPronunciationEntryIds)
        assertFalse(prepared.chunks.isEmpty())
        assertTrue(prepared.chunks.all { it.length <= 500 })
    }

    @Test
    fun catalogueEntryPointFiltersDraftAnnotationsBeforeSynthesis() {
        val approved = approvedShonaEntry()
        val draft = approved.copy(
            entryId = "draft-mwana",
            engineForm = "mwanna",
            review = ShadecodeSpeechKnowledgeReview.UNREVIEWED,
        )
        val catalog = ShadecodeSpeechPronunciationCatalog(
            version = "1.0.0",
            entries = listOf(approved, draft),
        )

        val result = prepareShadecodeSpeechSynthesisFromCatalog(
            originalText = "mwana",
            language = ShadecodeSpeechLanguage.SHONA,
            catalog = catalog,
        )

        assertEquals("mwaana", result.engineText)
        assertEquals(listOf("reviewed-mwana"), result.appliedPronunciationEntryIds)
    }

    @Test
    fun preparationWithoutEvidencePreservesText() {
        val source = "Tiri studying Biology today."
        val prepared = prepareShadecodeSpeechSynthesis(
            originalText = source,
            language = ShadecodeSpeechLanguage.SHONA,
        )

        assertEquals(source, prepared.engineText)
        assertTrue(prepared.appliedPronunciationEntryIds.isEmpty())
    }

    @Test
    fun tokenEvidenceAppliesShonaHintButLeavesEnglishAndUncertainSpansUntouched() {
        val source = "Mwana has x science."
        val tokens = listOf(
            ShadecodeSpeechTokenEvidence(
                surface = "Mwana",
                whitespaceAfter = " ",
                startMs = 0,
                endMs = 150,
                hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.95f)),
            ),
            ShadecodeSpeechTokenEvidence(
                surface = "has",
                whitespaceAfter = " ",
                startMs = 160,
                endMs = 260,
                hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE, 0.96f)),
            ),
            ShadecodeSpeechTokenEvidence(
                surface = "x",
                whitespaceAfter = " ",
                startMs = 270,
                endMs = 310,
                hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.51f)),
            ),
            ShadecodeSpeechTokenEvidence(
                surface = "science.",
                whitespaceAfter = "",
                startMs = 320,
                endMs = 500,
                hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE, 0.94f)),
            ),
        )

        val result = prepareShadecodeSpeechSynthesisFromTokens(
            originalText = source,
            tokens = tokens,
            entries = listOf(
                ShadecodeSpeechPronunciationEntry(
                    entryId = "mwana-approved",
                    writtenForm = "mwana",
                    engineForm = "mwaana",
                    language = ShadecodeSpeechLanguage.SHONA,
                    review = ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE,
                    provenance = ShadecodeSpeechAnnotationProvenance(
                        sourceReference = "reviewed-fixture",
                        consentBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
                        rightsReview = ShadecodeSpeechRightsReview.CLEARED,
                        nativeSpeakerReviewerIds = setOf("reviewer-a", "reviewer-b"),
                    ),
                ),
            ),
        )

        assertEquals(source, result.originalText)
        assertEquals("Mwaana has x science.", result.engineText)
        assertEquals(listOf("mwana-approved"), result.appliedPronunciationEntryIds)
        assertEquals(2, result.unmatchedWordCount)
    }

    @Test
    fun tokenEvidencePreservesAllWhitespaceAndPunctuationAcrossLanguageChanges() {
        val source = "mwana,  hello!\n  nyika?"
        val tokens = listOf(
            ShadecodeSpeechTokenEvidence(
                surface = "mwana,",
                whitespaceAfter = "  ",
                startMs = 0,
                endMs = 100,
                hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.93f)),
            ),
            ShadecodeSpeechTokenEvidence(
                surface = "hello!",
                whitespaceAfter = "\n  ",
                startMs = 110,
                endMs = 200,
                hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE, 0.94f)),
            ),
            ShadecodeSpeechTokenEvidence(
                surface = "nyika?",
                whitespaceAfter = "",
                startMs = 210,
                endMs = 300,
                hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.92f)),
            ),
        )

        val result = prepareShadecodeSpeechSynthesisFromTokens(source, tokens)
        assertEquals(source, result.engineText)
        assertEquals(source, result.originalText)
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsTokenEvidenceThatDoesNotExactlyCoverOriginalText() {
        prepareShadecodeSpeechSynthesisFromTokens(
            originalText = "mwana hello",
            tokens = listOf(
                ShadecodeSpeechTokenEvidence(
                    surface = "mwana",
                    whitespaceAfter = " ",
                    startMs = 0,
                    endMs = 100,
                    hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.95f)),
                ),
            ),
        )
    }
}
