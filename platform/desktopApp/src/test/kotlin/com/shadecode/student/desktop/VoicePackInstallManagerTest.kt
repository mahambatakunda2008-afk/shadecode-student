package com.shadecode.student.desktop

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

internal class VoicePackInstallManagerTest {
    @Test
    fun requiresLicenceAcceptanceBeforeAnyAssetFetch() = runBlocking {
        var fetchCount = 0
        val manager = VoicePackInstallManager(
            rootDirectory = Files.createTempDirectory("shadecode-voice-test"),
            fetchAsset = { _, _, _ -> fetchCount++ },
        )
        assertFailsWith<IllegalArgumentException> {
            manager.install(release(), locations(), licenceAccepted = false)
        }
        assertEquals(0, fetchCount)
    }

    @Test
    fun installsOnlyAssetsMatchingAllThreePinnedHashes() = runBlocking {
        val root = Files.createTempDirectory("shadecode-voice-test")
        val assets = mapOf(
            VoicePackAsset.MODEL to "model fixture".toByteArray(),
            VoicePackAsset.TOKENS to "tokens fixture".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon fixture".toByteArray(),
        )
        val release = release(assets)
        val manager = VoicePackInstallManager(root) { uri, target, _ ->
            Files.write(target, assets.getValue(VoicePackAsset.entries.first { uri.path.endsWith(it.fileName) }))
        }

        val installed = manager.install(release, locations(), licenceAccepted = true)

        assertTrue(manager.isVerifiedInstall(installed, release))
        assertTrue(Files.isRegularFile(installed.resolve("voice-pack.properties")))
        assertEquals(setOf("model.onnx", "tokens.txt", "lexicon.txt", "voice-pack.properties"),
            Files.list(installed).use { it.map { path -> path.fileName.toString() }.toList().toSet() })
    }

    @Test
    fun rejectsAssetHashMismatchAndCleansStagingDirectory() = runBlocking {
        val root = Files.createTempDirectory("shadecode-voice-test")
        val manager = VoicePackInstallManager(root) { _, target, _ -> Files.write(target, "tampered".toByteArray()) }

        assertFailsWith<IllegalArgumentException> {
            manager.install(release(), locations(), licenceAccepted = true)
        }
        val packRoot = root.resolve("test-en").toFile()
        assertFalse(packRoot.exists() && packRoot.listFiles().orEmpty().any { it.name.startsWith(".staging-") })
    }

    @Test
    fun rejectsNonHttpsAssetLocationsBeforeFetching() = runBlocking {
        var fetchCount = 0
        val manager = VoicePackInstallManager(
            rootDirectory = Files.createTempDirectory("shadecode-voice-test"),
            fetchAsset = { _, _, _ -> fetchCount++ },
        )
        val invalid = locations().toMutableMap().apply {
            this[VoicePackAsset.MODEL] = URI("http://example.org/model.onnx")
        }
        assertFailsWith<IllegalArgumentException> {
            manager.install(release(), invalid, licenceAccepted = true)
        }
        assertEquals(0, fetchCount)
    }


    @Test
    fun rejectsUnsignedAssetLocationOverrideBeforeFetching() = runBlocking {
        var fetchCount = 0
        val manager = VoicePackInstallManager(Files.createTempDirectory("shadecode-voice-test")) { _, _, _ -> fetchCount++ }
        val altered = locations().toMutableMap().apply {
            this[VoicePackAsset.MODEL] = URI("https://attacker.example.org/model.onnx")
        }
        assertFailsWith<IllegalArgumentException> { manager.install(release(), altered, licenceAccepted = true) }
        assertEquals(0, fetchCount)
    }

    @Test
    fun rejectsDeclaredAssetSizeMismatchBeforeActivation() = runBlocking {
        val root = Files.createTempDirectory("shadecode-voice-size-test")
        val assets = mapOf(
            VoicePackAsset.MODEL to "model".toByteArray(),
            VoicePackAsset.TOKENS to "tokens".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon".toByteArray(),
        )
        val release = release(assets).copy(modelSizeBytes = 999)
        val manager = VoicePackInstallManager(root) { uri, target, _ ->
            Files.write(target, assets.getValue(VoicePackAsset.entries.first { uri.path.endsWith(it.fileName) }))
        }
        assertFailsWith<IllegalArgumentException> { manager.install(release, locations(), licenceAccepted = true) }
        assertFalse(Files.exists(root.resolve("test-en/1.0.0")))
    }

