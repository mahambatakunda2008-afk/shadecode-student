package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechPronunciationReviewWorkflowTest {
    private fun draft() = ShadecodeSpeechPronunciationContribution(
        contributionId = "contrib-mwana-001",
        contributorPseudonym = "speaker-17",
        writtenForm = "mwana",
        proposedEngineForm = "mwaana",
        language = ShadecodeSpeechLanguage.SHONA,
        regionTags = setOf("ZW"),
        register = ShadecodeSpeechRegister.CONVERSATIONAL,
        sourceReference = "text-submission-001",
        rightsBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
        rightsReview = ShadecodeSpeechRightsReview.PENDING,
    )

    private fun submitted() =
        ShadecodeSpeechPronunciationReviewWorkflow.submit(draft(), contributorAttestedRights = true)

    @Test(expected = IllegalArgumentException::class)
    fun cannotSubmitWithoutRightsAttestation() {
        ShadecodeSpeechPronunciationReviewWorkflow.submit(
            draft(),
            contributorAttestedRights = false,
        )
    }

    @Test(expected = IllegalArgumentException::class)
    fun contributorCannotReviewOwnSubmission() {
        ShadecodeSpeechPronunciationReviewWorkflow.review(
            submitted(),
            reviewerPseudonym = "SPEAKER-17",
            decision = ShadecodeSpeechReviewDecision.APPROVE,
            rightsReview = ShadecodeSpeechRightsReview.CLEARED,
            noteCode = "pronunciation-checked",
        )
    }

    @Test(expected = IllegalArgumentException::class)
    fun reviewerCannotSubmitDuplicateDecision() {
        val once = ShadecodeSpeechPronunciationReviewWorkflow.review(
            submitted(),
            "reviewer-a",
            ShadecodeSpeechReviewDecision.APPROVE,
            ShadecodeSpeechRightsReview.CLEARED,
            "pronunciation-checked",
        )
        ShadecodeSpeechPronunciationReviewWorkflow.review(
            once,
            "REVIEWER-A",
            ShadecodeSpeechReviewDecision.APPROVE,
            ShadecodeSpeechRightsReview.CLEARED,
            "duplicate-review",
        )
    }

    @Test
    fun requiresTwoIndependentApprovalsBeforeCatalogueConversion() {
        val first = ShadecodeSpeechPronunciationReviewWorkflow.review(
            submitted(),
            "reviewer-a",
            ShadecodeSpeechReviewDecision.APPROVE,
            ShadecodeSpeechRightsReview.CLEARED,
            "pronunciation-checked",
        )
        assertEquals(ShadecodeSpeechContributionStatus.SUBMITTED, first.status)
        val second = ShadecodeSpeechPronunciationReviewWorkflow.review(
            first,
            "reviewer-b",
            ShadecodeSpeechReviewDecision.APPROVE,
            ShadecodeSpeechRightsReview.CLEARED,
            "regional-variant-checked",
        )

        assertEquals(ShadecodeSpeechContributionStatus.APPROVED, second.status)
        assertTrue(second.releaseEligible)
        val entry = ShadecodeSpeechPronunciationReviewWorkflow.toCatalogEntry(second)
        assertEquals(ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE, entry.review)
        assertEquals(setOf("reviewer-a", "reviewer-b"), entry.provenance?.nativeSpeakerReviewerIds)
    }

    @Test(expected = IllegalArgumentException::class)
    fun pendingRightsReviewBlocksCatalogueConversion() {
        val first = ShadecodeSpeechPronunciationReviewWorkflow.review(
            submitted(),
            "reviewer-a",
            ShadecodeSpeechReviewDecision.APPROVE,
            ShadecodeSpeechRightsReview.PENDING,
            "rights-not-confirmed",
        )
        val second = ShadecodeSpeechPronunciationReviewWorkflow.review(
            first,
            "reviewer-b",
            ShadecodeSpeechReviewDecision.APPROVE,
            ShadecodeSpeechRightsReview.CLEARED,
            "pronunciation-checked",
        )
        ShadecodeSpeechPronunciationReviewWorkflow.toCatalogEntry(second)
    }

    @Test
    fun rejectionIsTerminalAndNeverReleaseEligible() {
        val rejected = ShadecodeSpeechPronunciationReviewWorkflow.review(
            submitted(),
            "reviewer-a",
            ShadecodeSpeechReviewDecision.REJECT,
            ShadecodeSpeechRightsReview.RESTRICTED,
            "source-rights-restricted",
        )
        assertEquals(ShadecodeSpeechContributionStatus.REJECTED, rejected.status)
        assertFalse(rejected.releaseEligible)
    }

    @Test
    fun requestChangesKeepsContributionOutOfReleaseSet() {
        val needsChanges = ShadecodeSpeechPronunciationReviewWorkflow.review(
            submitted(),
            "reviewer-a",
            ShadecodeSpeechReviewDecision.REQUEST_CHANGES,
            ShadecodeSpeechRightsReview.CLEARED,
            "engine-form-needs-evidence",
        )
        assertEquals(ShadecodeSpeechContributionStatus.NEEDS_CHANGES, needsChanges.status)
        assertFalse(needsChanges.releaseEligible)
    }
}
