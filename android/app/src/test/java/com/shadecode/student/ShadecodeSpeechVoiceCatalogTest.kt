package com.shadecode.student

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechVoiceCatalogTest {
    private fun eligiblePack(
        commercialUseAllowed: Boolean = true,
        sourceRightsCleared: Boolean = true,
        speakerConsentVerified: Boolean = true,
        reviewerCount: Int = 2,
        evaluationPassed: Boolean = true,
    ) = ShadecodeSpeechVoicePack(
        packId = "reviewed-shona-vits",
        language = ShadecodeSpeechLanguage.SHONA,
        languageTag = "sn",
        engineId = "shadecode-reviewed-shona-vits",
        modelFileName = "model.onnx",
        tokensFileName = "tokens.txt",
        lexiconFileName = "lexicon.txt",
        licenseId = "reviewed-commercial-license",
        commercialUseAllowed = commercialUseAllowed,
        sourceRightsCleared = sourceRightsCleared,
        speakerConsentVerified = speakerConsentVerified,
        nativeSpeakerReviewerCount = reviewerCount,
        evaluationPassed = evaluationPassed,
    )

    @Test
    fun voiceRequiresCommercialRightsSourceRightsConsentTwoReviewersAndPassedEvaluation() {
        assertTrue(eligiblePack().releaseEligible)
        assertFalse(eligiblePack(commercialUseAllowed = false).releaseEligible)
        assertFalse(eligiblePack(sourceRightsCleared = false).releaseEligible)
        assertFalse(eligiblePack(speakerConsentVerified = false).releaseEligible)
        assertFalse(eligiblePack(reviewerCount = 1).releaseEligible)
        assertFalse(eligiblePack(evaluationPassed = false).releaseEligible)
    }

    @Test
    fun unreviewedLanguagePacksAreNotListedAsAvailable() {
        assertTrue(ShadecodeSpeechVoiceCatalog.availableFor(ShadecodeSpeechLanguage.SHONA).isEmpty())
        assertTrue(ShadecodeSpeechVoiceCatalog.availableFor(ShadecodeSpeechLanguage.NDEBELE).isEmpty())
        assertTrue(ShadecodeSpeechVoiceCatalog.availableFor(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE).isEmpty())
    }

    @Test
    fun unapprovedPackCannotCreateAnEngine() {
        assertNull(
            ShadecodeSpeechVoiceCatalog.createInstalledVitsEngine(
                packId = "reviewed-shona-vits",
                modelRoot = File("unused"),
            ),
        )
    }

    @Test
    fun reviewerCountCannotBeNegative() {
        val result = runCatching { eligiblePack(reviewerCount = -1) }
        assertTrue(result.isFailure)
    }
}