    @Test
    fun rejectsSymbolicLinkInstallationRootBeforeFetchingAssets() = runBlocking {
        val parent = Files.createTempDirectory("shadecode-voice-link-test")
        val realRoot = parent.resolve("real-root")
        val linkedRoot = parent.resolve("linked-root")
        Files.createDirectories(realRoot)
        Files.createSymbolicLink(linkedRoot, realRoot)
        var fetchCount = 0
        val manager = VoicePackInstallManager(linkedRoot) { _, _, _ -> fetchCount++ }

        assertFailsWith<IllegalArgumentException> {
            manager.install(release(), locations(), licenceAccepted = true)
        }
        assertEquals(0, fetchCount)
        assertFalse(Files.exists(realRoot.resolve("test-en")))
    }

    @Test
    fun rejectsInstallWhenManifestDoesNotMatchReleaseMetadata() = runBlocking {
        val root = Files.createTempDirectory("shadecode-voice-test")
        val assets = mapOf(
            VoicePackAsset.MODEL to "model".toByteArray(),
            VoicePackAsset.TOKENS to "tokens".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon".toByteArray(),
        )
        val release = release(assets)
        val manager = VoicePackInstallManager(root) { uri, target, _ ->
            Files.write(target, assets.getValue(VoicePackAsset.entries.first { uri.path.endsWith(it.fileName) }))
        }
        val installed = manager.install(release, locations(), licenceAccepted = true)
        val manifest = installed.resolve("voice-pack.properties")
        val properties = java.util.Properties().apply {
            Files.newInputStream(manifest).use(::load)
            setProperty("id", "different-pack")
        }
        Files.newOutputStream(manifest).use { properties.store(it, "tampered fixture") }

        assertFalse(manager.isVerifiedInstall(installed, release))
    }

    @Test
    fun concurrentManagersSerializeInstallationForTheSamePack() = runBlocking {
        val root = Files.createTempDirectory("shadecode-voice-concurrent-test")
        val assets = mapOf(
            VoicePackAsset.MODEL to "model".toByteArray(),
            VoicePackAsset.TOKENS to "tokens".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon".toByteArray(),
        )
        val activeFetches = AtomicInteger()
        val maximumConcurrentFetches = AtomicInteger()
        val downloader: suspend (URI, Path, Long) -> Unit = { uri, target, _ ->
            val active = activeFetches.incrementAndGet()
            maximumConcurrentFetches.updateAndGet { current -> maxOf(current, active) }
            try {
                delay(25)
                Files.write(target, assets.getValue(VoicePackAsset.entries.first { uri.path.endsWith(it.fileName) }))
            } finally {
                activeFetches.decrementAndGet()
            }
        }
        val firstManager = VoicePackInstallManager(root, downloader)
        val secondManager = VoicePackInstallManager(root, downloader)
        val release = release(assets)

        val installed = listOf(
            async { firstManager.install(release, locations(), licenceAccepted = true) },
            async { secondManager.install(release, locations(), licenceAccepted = true) },
        ).awaitAll()

        assertEquals(1, maximumConcurrentFetches.get())
        assertTrue(installed.all { firstManager.isVerifiedInstall(it, release) })
    }

    @Test
    fun rejectsUnexpectedFilesInAnOtherwiseValidPack() = runBlocking {
        val root = Files.createTempDirectory("shadecode-voice-extra-file-test")
        val assets = mapOf(
            VoicePackAsset.MODEL to "model".toByteArray(),
            VoicePackAsset.TOKENS to "tokens".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon".toByteArray(),
        )
        val release = release(assets)
        val manager = VoicePackInstallManager(root) { uri, target, _ ->
            Files.write(target, assets.getValue(VoicePackAsset.entries.first { uri.path.endsWith(it.fileName) }))
        }
        val installed = manager.install(release, locations(), licenceAccepted = true)
        Files.write(installed.resolve("unexpected.bin"), byteArrayOf(1, 2, 3))

        assertFalse(manager.isVerifiedInstall(installed, release))
    }

    @Test
    fun installingNewVersionPreservesPreviouslyInstalledVersion() = runBlocking {
        val root = Files.createTempDirectory("shadecode-voice-test")
        val assets = mapOf(
            VoicePackAsset.MODEL to "model".toByteArray(),
            VoicePackAsset.TOKENS to "tokens".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon".toByteArray(),
        )
        val manager = VoicePackInstallManager(root) { uri, target, _ ->
            Files.write(target, assets.getValue(VoicePackAsset.entries.first { uri.path.endsWith(it.fileName) }))
        }
        val firstRelease = release(assets)
        val first = manager.install(firstRelease, locations(), licenceAccepted = true)
        val secondRelease = firstRelease.copy(version = "2.0.0")
        val second = manager.install(secondRelease, locations(), licenceAccepted = true)

        assertTrue(Files.isDirectory(first))
        assertTrue(manager.isVerifiedInstall(first, firstRelease))
        assertTrue(manager.isVerifiedInstall(second, secondRelease))
        assertFalse(first == second)
    }

