package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeSpeechPronunciationApiPayloadTest {
    private fun submission(
        language: ShadecodeSpeechLanguage = ShadecodeSpeechLanguage.SHONA,
        rightsBasis: ShadecodeSpeechConsentBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
        attested: Boolean = true,
    ) = NativeSpeechPronunciationSubmission(
        writtenForm = "mwana",
        engineForm = "mwaana",
        language = language,
        regionTags = linkedSetOf("ZW", "MASVINGO"),
        register = ShadecodeSpeechRegister.YOUTH_SLANG,
        sourceReference = "text-submission-001",
        rightsBasis = rightsBasis,
        rightsAttested = attested,
    )

    @Test
    fun buildsTextOnlySubmissionWithNativeEnumIdentifiers() {
        val payload = NativeSpeechPronunciationApiPayload.submission(
            submission(),
            "c2a2f2aa-2a20-4d1c-a3a1-11fce8c3a120",
        )
        assertEquals("submit", payload.getString("action"))
        assertEquals("SHONA", payload.getString("language"))
        assertEquals("YOUTH_SLANG", payload.getString("register"))
        assertEquals("TEXT_ONLY", payload.getString("rightsBasis"))
        assertTrue(payload.getBoolean("rightsAttested"))
        assertEquals(2, payload.getJSONArray("regionTags").length())
        assertEquals("c2a2f2aa-2a20-4d1c-a3a1-11fce8c3a120", payload.getString("contributionId"))
    }

    @Test
    fun newSubmissionOmitsContributionId() {
        val payload = NativeSpeechPronunciationApiPayload.submission(submission())
        assertFalse(payload.has("contributionId"))
    }

    @Test(expected = IllegalArgumentException::class)
    fun refusesUnknownLanguage() {
        NativeSpeechPronunciationApiPayload.submission(
            submission(language = ShadecodeSpeechLanguage.UNKNOWN),
        )
    }

    @Test(expected = IllegalArgumentException::class)
    fun refusesSubmissionWithoutRightsAttestation() {
        NativeSpeechPronunciationApiPayload.submission(submission(attested = false))
    }

    @Test(expected = IllegalArgumentException::class)
    fun refusesUnknownRightsBasis() {
        NativeSpeechPronunciationApiPayload.submission(
            submission(rightsBasis = ShadecodeSpeechConsentBasis.UNKNOWN),
        )
    }

    @Test(expected = IllegalArgumentException::class)
    fun refusesMultiwordWrittenForm() {
        NativeSpeechPronunciationApiPayload.submission(
            submission().copy(writtenForm = "mwana wangu"),
        )
    }

    @Test
    fun buildsReviewPayloadWithIndependentDecisionAndRightsFields() {
        val payload = NativeSpeechPronunciationApiPayload.review(
            "c2a2f2aa-2a20-4d1c-a3a1-11fce8c3a120",
            ShadecodeSpeechReviewDecision.APPROVE,
            ShadecodeSpeechRightsReview.CLEARED,
            "pronunciation-checked",
        )
        assertEquals("review", payload.getString("action"))
        assertEquals("APPROVE", payload.getString("decision"))
        assertEquals("CLEARED", payload.getString("rightsDecision"))
    }

    @Test(expected = IllegalArgumentException::class)
    fun refusesApprovalWithoutRightsClearance() {
        NativeSpeechPronunciationApiPayload.review(
            "c2a2f2aa-2a20-4d1c-a3a1-11fce8c3a120",
            ShadecodeSpeechReviewDecision.APPROVE,
            ShadecodeSpeechRightsReview.PENDING,
            "rights-pending",
        )
    }
}
