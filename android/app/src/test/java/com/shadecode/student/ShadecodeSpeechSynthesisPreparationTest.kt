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
    fun preparationWithoutEvidencePreservesText() {
        val source = "Tiri studying Biology today."
        val prepared = prepareShadecodeSpeechSynthesis(
            originalText = source,
            language = ShadecodeSpeechLanguage.SHONA,
        )

        assertEquals(source, prepared.engineText)
        assertTrue(prepared.appliedPronunciationEntryIds.isEmpty())
    }
}
