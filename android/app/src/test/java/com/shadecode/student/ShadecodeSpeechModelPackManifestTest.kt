package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ShadecodeSpeechModelPackManifestTest {
    private val hash = "a".repeat(64)

    @Test
    fun acceptsHttpsManifestWithBoundedFiles() {
        val manifest = ShadecodeSpeechModelPackManifest(
            packId = "omnilingual-shona",
            version = "2026-12-17",
            archiveUrl = "https://models.example.org/omnilingual.zip",
            archiveSha256 = hash,
            archiveBytes = 1024,
            archivePrefix = "model/",
            fileSha256 = mapOf("model.int8.onnx" to hash, "tokens.txt" to hash),
        )
        assertEquals(2, manifest.fileSha256.size)
    }

    @Test
    fun rejectsInsecureModelUrl() {
        assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechModelPackManifest(
                packId = "omnilingual-shona",
                version = "1",
                archiveUrl = "http://models.example.org/model.zip",
                archiveSha256 = hash,
                archiveBytes = 1024,
                archivePrefix = "",
                fileSha256 = mapOf("model.int8.onnx" to hash),
            )
        }
    }

    @Test
    fun rejectsArchivePathTraversalPrefix() {
        assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechModelPackManifest(
                packId = "omnilingual-shona",
                version = "1",
                archiveUrl = "https://models.example.org/model.zip",
                archiveSha256 = hash,
                archiveBytes = 1024,
                archivePrefix = "../",
                fileSha256 = mapOf("model.int8.onnx" to hash),
            )
        }
    }

    @Test
    fun rejectsUnexpectedExtractedPathNames() {
        assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechModelPackManifest(
                packId = "omnilingual-shona",
                version = "1",
                archiveUrl = "https://models.example.org/model.zip",
                archiveSha256 = hash,
                archiveBytes = 1024,
                archivePrefix = "",
                fileSha256 = mapOf("../model.int8.onnx" to hash),
            )
        }
    }

    @Test
    fun rejectsOversizedArchiveDeclaration() {
        assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechModelPackManifest(
                packId = "omnilingual-shona",
                version = "1",
                archiveUrl = "https://models.example.org/model.zip",
                archiveSha256 = hash,
                archiveBytes = ShadecodeSpeechModelPackManifest.MAX_ARCHIVE_BYTES + 1,
                archivePrefix = "",
                fileSha256 = mapOf("model.int8.onnx" to hash),
            )
        }
    }
    @Test
    fun acceptsPinnedTarBz2PackWithArchiveLevelIntegrity() {
        val manifest = ShadecodeSpeechModelPackManifest(
            packId = "shadecode-omnilingual-en-shona",
            version = "2025-11-12",
            archiveUrl = "https://models.example.org/omnilingual.tar.bz2",
            archiveSha256 = hash,
            archiveBytes = 1024,
            archivePrefix = "model/",
            fileSha256 = emptyMap(),
            requiredFiles = setOf("model.int8.onnx", "tokens.txt", "LICENSE"),
            archiveFormat = ShadecodeSpeechArchiveFormat.TAR_BZ2,
        )
        assertEquals(ShadecodeSpeechArchiveFormat.TAR_BZ2, manifest.archiveFormat)
        assertEquals(3, manifest.requiredFiles.size)
    }

    @Test
    fun rejectsNestedRequiredFilePaths() {
        assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechModelPackManifest(
                packId = "omnilingual-shona",
                version = "1",
                archiveUrl = "https://models.example.org/model.tar.bz2",
                archiveSha256 = hash,
                archiveBytes = 1024,
                archivePrefix = "model/",
                fileSha256 = emptyMap(),
                requiredFiles = setOf("../model.int8.onnx"),
                archiveFormat = ShadecodeSpeechArchiveFormat.TAR_BZ2,
            )
        }
    }

}
