package com.shadecode.student

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechVoiceCatalogTest {
    private fun approvedArchive() = ShadecodeSpeechModelPackManifest(
        packId = "reviewed-shona-vits",
        version = "1",
        archiveUrl = "https://models.example.org/reviewed-shona-vits.zip",
        archiveSha256 = "a".repeat(64),
        archiveBytes = 1024,
        archivePrefix = "",
        fileSha256 = emptyMap(),
        requiredFiles = setOf("model.onnx", "tokens.txt", "lexicon.txt", "LICENSE"),
    )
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
        archiveManifest = approvedArchive(),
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
    fun voicePackAcceptsOnlyItsPinnedArchiveManifest() {
        val pack = eligiblePack()
        assertTrue(pack.matchesApprovedArchive(approvedArchive()))
        assertFalse(pack.matchesApprovedArchive(approvedArchive().copy(version = "2")))
        assertFalse(pack.matchesApprovedArchive(approvedArchive().copy(archiveSha256 = "b".repeat(64))))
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
    fun unapprovedOrIncompleteVoicePackIsNeverReportedAsInstalled() {
        val pack = eligiblePack()
        val root = kotlin.io.path.createTempDirectory("shadecode-voice-test").toFile()
        try {
            assertFalse(shadecodeSpeechVoicePackIsInstalled(pack, root))
            val packDirectory = File(root, pack.packId).apply { mkdirs() }
            File(packDirectory, pack.modelFileName).writeText("model")
            File(packDirectory, pack.tokensFileName).writeText("tokens")
            assertFalse(shadecodeSpeechVoicePackIsInstalled(pack, root))
            File(packDirectory, pack.lexiconFileName).writeText("lexicon")
            assertFalse(shadecodeSpeechVoicePackIsInstalled(pack, root))
            File(packDirectory, pack.licenseFileName).writeText("licence")
            assertTrue(shadecodeSpeechVoicePackIsInstalled(pack, root))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun unsafeVoicePackFileNamesAreRejected() {
        assertFalse("../model.onnx".isSafeVoicePackFileName())
        assertFalse("nested/model.onnx".isSafeVoicePackFileName())
        assertTrue("model.onnx".isSafeVoicePackFileName())
    }

    @Test
    fun reviewerCountCannotBeNegative() {
        val result = runCatching { eligiblePack(reviewerCount = -1) }
        assertTrue(result.isFailure)
    }
}
