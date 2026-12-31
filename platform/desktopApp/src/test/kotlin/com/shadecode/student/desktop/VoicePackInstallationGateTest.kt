package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
import java.net.URI
import java.nio.file.Files
import java.security.MessageDigest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

internal class VoicePackInstallationGateTest {
    @Test fun blocksWhenCatalogueCannotBeRefreshedAndNeverDownloads() = runBlocking {
        var downloads = 0
        val release = release()
        val gate = gate(
            provider = object : VoicePackCatalogueProvider {
                override fun refresh(): DesktopNarrationVoicePackCatalogue = error("signature unavailable")
                override fun loadCached(): DesktopNarrationVoicePackCatalogue? = DesktopNarrationVoicePackCatalogue(listOf(release))
            },
            review = reviewedStore(release),
            fetch = { _, _, _ -> downloads++ },
        )
        assertFailsWith<IllegalArgumentException> { gate.install(release.id, release.version) }
        assertEquals(0, downloads)
    }

    @Test fun blocksReleaseNotPresentInFreshCatalogue() = runBlocking {
        var downloads = 0
        val release = release()
        val gate = gate(
            provider = fixedProvider(DesktopNarrationVoicePackCatalogue(emptyList())),
            review = reviewedStore(release),
            fetch = { _, _, _ -> downloads++ },
        )
        assertFalse(gate.checkEligibility(release.id, release.version).allowed)
        assertFailsWith<IllegalArgumentException> { gate.install(release.id, release.version) }
        assertEquals(0, downloads)
    }

    @Test fun blocksWithoutExactReleaseReviewAndAllowsOnlyAfterBothAcknowledged() = runBlocking {
        val release = release()
        val root = Files.createTempDirectory("shadecode-install-gate-review")
        val reviewStore = VoicePackLicenceReviewStore(root)
        var downloads = 0
        val gate = gate(
            fixedProvider(DesktopNarrationVoicePackCatalogue(listOf(release))),
            reviewStore,
        ) { _, target, _ ->
            downloads++
            val bytes = when {
                target.fileName.toString() == "model.onnx" -> "model".toByteArray()
                target.fileName.toString() == "tokens.txt" -> "tokens".toByteArray()
                else -> "lexicon".toByteArray()
            }
            Files.write(target, bytes)
        }
        assertFalse(gate.checkEligibility(release.id, release.version).allowed)
        assertEquals(0, downloads)

        reviewStore.acknowledge(release, true, true)
        assertTrue(gate.checkEligibility(release.id, release.version).allowed)
        gate.install(release.id, release.version)
        assertEquals(3, downloads)
    }

    @Test fun withdrawalBlocksSubsequentInstallBeforeAnyDownload() = runBlocking {
        val release = release()
        val reviewStore = reviewedStore(release)
        reviewStore.withdraw(release)
        var downloads = 0
        val gate = gate(fixedProvider(DesktopNarrationVoicePackCatalogue(listOf(release))), reviewStore) {
            _, _, _ -> downloads++
        }
        assertFalse(gate.checkEligibility(release.id, release.version).allowed)
        assertFailsWith<IllegalArgumentException> { gate.install(release.id, release.version) }
        assertEquals(0, downloads)
    }

    @Test fun changedLicenceDocumentInvalidatesPriorReview() = runBlocking {
        val release = release()
        val reviewStore = reviewedStore(release)
        val changed = release.copy(licenceUrl = "https://example.org/changed-licence")
        val gate = gate(fixedProvider(DesktopNarrationVoicePackCatalogue(listOf(changed))), reviewStore) { _, _, _ -> }
        assertFalse(gate.checkEligibility(changed.id, changed.version).allowed)
    }

    @Test fun allowsRemovalOfWithdrawnReleaseUsingFreshSignedIdentity() = runBlocking {
        val release = release()
        val root = Files.createTempDirectory("shadecode-withdrawn-voice")
        val assets = mapOf(
            VoicePackAsset.MODEL to "model".toByteArray(),
            VoicePackAsset.TOKENS to "tokens".toByteArray(),
            VoicePackAsset.LEXICON to "lexicon".toByteArray(),
        )
        val manager = VoicePackInstallManager(root) { uri, target, _ ->
            val bytes = when {
                uri.path.endsWith("model.onnx") -> assets.getValue(VoicePackAsset.MODEL)
                uri.path.endsWith("tokens.txt") -> assets.getValue(VoicePackAsset.TOKENS)
                else -> assets.getValue(VoicePackAsset.LEXICON)
            }
            Files.write(target, bytes)
        }
        val installed = manager.install(
            release,
            mapOf(
                VoicePackAsset.MODEL to URI(release.modelUrl),
                VoicePackAsset.TOKENS to URI(release.tokensUrl),
                VoicePackAsset.LEXICON to URI(release.lexiconUrl),
            ),
            licenceAccepted = true,
        )
        val withdrawn = release.copy(commercialUseAllowed = false)
        val gate = VoicePackInstallationGate(
            catalogueProvider = fixedProvider(DesktopNarrationVoicePackCatalogue(listOf(withdrawn))),
            reviewStore = reviewedStore(release),
            installManager = manager,
        )

        assertTrue(gate.remove(release.id, release.version))
        assertFalse(Files.exists(installed))
    }

    private fun gate(
        provider: VoicePackCatalogueProvider,
        review: VoicePackLicenceReviewStore,
        fetch: suspend (URI, java.nio.file.Path, Long) -> Unit,
    ) = VoicePackInstallationGate(
        provider,
        review,
        VoicePackInstallManager(Files.createTempDirectory("shadecode-install-gate"), fetch),
    )

    private fun fixedProvider(catalogue: DesktopNarrationVoicePackCatalogue) =
        object : VoicePackCatalogueProvider {
            override fun refresh() = catalogue
            override fun loadCached(): DesktopNarrationVoicePackCatalogue? = catalogue
        }

    private fun reviewedStore(release: DesktopNarrationVoicePackRelease): VoicePackLicenceReviewStore {
        val store = VoicePackLicenceReviewStore(Files.createTempDirectory("shadecode-reviewed"))
        store.acknowledge(release, true, true)
        return store
    }

    private fun release(): DesktopNarrationVoicePackRelease {
        val model = "model".toByteArray()
        val tokens = "tokens".toByteArray()
        val lexicon = "lexicon".toByteArray()
        fun ByteArray.hash() = MessageDigest.getInstance("SHA-256").digest(this).joinToString("") { "%02x".format(it) }
        return DesktopNarrationVoicePackRelease(
            id = "test-en", version = "1.0.0", languageTag = "en-ZW", modelFormat = "vits",
            modelSha256 = model.hash(), tokensSha256 = tokens.hash(), lexiconSha256 = lexicon.hash(),
            modelUrl = "https://assets.example.org/model.onnx", modelSizeBytes = model.size.toLong(),
            tokensUrl = "https://assets.example.org/tokens.txt", tokensSizeBytes = tokens.size.toLong(),
            lexiconUrl = "https://assets.example.org/lexicon.txt", lexiconSizeBytes = lexicon.size.toLong(),
            licenceName = "Test model licence", licenceUrl = "https://example.org/model-licence",
            licenceSummary = "Test-only fixture.", datasetName = "Test dataset",
            datasetProvenanceUrl = "https://example.org/dataset", datasetLicenceName = "Test dataset licence",
            datasetLicenceUrl = "https://example.org/dataset-licence", attributionText = "Test attribution",
            redistributionAllowed = true, commercialUseAllowed = true, approvedForProduction = true,
        )
    }
}
