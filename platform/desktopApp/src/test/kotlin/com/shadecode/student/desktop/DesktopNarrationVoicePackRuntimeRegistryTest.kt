package com.shadecode.student.desktop

import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertTrue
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
