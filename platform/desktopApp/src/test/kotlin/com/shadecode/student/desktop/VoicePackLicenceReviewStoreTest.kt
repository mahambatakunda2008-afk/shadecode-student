package com.shadecode.student.desktop

import java.nio.file.Files
import java.security.MessageDigest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue

internal class VoicePackLicenceReviewStoreTest {
    @Test fun persistsExactReleaseReviewAcrossStoreInstances() {
        val root = Files.createTempDirectory("shadecode-review")
        val release = release()
        val store = VoicePackLicenceReviewStore(root) { 1_800_000_000_000L }
        val saved = store.acknowledge(release, true, true)
        assertEquals(VoicePackLicenceReviewRecord.Status.ACKNOWLEDGED, saved.status)
        assertEquals(saved, VoicePackLicenceReviewStore(root).read(release))
    }

    @Test fun requiresBothAcknowledgementsBeforeWriting() {
        val root = Files.createTempDirectory("shadecode-review")
        assertFailsWith<IllegalArgumentException> {
            VoicePackLicenceReviewStore(root).acknowledge(release(), true, false)
        }
        assertFalse(Files.exists(root))
    }

    @Test fun withdrawalPersistsAndCanBeReadLater() {
        val root = Files.createTempDirectory("shadecode-review")
        val release = release()
        val store = VoicePackLicenceReviewStore(root) { 1_800_000_000_000L }
        store.acknowledge(release, true, true)
        assertEquals(VoicePackLicenceReviewRecord.Status.WITHDRAWN, store.withdraw(release)?.status)
        assertEquals(VoicePackLicenceReviewRecord.Status.WITHDRAWN, VoicePackLicenceReviewStore(root).read(release)?.status)
    }

    @Test fun newVersionDoesNotInheritReview() {
        val root = Files.createTempDirectory("shadecode-review")
        val release = release()
        VoicePackLicenceReviewStore(root).acknowledge(release, true, true)
        assertNull(VoicePackLicenceReviewStore(root).read(release.copy(version = "2.0.0")))
    }

    @Test fun rejectsUnexpectedRecordFields() {
        val root = Files.createTempDirectory("shadecode-review")
        val release = release()
        VoicePackLicenceReviewStore(root).acknowledge(release, true, true)
        val path = Files.list(root).use { it.findFirst().orElseThrow() }
        Files.writeString(path, Files.readString(path) + "unexpected=true\n")
        assertFailsWith<IllegalArgumentException> { VoicePackLicenceReviewStore(root).read(release) }
    }

    @Test fun rejectsSymlinkStorageRootBeforeWriting() {
        val parent = Files.createTempDirectory("shadecode-review-link")
        val real = Files.createDirectory(parent.resolve("real"))
        val linked = parent.resolve("linked")
        Files.createSymbolicLink(linked, real)
        assertFailsWith<IllegalArgumentException> {
            VoicePackLicenceReviewStore(linked).acknowledge(release(), true, true)
        }
        assertTrue(Files.list(real).use { !it.findAny().isPresent })
    }

    private fun release(): DesktopNarrationVoicePackRelease {
        val model = "model".toByteArray(); val tokens = "tokens".toByteArray(); val lexicon = "lexicon".toByteArray()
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
