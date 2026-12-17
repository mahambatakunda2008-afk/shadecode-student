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
}
