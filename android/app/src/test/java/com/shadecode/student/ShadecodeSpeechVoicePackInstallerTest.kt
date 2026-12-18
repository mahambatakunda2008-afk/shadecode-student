package com.shadecode.student

import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechVoicePackInstallerTest {
    private fun candidatePack(): ShadecodeSpeechVoicePack {
        val manifest = ShadecodeSpeechModelPackManifest(
            packId = "candidate-shona-vits",
            version = "1",
            archiveUrl = "https://models.example.org/candidate-shona-vits.zip",
            archiveSha256 = "a".repeat(64),
            archiveBytes = 1024,
            archivePrefix = "",
            fileSha256 = emptyMap(),
            requiredFiles = setOf("model.onnx", "tokens.txt", "lexicon.txt", "LICENSE"),
        )
        return ShadecodeSpeechVoicePack(
            packId = "candidate-shona-vits",
            language = ShadecodeSpeechLanguage.SHONA,
            languageTag = "sn",
            engineId = "candidate-shona-vits",
            modelFileName = "model.onnx",
            tokensFileName = "tokens.txt",
            lexiconFileName = "lexicon.txt",
            archiveManifest = manifest,
            licenseId = "candidate-license",
            commercialUseAllowed = true,
            sourceRightsCleared = true,
            speakerConsentVerified = true,
            nativeSpeakerReviewerCount = 2,
            evaluationPassed = true,
        )
    }

    @Test
    fun callerConstructedEligiblePackCannotBypassTrustedCatalogue() = runBlocking {
        val root = kotlin.io.path.createTempDirectory("shadecode-voice-installer-test").toFile()
        try {
            val pack = candidatePack()
            val installer = ShadecodeSpeechVoicePackInstaller(root)
            val result = runCatching { installer.install(pack, pack.archiveManifest) }

            assertTrue(result.isFailure)
            assertFalse(File(root, pack.packId).exists())
            assertFalse(root.listFiles().orEmpty().any { it.name.endsWith(".download.part") })
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun archiveSubstitutionIsRejectedBeforeAnyDownload() = runBlocking {
        val root = kotlin.io.path.createTempDirectory("shadecode-voice-substitution-test").toFile()
        try {
            val pack = candidatePack()
            val substituted = pack.archiveManifest.copy(
                archiveUrl = "https://attacker.example.org/replacement.zip",
                archiveSha256 = "b".repeat(64),
            )
            val installer = ShadecodeSpeechVoicePackInstaller(root)
            val result = runCatching { installer.install(pack, substituted) }

            assertTrue(result.isFailure)
            assertTrue(root.listFiles().orEmpty().isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }
}