    @Test
    fun removesOnlySelectedVersionAndPreservesOtherInstalledVersions() = runBlocking {
        val root = Files.createTempDirectory("shadecode-voice-remove-test")
        val assets = mapOf(
            VoicePackAsset.MODEL to "model".toByteArray(),
            VoicePackAsset.TOKENS to "tokens".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon".toByteArray(),
        )
        val manager = VoicePackInstallManager(root) { uri, target, _ ->
            Files.write(target, assets.getValue(VoicePackAsset.entries.first { uri.path.endsWith(it.fileName) }))
        }
        val firstRelease = release(assets)
        val secondRelease = firstRelease.copy(version = "2.0.0")
        val first = manager.install(firstRelease, locations(), licenceAccepted = true)
        val second = manager.install(secondRelease, locations(), licenceAccepted = true)

        assertTrue(manager.remove(firstRelease))
        assertFalse(Files.exists(first))
        assertTrue(manager.isVerifiedInstall(second, secondRelease))
        assertFalse(manager.remove(firstRelease))
    }

    @Test
    fun removalRejectsSymlinkedVersionDirectoryAndDoesNotTouchItsTarget() = runBlocking {
        val parent = Files.createTempDirectory("shadecode-voice-remove-link-test")
        val root = parent.resolve("voice-packs")
        val packRoot = root.resolve("test-en")
        val outside = parent.resolve("outside")
        Files.createDirectories(packRoot)
        Files.createDirectories(outside)
        val release = release()
        val manifest = java.util.Properties().apply {
            setProperty("id", release.id)
            setProperty("version", release.version)
            setProperty("languageTag", release.languageTag)
            setProperty("modelSha256", release.modelSha256)
            setProperty("tokensSha256", release.tokensSha256)
            setProperty("lexiconSha256", release.lexiconSha256)
        }
        Files.newOutputStream(outside.resolve("voice-pack.properties")).use { manifest.store(it, "fixture") }
        Files.createSymbolicLink(packRoot.resolve(release.version), outside)
        val manager = VoicePackInstallManager(root)

        assertFailsWith<IllegalArgumentException> { manager.remove(release) }
        assertTrue(Files.exists(outside.resolve("voice-pack.properties")))
    }

    private fun locations() = mapOf(
        VoicePackAsset.MODEL to URI("https://assets.example.org/model.onnx"),
        VoicePackAsset.TOKENS to URI("https://assets.example.org/tokens.txt"),
        VoicePackAsset.LEXICON to URI("https://assets.example.org/lexicon.txt"),
    )

    private fun release(
        assets: Map<VoicePackAsset, ByteArray> = mapOf(
            VoicePackAsset.MODEL to "model".toByteArray(),
            VoicePackAsset.TOKENS to "tokens".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon".toByteArray(),
        ),
    ) = DesktopNarrationVoicePackRelease(
        id = "test-en",
        version = "1.0.0",
        languageTag = "en-ZW",
        modelFormat = "vits",
        modelSha256 = assets.getValue(VoicePackAsset.MODEL).sha256(),
        tokensSha256 = assets.getValue(VoicePackAsset.TOKENS).sha256(),
        lexiconSha256 = assets.getValue(VoicePackAsset.LEXICON).sha256(),
        modelUrl = "https://assets.example.org/model.onnx",
        modelSizeBytes = assets.getValue(VoicePackAsset.MODEL).size.toLong(),
        tokensUrl = "https://assets.example.org/tokens.txt",
        tokensSizeBytes = assets.getValue(VoicePackAsset.TOKENS).size.toLong(),
        lexiconUrl = "https://assets.example.org/lexicon.txt",
        lexiconSizeBytes = assets.getValue(VoicePackAsset.LEXICON).size.toLong(),
        licenceName = "Test model licence",
        licenceUrl = "https://example.org/model-licence",
        licenceSummary = "Test-only fixture.",
        datasetName = "Test dataset",
        datasetProvenanceUrl = "https://example.org/dataset",
        datasetLicenceName = "Test dataset licence",
        datasetLicenceUrl = "https://example.org/dataset-licence",
        attributionText = "Test attribution",
        redistributionAllowed = true,
        commercialUseAllowed = true,
        approvedForProduction = true,
    )

    private fun ByteArray.sha256(): String =
        MessageDigest.getInstance("SHA-256").digest(this).joinToString("") { "%02x".format(it) }
}
