package com.shadecode.student

import java.util.Locale

/**
 * Text-only contribution and moderation workflow for pronunciation hints.
 *
 * This is a domain contract, not a network endpoint or identity system.
 * Callers must authenticate contributors/reviewers and persist audit events
 * securely. Never put legal names, contact details, school IDs or recordings
 * in these objects.
 */
internal enum class ShadecodeSpeechContributionStatus {
    DRAFT,
    SUBMITTED,
    NEEDS_CHANGES,
    APPROVED,
    REJECTED,
}

internal enum class ShadecodeSpeechReviewDecision {
    APPROVE,
    REQUEST_CHANGES,
    REJECT,
}

internal data class ShadecodeSpeechPronunciationContribution(
    val contributionId: String,
    val contributorPseudonym: String,
    val writtenForm: String,
    val proposedEngineForm: String,
    val language: ShadecodeSpeechLanguage,
    val regionTags: Set<String>,
    val register: ShadecodeSpeechRegister,
    val sourceReference: String,
    val rightsBasis: ShadecodeSpeechConsentBasis,
    val rightsReview: ShadecodeSpeechRightsReview,
    val status: ShadecodeSpeechContributionStatus = ShadecodeSpeechContributionStatus.DRAFT,
    val reviews: List<ShadecodeSpeechPronunciationReview> = emptyList(),
) {
    init {
        require(contributionId.isNotBlank() && contributionId.length <= 96)
        require(contributorPseudonym.isNotBlank() && contributorPseudonym.length <= 64)
        require(Regex("[\\p{L}\\p{M}\\p{N}]+").matches(writtenForm))
        require(writtenForm.length <= 160)
        require(proposedEngineForm.isNotBlank() && proposedEngineForm.length <= 160)
        require(language != ShadecodeSpeechLanguage.UNKNOWN)
        require(regionTags.size <= 12 && regionTags.all { it.isNotBlank() && it.length <= 48 })
        require(sourceReference.isNotBlank() && sourceReference.length <= 240)
        require(reviews.size <= 20)
        require(reviews.map { it.reviewerPseudonym.trim().lowercase(Locale.ROOT) }.distinct().size == reviews.size)
    }

    val independentApprovalCount: Int
        get() = reviews.count {
            it.decision == ShadecodeSpeechReviewDecision.APPROVE &&
                !it.reviewerPseudonym.trim().equals(contributorPseudonym.trim(), ignoreCase = true)
        }

    val releaseEligible: Boolean
        get() = status == ShadecodeSpeechContributionStatus.APPROVED &&
            rightsBasis != ShadecodeSpeechConsentBasis.UNKNOWN &&
            rightsReview == ShadecodeSpeechRightsReview.CLEARED &&
            independentApprovalCount >= 2
}

internal data class ShadecodeSpeechPronunciationReview(
    val reviewerPseudonym: String,
    val decision: ShadecodeSpeechReviewDecision,
    val rightsReview: ShadecodeSpeechRightsReview,
    val noteCode: String,
) {
    init {
        require(reviewerPseudonym.isNotBlank() && reviewerPseudonym.length <= 64)
        require(noteCode.isNotBlank() && noteCode.length <= 48)
    }
}

internal object ShadecodeSpeechPronunciationReviewWorkflow {
    /** A contributor must explicitly attest to text rights before submission. */
    fun submit(
        contribution: ShadecodeSpeechPronunciationContribution,
        contributorAttestedRights: Boolean,
    ): ShadecodeSpeechPronunciationContribution {
        require(contribution.status == ShadecodeSpeechContributionStatus.DRAFT ||
            contribution.status == ShadecodeSpeechContributionStatus.NEEDS_CHANGES)
        require(contributorAttestedRights) { "Contributor must attest to the right to submit this text." }
        require(contribution.rightsBasis != ShadecodeSpeechConsentBasis.UNKNOWN)
        return contribution.copy(
            status = ShadecodeSpeechContributionStatus.SUBMITTED,
            reviews = emptyList(),
        )
    }

    fun review(
        contribution: ShadecodeSpeechPronunciationContribution,
        reviewerPseudonym: String,
        decision: ShadecodeSpeechReviewDecision,
        rightsReview: ShadecodeSpeechRightsReview,
        noteCode: String,
    ): ShadecodeSpeechPronunciationContribution {
        require(contribution.status == ShadecodeSpeechContributionStatus.SUBMITTED)
        require(!reviewerPseudonym.trim().equals(contribution.contributorPseudonym.trim(), ignoreCase = true)) {
            "Contributors cannot review their own submissions."
        }
        require(contribution.reviews.none {
            it.reviewerPseudonym.equals(reviewerPseudonym, ignoreCase = true)
        }) { "A reviewer may submit only one decision per contribution." }
        require(decision != ShadecodeSpeechReviewDecision.APPROVE ||
            rightsReview == ShadecodeSpeechRightsReview.CLEARED) {
            "An approval requires the reviewer to clear source rights."
        }
        val nextReviews = contribution.reviews + ShadecodeSpeechPronunciationReview(
            reviewerPseudonym = reviewerPseudonym,
            decision = decision,
            rightsReview = rightsReview,
            noteCode = noteCode,
        )
        val hasRejection = nextReviews.any { it.decision == ShadecodeSpeechReviewDecision.REJECT }
        val needsChanges = nextReviews.any { it.decision == ShadecodeSpeechReviewDecision.REQUEST_CHANGES }
        val rightsCleared = nextReviews.all { it.rightsReview == ShadecodeSpeechRightsReview.CLEARED }
        val approvals = nextReviews.count { it.decision == ShadecodeSpeechReviewDecision.APPROVE }
        val nextStatus = when {
            hasRejection -> ShadecodeSpeechContributionStatus.REJECTED
            needsChanges -> ShadecodeSpeechContributionStatus.NEEDS_CHANGES
            approvals >= 2 && rightsCleared -> ShadecodeSpeechContributionStatus.APPROVED
            else -> ShadecodeSpeechContributionStatus.SUBMITTED
        }
        val aggregateRights = when {
            nextReviews.any { it.rightsReview == ShadecodeSpeechRightsReview.RESTRICTED } ->
                ShadecodeSpeechRightsReview.RESTRICTED
            rightsCleared -> ShadecodeSpeechRightsReview.CLEARED
            else -> ShadecodeSpeechRightsReview.PENDING
        }
        return contribution.copy(
            status = nextStatus,
            rightsReview = aggregateRights,
            reviews = nextReviews,
        )
    }

    /** Convert only a fully approved contribution into a runtime catalogue entry. */
    fun toCatalogEntry(
        contribution: ShadecodeSpeechPronunciationContribution,
    ): ShadecodeSpeechPronunciationEntry {
        require(contribution.releaseEligible) {
            "Contribution has not passed independent review and rights clearance."
        }
        val reviewerIds = contribution.reviews
            .filter { it.decision == ShadecodeSpeechReviewDecision.APPROVE }
            .map { it.reviewerPseudonym.trim() }
            .toSet()
        return ShadecodeSpeechPronunciationEntry(
            entryId = contribution.contributionId,
            writtenForm = contribution.writtenForm,
            engineForm = contribution.proposedEngineForm,
            language = contribution.language,
            regionTags = contribution.regionTags,
            register = contribution.register,
            review = ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE,
            provenance = ShadecodeSpeechAnnotationProvenance(
                sourceReference = contribution.sourceReference,
                consentBasis = contribution.rightsBasis,
                rightsReview = ShadecodeSpeechRightsReview.CLEARED,
                nativeSpeakerReviewerIds = reviewerIds,
            ),
        )
    }
}
