package com.shadecode.student.desktop

import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.assertEquals
import kotlinx.coroutines.runBlocking

internal class DesktopNarrationVoicePackRuntimeRegistryTest {
    @Test
    fun `empty production catalogue exposes no voice packs`() = runBlocking {
        val root = Files.createTempDirectory("shadecode-runtime-voice-root")
        try {
            val registry = DesktopNarrationVoicePackRuntimeRegistry(root)
            assertTrue(registry.loadVerifiedVoicePacks().isEmpty())
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
        }
    }

    @Test
    fun `manually copied voice folder is not admitted when absent from catalogue`() = runBlocking {
        val root = Files.createTempDirectory("shadecode-runtime-voice-root")
        try {
            val copied = root.resolve("unapproved-manual-copy")
            Files.createDirectories(copied)
            Files.writeString(copied.resolve("model.onnx"), "not approved")
            Files.writeString(copied.resolve("tokens.txt"), "not approved")
            Files.writeString(copied.resolve("lexicon.txt"), "not approved")
            Files.writeString(copied.resolve("LICENSE"), "unknown rights")

            val registry = DesktopNarrationVoicePackRuntimeRegistry(root)
            assertTrue(registry.loadVerifiedVoicePacks().isEmpty())
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
        }
    }

    @Test
    fun `engine factory keeps narration unavailable while production catalogue is empty`() = runBlocking {
        val root = Files.createTempDirectory("shadecode-runtime-voice-root")
        try {
            val registry = DesktopNarrationVoicePackRuntimeRegistry(root)
            val engine = registry.createEngine(
                runtimeDirectory = root.resolve("runtime"),
                temporaryDirectory = root.resolve("temporary"),
                isWindows = true,
            )
            assertTrue(engine === DesktopNarrationUnavailableEngine)
            assertTrue(!engine.capabilities().offline)
            assertTrue(engine.capabilities().installedVoicePackIds.isEmpty())
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
        }
    }

    @Test
    fun `inventory counts but never exposes untrusted copied folders`() = runBlocking {
        val root = Files.createTempDirectory("shadecode-runtime-inventory")
        try {
            Files.createDirectories(root.resolve("manual-copy"))
            Files.createDirectories(root.resolve(".consent"))
            val inventory = DesktopNarrationVoicePackRuntimeRegistry(root).inventory()
            assertTrue(inventory.installed.isEmpty())
            assertEquals(1, inventory.ignoredUntrustedDirectoryCount)
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
        }
    }

    @Test
    fun `removal refuses caller constructed pack outside trusted catalogue`() = runBlocking {
        val root = Files.createTempDirectory("shadecode-runtime-remove")
        try {
            val copied = root.resolve("unapproved-copy")
            Files.createDirectories(copied)
            Files.writeString(copied.resolve("model.onnx"), "keep me")
            val release = DesktopNarrationVoicePackRelease(
                voice = DesktopNarrationVoicePack(
                    id = "unapproved-copy",
                    languageTag = "en-ZW",
                    modelFileName = "model.onnx",
                    tokensFileName = "tokens.txt",
                    lexiconFileName = "lexicon.txt",
                    sampleRateHz = 22_050,
                ),
                version = "1.0.0",
                sourceName = "Untrusted test",
                sourceRevision = "test",
                sourceUrl = "https://example.org/source",
                licenseId = "test",
                licenseName = "Test",
                licenseUrl = "https://example.org/license",
                commercialUseAllowed = true,
                sourceRightsCleared = true,
                speakerConsentVerified = true,
                nativeSpeakerReviewerCount = 2,
                evaluationPassed = true,
                archiveSha256 = "0".repeat(64),
                archiveBytes = 1,
                fileSha256 = mapOf(
                    "model.onnx" to "0".repeat(64),
                    "tokens.txt" to "1".repeat(64),
                    "lexicon.txt" to "2".repeat(64),
                    "LICENSE" to "3".repeat(64),
                ),
            )
            val removed = DesktopNarrationVoicePackRuntimeRegistry(root).removeApprovedVoicePack(release)
            assertTrue(!removed)
            assertTrue(Files.exists(copied.resolve("model.onnx")))
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
        }
    }

    @Test
    fun `missing voice root returns empty catalogue without creating directories`() = runBlocking {
        val parent = Files.createTempDirectory("shadecode-runtime-voice-parent")
        try {
            val missing = parent.resolve("not-created")
            val registry = DesktopNarrationVoicePackRuntimeRegistry(missing)
            assertTrue(registry.loadVerifiedVoicePacks().isEmpty())
            assertTrue(!Files.exists(missing))
        } finally {
            Files.walk(parent).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
        }
    }
}
