package com.shadecode.student.desktop

import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.file.Files
import java.nio.file.Path
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

internal class WindowsSherpaCliNarrationEngineTest {
    @Test
    fun `wav chunks cannot extend beyond the declared riff boundary`() {
        val workspace = TestWorkspace()
        try {
            val wav = workspace.root.resolve("out-of-bounds.wav")
            writePcm16Wav(wav, sampleRateHz = 8_000, durationSeconds = 1)
            val bytes = Files.readAllBytes(wav)
            ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).putInt(4, 36)
            Files.write(wav, bytes)

            assertFailsWith<IllegalArgumentException> {
                Pcm16WavReader.chunks(wav, expectedSampleRateHz = 8_000).toList()
            }
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `synthesis emits ordered five second bounded chunks and deletes temporary wav`() = runBlocking {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val runner = RecordingRunner { output ->
                writePcm16Wav(output, sampleRateHz = 8_000, durationSeconds = 6)
            }
            val engine = workspace.engine(runtime, listOf(pack), mapOf("en-US" to pack.id), runner)

            val chunks = engine.synthesize(
                DesktopNarrationRequest(
                    text = "A short offline narration test.",
                    languageTag = "en-US",
                ),
            ).toList()

            assertEquals(2, chunks.size)
            assertEquals(listOf(0, 1), chunks.map { it.sequenceNumber })
            assertEquals(listOf(40_000, 8_000), chunks.map { it.samples.size })
            assertEquals(listOf(false, true), chunks.map { it.lastChunk })
            assertTrue(chunks.all { it.sampleRateHz == 8_000 })
            assertEquals(1, runner.requests.size)
            assertEquals("A short offline narration test.", runner.requests.single().text)
            assertEquals(pack.speakerId, runner.requests.single().speakerId)
            assertTrue(Files.list(workspace.temporaryDirectory).use { !it.findAny().isPresent })
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `refresh discovers newly installed verified voice and removal clears capabilities`() {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val release = workspace.approvedRelease(pack)
            val engine = workspace.engine(runtime, emptyList(), emptyMap(), RecordingRunner { })

            assertTrue(engine.capabilities().installedVoicePackIds.isEmpty())
            val activated = engine.refreshInstalledVoicePacks(
                voicePacks = listOf(pack),
                voicePackReleases = listOf(release),
                defaultVoicePackIdsByLanguage = mapOf("en-US" to pack.id),
            )
            assertEquals(setOf(pack.id), activated.installedVoicePackIds)
            assertEquals(pack.id, activated.defaultVoicePackIdsByLanguage["en-US"])

            val removed = workspace.root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0")
            Files.walk(removed).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
            val afterRemoval = engine.refreshInstalledVoicePacks(
                voicePacks = listOf(pack),
                voicePackReleases = listOf(release),
                defaultVoicePackIdsByLanguage = mapOf("en-US" to pack.id),
            )
            assertTrue(afterRemoval.installedVoicePackIds.isEmpty())
            assertTrue(afterRemoval.supportedLanguageTags.isEmpty())
            assertTrue(afterRemoval.defaultVoicePackIdsByLanguage.isEmpty())
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `refresh rejects ambiguous installed versions and tampered assets`() {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val release = workspace.approvedRelease(pack)
            val engine = workspace.engine(runtime, emptyList(), emptyMap(), RecordingRunner { })
            val versionTwo = workspace.root.resolve("voice-packs").resolve(pack.id).resolve("2.0.0")
            Files.createDirectories(versionTwo)
            Files.copy(
                workspace.root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0").resolve(pack.modelFileName),
                versionTwo.resolve(pack.modelFileName),
            )
            Files.copy(
                workspace.root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0").resolve(pack.tokensFileName),
                versionTwo.resolve(pack.tokensFileName),
            )
            Files.copy(
                workspace.root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0").resolve(pack.lexiconFileName),
                versionTwo.resolve(pack.lexiconFileName),
            )
            val secondRelease = release.copy(version = "2.0.0")
            val secondManifest = java.util.Properties().apply {
                setProperty("id", secondRelease.id)
                setProperty("version", secondRelease.version)
                setProperty("languageTag", secondRelease.languageTag)
                setProperty("modelSha256", secondRelease.modelSha256)
                setProperty("tokensSha256", secondRelease.tokensSha256)
                setProperty("lexiconSha256", secondRelease.lexiconSha256)
            }
            Files.newOutputStream(versionTwo.resolve("voice-pack.properties")).use {
                secondManifest.store(it, "second test fixture")
            }
            assertTrue(
                engine.refreshInstalledVoicePacks(listOf(pack), listOf(release, secondRelease))
                    .installedVoicePackIds.isEmpty(),
            )
            Files.delete(versionTwo.resolve("voice-pack.properties"))
            Files.walk(versionTwo).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
            val originalModel = workspace.root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0").resolve(pack.modelFileName)
            Files.write(originalModel, byteArrayOf(9))
            assertTrue(
                engine.refreshInstalledVoicePacks(listOf(pack), listOf(release))
                    .installedVoicePackIds.isEmpty(),
            )
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `runtime missing does not advertise offline voice packs`() {
        val workspace = TestWorkspace()
        try {
            val pack = workspace.voicePack(sampleRateHz = 22_050)
            val engine = workspace.engine(
                runtimeDirectory = workspace.root.resolve("missing-runtime"),
                voicePacks = listOf(pack),
                defaults = mapOf("en-US" to pack.id),
                runner = RecordingRunner { },
            )

            val capabilities = engine.capabilities()
            assertFalse(capabilities.offline)
            assertTrue(capabilities.supportedLanguageTags.isEmpty())
            assertTrue(capabilities.installedVoicePackIds.isEmpty())
            assertTrue(capabilities.defaultVoicePackIdsByLanguage.isEmpty())
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `implicit voice selection requires an explicitly installed default`() = runBlocking {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val runner = RecordingRunner { }
            val engine = workspace.engine(runtime, listOf(pack), emptyMap(), runner)

            assertFalse(
                engine.capabilities().supports(
                    DesktopNarrationRequest("Read this.", "en-US"),
                ),
            )
            assertFailsWith<IllegalArgumentException> {
                engine.synthesize(DesktopNarrationRequest("Read this.", "en-US"))
            }
            assertTrue(runner.requests.isEmpty())
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `explicit installed voice works without a default mapping`() = runBlocking {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val runner = RecordingRunner { output ->
                writePcm16Wav(output, sampleRateHz = 8_000, durationSeconds = 1)
            }
            val engine = workspace.engine(runtime, listOf(pack), emptyMap(), runner)
            val request = DesktopNarrationRequest("Read this.", "en-US", pack.id)

            assertTrue(engine.capabilities().supports(request))
            val chunks = engine.synthesize(request).toList()
            assertEquals(1, chunks.size)
            assertTrue(chunks.single().lastChunk)
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `voice pack language must match the request language`() = runBlocking {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val engine = workspace.engine(runtime, listOf(pack), emptyMap(), RecordingRunner { })
            val request = DesktopNarrationRequest("Read this.", "en-GB", pack.id)

            assertFalse(engine.capabilities().supports(request))
            assertFailsWith<IllegalArgumentException> { engine.synthesize(request) }
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `silent output is rejected and temporary file is removed`() = runBlocking {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val runner = RecordingRunner { output ->
                writePcm16Wav(output, sampleRateHz = 8_000, durationSeconds = 1, silent = true)
            }
            val engine = workspace.engine(runtime, listOf(pack), mapOf("en-US" to pack.id), runner)

            assertFailsWith<IllegalArgumentException> {
                engine.synthesize(DesktopNarrationRequest("Read this.", "en-US")).toList()
            }
            assertTrue(Files.list(workspace.temporaryDirectory).use { !it.findAny().isPresent })
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `wav sample rate must match the installed voice pack`() = runBlocking {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val runner = RecordingRunner { output ->
                writePcm16Wav(output, sampleRateHz = 16_000, durationSeconds = 1)
            }
            val engine = workspace.engine(runtime, listOf(pack), mapOf("en-US" to pack.id), runner)

            assertFailsWith<IllegalArgumentException> {
                engine.synthesize(DesktopNarrationRequest("Read this.", "en-US")).toList()
            }
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `unapproved voice pack is not advertised or executable`() = runBlocking {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val engine = workspace.engine(
                runtimeDirectory = runtime,
                voicePacks = listOf(pack),
                defaults = mapOf("en-US" to pack.id),
                runner = RecordingRunner { },
                approved = false,
            )

            assertTrue(engine.capabilities().supportedLanguageTags.isEmpty())
            assertTrue(engine.capabilities().installedVoicePackIds.isEmpty())
            assertFailsWith<IllegalArgumentException> {
                engine.synthesize(DesktopNarrationRequest("Read this.", "en-US", pack.id))
            }
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `modified lexicon is not advertised as an installed voice`() {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val approvedEngine = workspace.engine(runtime, listOf(pack), mapOf("en-US" to pack.id), RecordingRunner { })
            assertTrue(approvedEngine.capabilities().installedVoicePackIds.contains(pack.id))

            val approvedLexiconHash = workspace.sha256(
                workspace.root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0").resolve(pack.lexiconFileName),
            )
            Files.writeString(
                workspace.root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0").resolve(pack.lexiconFileName),
                "tampered lexicon",
            )
            val engineAfterTamper = workspace.engine(
                runtime, listOf(pack), mapOf("en-US" to pack.id), RecordingRunner { },
                expectedLexiconSha256 = approvedLexiconHash,
            )
            assertFalse(engineAfterTamper.capabilities().installedVoicePackIds.contains(pack.id))
            assertTrue(engineAfterTamper.capabilities().supportedLanguageTags.isEmpty())
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `symbolic linked voice pack root is not trusted`() {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val linkedRoot = workspace.root.resolve("voice-packs")
            val actualRoot = workspace.root.resolve("voice-packs-real")
            Files.move(linkedRoot, actualRoot)
            Files.createSymbolicLink(linkedRoot, actualRoot)

            val engine = workspace.engine(
                runtime, listOf(pack), mapOf("en-US" to pack.id), RecordingRunner { },
            )

            assertFalse(engine.capabilities().installedVoicePackIds.contains(pack.id))
            assertTrue(engine.capabilities().supportedLanguageTags.isEmpty())
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `symbolic linked voice assets are not advertised even when hashes match`() {
        val workspace = TestWorkspace()
        try {
            val runtime = workspace.runtime()
            val pack = workspace.voicePack(sampleRateHz = 8_000)
            val directory = workspace.root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0")
            val outside = workspace.root.resolve("outside-model.onnx")
            Files.write(outside, Files.readAllBytes(directory.resolve(pack.modelFileName)))
            Files.delete(directory.resolve(pack.modelFileName))
            Files.createSymbolicLink(directory.resolve(pack.modelFileName), outside)

            val engine = workspace.engine(
                runtime, listOf(pack), mapOf("en-US" to pack.id), RecordingRunner { },
            )

            assertFalse(engine.capabilities().installedVoicePackIds.contains(pack.id))
            assertTrue(engine.capabilities().supportedLanguageTags.isEmpty())
        } finally {
            workspace.close()
        }
    }

    @Test
    fun `voice pack filenames cannot escape their directory`() {
        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationVoicePack(
                id = "unsafe-pack",
                languageTag = "en-US",
                modelFileName = "../outside.onnx",
                tokensFileName = "tokens.txt",
                lexiconFileName = "lexicon.txt",
                sampleRateHz = 22_050,
            )
        }
    }

    private class RecordingRunner(
        private val writeOutput: (Path) -> Unit,
    ) : DesktopNarrationProcessRunner {
        val requests = mutableListOf<DesktopNarrationProcessRequest>()

        override suspend fun synthesize(request: DesktopNarrationProcessRequest) {
            requests += request
            writeOutput(request.outputWavPath)
        }
    }

    private class TestWorkspace {
        val root: Path = Files.createTempDirectory("shadecode-desktop-narration-test-")
        val temporaryDirectory: Path = root.resolve("temporary")

        fun runtime(): Path {
            val runtime = root.resolve("runtime")
            Files.createDirectories(runtime)
            listOf(
                "sherpa-onnx-offline-tts.exe",
                "onnxruntime.dll",
                "onnxruntime_providers_shared.dll",
            ).forEach { Files.write(runtime.resolve(it), byteArrayOf(1)) }
            return runtime
        }

        fun voicePack(sampleRateHz: Int): DesktopNarrationVoicePack {
            val pack = DesktopNarrationVoicePack(
                id = "en-us-test",
                languageTag = "en-US",
                modelFileName = "model.onnx",
                tokensFileName = "tokens.txt",
                lexiconFileName = "lexicon.txt",
                sampleRateHz = sampleRateHz,
                speakerId = 0,
            )
            val directory = root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0")
            Files.createDirectories(directory)
            Files.write(directory.resolve(pack.modelFileName), byteArrayOf(1))
            Files.writeString(directory.resolve(pack.tokensFileName), "test tokens")
            Files.writeString(directory.resolve(pack.lexiconFileName), "test lexicon")
            return pack
        }

        fun approvedRelease(
            pack: DesktopNarrationVoicePack,
            approved: Boolean = true,
            expectedLexiconSha256: String? = null,
        ): DesktopNarrationVoicePackRelease {
            val directory = root.resolve("voice-packs").resolve(pack.id).resolve("1.0.0")
            val release = DesktopNarrationVoicePackRelease(
                id = pack.id,
                version = "1.0.0",
                languageTag = pack.languageTag,
                modelFormat = "vits",
                modelSha256 = sha256(directory.resolve(pack.modelFileName)),
                tokensSha256 = sha256(directory.resolve(pack.tokensFileName)),
                lexiconSha256 = expectedLexiconSha256 ?: sha256(directory.resolve(pack.lexiconFileName)),
                modelUrl = "https://assets.example.org/model.onnx",
                modelSizeBytes = Files.size(directory.resolve(pack.modelFileName)),
                tokensUrl = "https://assets.example.org/tokens.txt",
                tokensSizeBytes = Files.size(directory.resolve(pack.tokensFileName)),
                lexiconUrl = "https://assets.example.org/lexicon.txt",
                lexiconSizeBytes = Files.size(directory.resolve(pack.lexiconFileName)),
                licenceName = "Test model licence",
                licenceUrl = "https://example.org/model-licence",
                licenceSummary = "Test-only permission fixture.",
                datasetName = "Test-only dataset",
                datasetProvenanceUrl = "https://example.org/dataset",
                datasetLicenceName = "Test dataset licence",
                datasetLicenceUrl = "https://example.org/dataset-licence",
                attributionText = "Test fixture attribution",
                redistributionAllowed = true,
                commercialUseAllowed = true,
                approvedForProduction = approved,
            )
            val properties = java.util.Properties().apply {
                setProperty("id", release.id)
                setProperty("version", release.version)
                setProperty("languageTag", release.languageTag)
                setProperty("modelSha256", release.modelSha256)
                setProperty("tokensSha256", release.tokensSha256)
                setProperty("lexiconSha256", release.lexiconSha256)
            }
            Files.newOutputStream(directory.resolve("voice-pack.properties")).use {
                properties.store(it, "test fixture")
            }
            return release
        }

        fun engine(
            runtimeDirectory: Path,
            voicePacks: Collection<DesktopNarrationVoicePack>,
            defaults: Map<String, String>,
            runner: DesktopNarrationProcessRunner,
            approved: Boolean = true,
            expectedLexiconSha256: String? = null,
        ): WindowsSherpaCliNarrationEngine {
            val releases = voicePacks.map { approvedRelease(it, approved, expectedLexiconSha256) }
            return WindowsSherpaCliNarrationEngine(
                runtimeDirectory = runtimeDirectory,
                voicePacksDirectory = root.resolve("voice-packs"),
                temporaryDirectory = temporaryDirectory,
                voicePacks = voicePacks,
                voicePackReleases = releases,
                defaultVoicePackIdsByLanguage = defaults,
                processRunner = runner,
                runtimeVerifier = { directory ->
                    Files.isRegularFile(directory.resolve("sherpa-onnx-offline-tts.exe")) &&
                        Files.isRegularFile(directory.resolve("onnxruntime.dll")) &&
                        Files.isRegularFile(directory.resolve("onnxruntime_providers_shared.dll"))
                },
                isWindows = true,
            )
        }

        fun sha256(path: Path): String {
            val digest = java.security.MessageDigest.getInstance("SHA-256")
            digest.update(Files.readAllBytes(path))
            return digest.digest().joinToString("") { "%02x".format(it) }
        }

        fun close() {
            if (!Files.exists(root)) return
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { path -> Files.deleteIfExists(path) }
            }
        }
    }

    private fun writePcm16Wav(
        path: Path,
        sampleRateHz: Int,
        durationSeconds: Int,
        silent: Boolean = false,
    ) {
        val sampleCount = sampleRateHz * durationSeconds
        val dataSize = sampleCount * 2
        val bytes = ByteBuffer.allocate(44 + dataSize).order(ByteOrder.LITTLE_ENDIAN)
        bytes.put("RIFF".toByteArray(Charsets.US_ASCII))
        bytes.putInt(36 + dataSize)
        bytes.put("WAVE".toByteArray(Charsets.US_ASCII))
        bytes.put("fmt ".toByteArray(Charsets.US_ASCII))
        bytes.putInt(16)
        bytes.putShort(1.toShort())
        bytes.putShort(1.toShort())
        bytes.putInt(sampleRateHz)
        bytes.putInt(sampleRateHz * 2)
        bytes.putShort(2.toShort())
        bytes.putShort(16.toShort())
        bytes.put("data".toByteArray(Charsets.US_ASCII))
        bytes.putInt(dataSize)
        repeat(sampleCount) { index ->
            val sample = if (silent) 0 else if (index % 2 == 0) 1_000 else -1_000
            bytes.putShort(sample.toShort())
        }
        Files.write(path, bytes.array())
    }
}
