package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechPronunciationTest {
    private fun entry(
        id: String = "shona-word",
        written: String = "mwana",
        spoken: String = "mwaana",
        language: ShadecodeSpeechLanguage = ShadecodeSpeechLanguage.SHONA,
        region: Set<String> = setOf("general"),
        register: ShadecodeSpeechRegister = ShadecodeSpeechRegister.CONVERSATIONAL,
        review: ShadecodeSpeechKnowledgeReview = ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE,
        reviewers: Set<String> = setOf("native-a", "native-b"),
    ) = ShadecodeSpeechPronunciationEntry(
        entryId = id,
        writtenForm = written,
        engineForm = spoken,
        language = language,
        regionTags = region,
        register = register,
        review = review,
        provenance = if (review == ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE) {
            ShadecodeSpeechAnnotationProvenance(
                sourceReference = "reviewed-pronunciation-fixture",
                consentBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
                rightsReview = ShadecodeSpeechRightsReview.CLEARED,
                nativeSpeakerReviewerIds = reviewers,
            )
        } else null,
    )

    @Test
    fun exactReviewedShonaEntryCreatesSeparateEngineText() {
        val source = "Mwana ari kuenda kuchikoro."
        val result = ShadecodeSpeechPronunciation.prepare(
            source,
            listOf(entry()),
            ShadecodeSpeechLanguage.SHONA,
            ShadecodeSpeechStyle(register = ShadecodeSpeechRegister.CONVERSATIONAL, regionHint = "general"),
        )

        assertEquals(source, result.originalText)
        assertEquals("Mwaana ari kuenda kuchikoro.", result.engineText)
        assertTrue(result.changedForPronunciation)
        assertEquals(listOf("shona-word"), result.appliedEntryIds)
    }

    @Test
    fun codeSwitchedEnglishWordsRemainUntouchedWithoutTheirOwnEvidence() {
        val source = "Mwana has a science lesson today."
        val result = ShadecodeSpeechPronunciation.prepare(
            source,
            listOf(entry()),
            ShadecodeSpeechLanguage.SHONA,
        )

        assertEquals("Mwaana has a science lesson today.", result.engineText)
        assertEquals(source, result.originalText)
        assertEquals(5, result.unmatchedWordCount)
    }

    @Test
    fun unreviewedOrInsufficientlyReviewedEntryIsIgnored() {
        val draft = entry(review = ShadecodeSpeechKnowledgeReview.UNREVIEWED, reviewers = emptySet())
        val result = ShadecodeSpeechPronunciation.prepare(
            "mwana",
            listOf(draft),
            ShadecodeSpeechLanguage.SHONA,
        )

        assertEquals("mwana", result.engineText)
        assertTrue(result.appliedEntryIds.isEmpty())
    }

    @Test
    fun competingPronunciationHintsRemainUnchanged() {
        val result = ShadecodeSpeechPronunciation.prepare(
            "mwana",
            listOf(entry(id = "one", spoken = "mwaana"), entry(id = "two", spoken = "muana")),
            ShadecodeSpeechLanguage.SHONA,
        )

        assertEquals("mwana", result.engineText)
        assertTrue(result.appliedEntryIds.isEmpty())
        assertEquals(1, result.unmatchedWordCount)
    }

    @Test
    fun languageRegionAndRegisterMustMatch() {
        val result = ShadecodeSpeechPronunciation.prepare(
            "mwana",
            listOf(entry(region = setOf("masvingo"))),
            ShadecodeSpeechLanguage.SHONA,
            ShadecodeSpeechStyle(register = ShadecodeSpeechRegister.URBAN, regionHint = "harare"),
        )

        assertEquals("mwana", result.engineText)
        assertFalse(result.changedForPronunciation)
    }

    @Test
    fun punctuationAndWhitespaceArePreserved() {
        val source = "  mwana,\n  mwana! "
        val result = ShadecodeSpeechPronunciation.prepare(
            source,
            listOf(entry()),
            ShadecodeSpeechLanguage.SHONA,
        )

        assertEquals("  mwaana,\n  mwaana! ", result.engineText)
        assertEquals(source, result.originalText)
    }

    @Test
    fun emptyTextIsStable() {
        val result = ShadecodeSpeechPronunciation.prepare(
            "",
            listOf(entry()),
            ShadecodeSpeechLanguage.SHONA,
        )
        assertEquals("", result.engineText)
        assertTrue(result.appliedEntryIds.isEmpty())
        assertEquals(0, result.unmatchedWordCount)
    }
}
