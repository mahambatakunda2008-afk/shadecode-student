package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechKnowledgeTest {
    private fun entry(
        id: String,
        gloss: String,
        context: Set<String> = emptySet(),
        review: ShadecodeSpeechKnowledgeReview = ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE,
    ) = ShadecodeSpeechExpressionEntry(
        entryId = id,
        variants = listOf(
            ShadecodeSpeechExpressionVariant(
                text = "  Mhoroi  ",
                language = ShadecodeSpeechLanguage.SHONA,
                regionTags = setOf("general"),
                register = ShadecodeSpeechRegister.CONVERSATIONAL,
            ),
        ),
        senses = listOf(
            ShadecodeSpeechExpressionSense(
                senseId = "$id-sense",
                gloss = gloss,
                explanation = "Reviewed annotation for test fixture.",
                contextTags = context,
            ),
        ),
        sourceId = "annotation-batch-001",
        annotationVersion = "1.0",
        review = review,
        provenance = if (review == ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE) {
            ShadecodeSpeechAnnotationProvenance(
                sourceReference = "licensed-annotation-batch-001",
                consentBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
                rightsReview = ShadecodeSpeechRightsReview.CLEARED,
                nativeSpeakerReviewerIds = setOf("reviewer-a", "reviewer-b"),
            )
        } else {
            null
        },
    )

    @Test
    fun approvedEntryResolvesNormalizedExpression() {
        val result = ShadecodeSpeechKnowledgeResolver.resolve(
            expression = "mhoroi",
            entries = listOf(entry("greeting", "greeting")),
            regionHint = "general",
            register = ShadecodeSpeechRegister.CONVERSATIONAL,
        )

        assertEquals("greeting", result.bestCandidate?.sense?.gloss)
        assertFalse(result.isAmbiguous)
        assertFalse(result.requiresClarification)
    }

    @Test
    fun unreviewedEntryNeverLeaksIntoNormalResolution() {
        val result = ShadecodeSpeechKnowledgeResolver.resolve(
            expression = "mhoroi",
            entries = listOf(
                entry("draft", "unverified meaning", review = ShadecodeSpeechKnowledgeReview.UNREVIEWED),
            ),
        )

        assertTrue(result.candidates.isEmpty())
        assertNull(result.bestCandidate)
        assertTrue(result.requiresClarification)
    }

    @Test
    fun contextRanksSensesButDoesNotHideAlternativeMeanings() {
        val greeting = entry("greeting", "greeting", context = setOf("arrival"))
        val result = ShadecodeSpeechKnowledgeResolver.resolve(
            expression = "mhoroi",
            entries = listOf(
                greeting,
                entry("other", "another possible sense", context = setOf("conversation")),
            ),
            contextTags = setOf("arrival"),
        )

        assertEquals("greeting", result.candidates.first().sense.gloss)
        assertFalse(result.isAmbiguous)
    }

    @Test
    fun equallySupportedMeaningsRemainAmbiguous() {
        val result = ShadecodeSpeechKnowledgeResolver.resolve(
            expression = "mhoroi",
            entries = listOf(
                entry("one", "meaning one"),
                entry("two", "meaning two"),
            ),
        )

        assertTrue(result.isAmbiguous)
        assertTrue(result.requiresClarification)
        assertNull(result.bestCandidate)
    }

    @Test
    fun regionMismatchAndUnknownExpressionDoNotGuess() {
        val result = ShadecodeSpeechKnowledgeResolver.resolve(
            expression = "mhoroi",
            entries = listOf(entry("greeting", "greeting")),
            regionHint = "different-region",
        )
        val missing = ShadecodeSpeechKnowledgeResolver.resolve("unknown phrase", emptyList())

        assertTrue(result.candidates.isEmpty())
        assertTrue(result.requiresClarification)
        assertTrue(missing.candidates.isEmpty())
    }


    @Test
    fun approvedLabelWithoutProvenanceIsNotReleased() {
        val unverified = entry("missing-proof", "unverified meaning").copy(provenance = null)
        val result = ShadecodeSpeechKnowledgeResolver.resolve("mhoroi", listOf(unverified))

        assertTrue(result.candidates.isEmpty())
        assertTrue(result.requiresClarification)
    }

    @Test
    fun fewerThanTwoNativeSpeakerReviewsBlocksRelease() {
        val insufficient = entry("one-review", "unverified meaning").copy(
            provenance = ShadecodeSpeechAnnotationProvenance(
                sourceReference = "licensed-annotation-batch-002",
                consentBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
                rightsReview = ShadecodeSpeechRightsReview.CLEARED,
                nativeSpeakerReviewerIds = setOf("reviewer-a"),
            ),
        )
        val result = ShadecodeSpeechKnowledgeResolver.resolve("mhoroi", listOf(insufficient))

        assertTrue(result.candidates.isEmpty())
    }

    @Test
    fun unclearedRightsBlocksReleaseEvenWithTwoReviewers() {
        val pendingRights = entry("rights-pending", "unverified meaning").copy(
            provenance = ShadecodeSpeechAnnotationProvenance(
                sourceReference = "source-pending-review",
                consentBasis = ShadecodeSpeechConsentBasis.SPEAKER_CONSENTED,
                rightsReview = ShadecodeSpeechRightsReview.PENDING,
                nativeSpeakerReviewerIds = setOf("reviewer-a", "reviewer-b"),
            ),
        )
        val result = ShadecodeSpeechKnowledgeResolver.resolve("mhoroi", listOf(pendingRights))

        assertTrue(result.candidates.isEmpty())
    }


    @Test
    fun duplicateReviewerAliasesDoNotSatisfyTwoReviewerGate() {
        val duplicateReviewers = entry("duplicate-reviewers", "unverified meaning").copy(
            provenance = ShadecodeSpeechAnnotationProvenance(
                sourceReference = "licensed-annotation-batch-003",
                consentBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
                rightsReview = ShadecodeSpeechRightsReview.CLEARED,
                nativeSpeakerReviewerIds = setOf("reviewer-a", "REVIEWER-A"),
            ),
        )
        val result = ShadecodeSpeechKnowledgeResolver.resolve("mhoroi", listOf(duplicateReviewers))

        assertTrue(result.candidates.isEmpty())
    }

    @Test
    fun normalizedKeyUsesUnicodeCompatibilityAndWhitespace() {
        assertEquals("hello world", "  HELLO   WORLD ".normalizedSpeechKey())
        assertEquals("mhoroi", "ＭＨＯＲＯＩ".normalizedSpeechKey())
    }
}
