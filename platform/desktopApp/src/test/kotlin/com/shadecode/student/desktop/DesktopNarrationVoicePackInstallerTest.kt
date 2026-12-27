package com.shadecode.student.desktop

import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

internal class DesktopNarrationVoicePackInstallerTest {
    @Test
    fun `empty production catalogue rejects caller constructed release`() = runBlocking {
        val fixture = fixture()
        val installer = DesktopNarrationVoicePackInstaller(fixture.root)
        val result = installer.install(fixture.release, fixture.archive, fixture.consent)

        assertIs<DesktopNarrationVoicePackInstallResult.Failed>(result)
        assertFalse(Files.exists(fixture.root.resolve(fixture.release.voice.id)))
    }

    @Test
    fun `verified local archive installs only after matching licence consent`() = runBlocking {
        val fixture = fixture()
        val installer = DesktopNarrationVoicePackInstaller(fixture.root, listOf(fixture.release), fixture.ledger)
        val result = installer.install(fixture.release, fixture.archive, fixture.consent)

        val installed = assertIs<DesktopNarrationVoicePackInstallResult.Installed>(result)
        assertEquals("model bytes", Files.readString(installed.directory.resolve("model.onnx")))
        assertEquals("licence text", Files.readString(installed.directory.resolve("LICENSE")))
        assertEquals(4, Files.list(installed.directory).use { it.count().toInt() })
    }

    @Test
    fun `missing licence consent is rejected before archive activation`() = runBlocking {
        val fixture = fixture()
        val installer = DesktopNarrationVoicePackInstaller(fixture.root, listOf(fixture.release))
        val result = installer.install(
            fixture.release,
            fixture.archive,
            fixture.consent.copy(accepted = false),
        )

        assertIs<DesktopNarrationVoicePackInstallResult.Failed>(result)
        assertFalse(Files.exists(fixture.root.resolve(fixture.release.voice.id)))
    }

    @Test
    fun `tampered archive is rejected by pinned archive digest`() = runBlocking {
        val fixture = fixture()
        Files.writeString(fixture.archive, "tampered")
        val installer = DesktopNarrationVoicePackInstaller(fixture.root, listOf(fixture.release))
        val result = installer.install(fixture.release, fixture.archive, fixture.consent)

        assertIs<DesktopNarrationVoicePackInstallResult.Failed>(result)
        assertFalse(Files.exists(fixture.root.resolve(fixture.release.voice.id)))
    }

    @Test
    fun `archive traversal entry is rejected and cannot write outside staging`() = runBlocking {
        val fixture = fixture(entries = mapOf(
            "model.onnx" to "model bytes",
            "tokens.txt" to "tokens",
            "lexicon.txt" to "lexicon",
            "LICENSE" to "licence text",
            "../escape.txt" to "not allowed",
        ))
        val installer = DesktopNarrationVoicePackInstaller(fixture.root, listOf(fixture.release))
        val result = installer.install(fixture.release, fixture.archive, fixture.consent)

        assertIs<DesktopNarrationVoicePackInstallResult.Failed>(result)
        assertFalse(Files.exists(fixture.root.resolve("escape.txt")))
        assertFalse(Files.exists(fixture.root.resolve(fixture.release.voice.id)))
    }

    @Test
    fun `ineligible rights or review metadata cannot be installed`() = runBlocking {
        val fixture = fixture()
        val unreviewed = fixture.release.copy(speakerConsentVerified = false)
        val installer = DesktopNarrationVoicePackInstaller(fixture.root, listOf(unreviewed))
        val result = installer.install(
            unreviewed,
            fixture.archive,
            fixture.consent.copy(version = unreviewed.version),
        )

        assertIs<DesktopNarrationVoicePackInstallResult.Failed>(result)
        assertFalse(Files.exists(fixture.root.resolve(unreviewed.voice.id)))
    }

    @Test
    fun `licence acceptance survives ledger recreation and remains bound to release hashes`() {
        val fixture = fixture()
        val reloaded = DesktopNarrationVoicePackConsentLedger(fixture.root.resolve(".consent"))
        assertTrue(reloaded.hasMatchingAcceptance(fixture.release, fixture.consent))
        assertFalse(reloaded.hasMatchingAcceptance(
            fixture.release.copy(licenseUrl = "https://example.org/changed-license"),
            fixture.consent,
        ))
    }

    @Test
    fun `revoked licence acceptance cannot authorize installation`() {
        val fixture = fixture()
        assertTrue(fixture.ledger.revoke(fixture.release.voice.id, fixture.release.version))
        assertFalse(fixture.ledger.hasMatchingAcceptance(fixture.release, fixture.consent))
    }

    @Test
    fun `tampered consent record cannot authorize installation`() {
        val fixture = fixture()
        val record = fixture.root.resolve(".consent/test-voice-1.0.0.properties")
        Files.writeString(record, "accepted=true\\npackId=test-voice\\n")
        val reloaded = DesktopNarrationVoicePackConsentLedger(fixture.root.resolve(".consent"))
        assertFalse(reloaded.hasMatchingAcceptance(fixture.release, fixture.consent))
    }

    private data class Fixture(
        val root: Path,
        val archive: Path,
        val release: DesktopNarrationVoicePackRelease,
        val consent: DesktopNarrationVoicePackConsent,
        val ledger: DesktopNarrationVoicePackConsentLedger,
    )

    private fun fixture(
        entries: Map<String, String> = mapOf(
            "model.onnx" to "model bytes",
            "tokens.txt" to "tokens",
            "lexicon.txt" to "lexicon",
            "LICENSE" to "licence text",
        ),
    ): Fixture {
        val root = Files.createTempDirectory("shadecode-voice-root")
        val archive = Files.createTempFile("shadecode-voice", ".zip")
        ZipOutputStream(Files.newOutputStream(archive)).use { zip ->
            entries.forEach { (name, content) ->
                zip.putNextEntry(ZipEntry(name))
                zip.write(content.toByteArray())
                zip.closeEntry()
            }
        }
        val hashes = entries.filterKeys { it in setOf("model.onnx", "tokens.txt", "lexicon.txt", "LICENSE") }
            .mapValues { sha256(it.value.toByteArray()) }
        val voice = DesktopNarrationVoicePack(
            id = "test-voice",
            languageTag = "en-ZW",
            modelFileName = "model.onnx",
            tokensFileName = "tokens.txt",
            lexiconFileName = "lexicon.txt",
            sampleRateHz = 22_050,
        )
        val release = DesktopNarrationVoicePackRelease(
            voice = voice,
            version = "1.0.0",
            sourceName = "Test source",
            sourceRevision = "test-revision",
            sourceUrl = "https://example.org/source",
            licenseId = "test-license",
            licenseName = "Test licence",
            licenseUrl = "https://example.org/license",
            commercialUseAllowed = true,
            sourceRightsCleared = true,
            speakerConsentVerified = true,
            nativeSpeakerReviewerCount = 2,
            evaluationPassed = true,
            archiveSha256 = sha256(Files.readAllBytes(archive)),
            archiveBytes = Files.size(archive),
            fileSha256 = hashes,
        )
        val ledger = DesktopNarrationVoicePackConsentLedger(root.resolve(".consent"))
        val consent = ledger.recordAcceptance(release, acceptedAtEpochMillis = 1L)
        return Fixture(root, archive, release, consent, ledger)
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
}
