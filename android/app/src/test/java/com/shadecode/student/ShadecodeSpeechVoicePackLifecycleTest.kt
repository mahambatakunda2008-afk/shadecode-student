package com.shadecode.student

import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechVoicePackLifecycleTest {
    @Test
    fun unknownPackCannotBeRemovedOrInstalledAsAPlaybackLease() = runBlocking {
        val root = kotlin.io.path.createTempDirectory("shadecode-voice-lifecycle").toFile()
        val unrelated = File(root, "keep-this-data").apply {
            mkdirs()
            File(this, "important.txt").writeText("keep")
        }
        try {
            val lifecycle = ShadecodeSpeechVoicePackLifecycle(root)
            assertFalse(lifecycle.remove("unreviewed-shona-pack"))
            assertEquals(null, lifecycle.withInstalledVoice("unreviewed-shona-pack") { it.engineId })
            assertTrue(unrelated.isDirectory)
            assertEquals("keep", File(unrelated, "important.txt").readText())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun recoveryDoesNotDeleteUnknownOrUnreviewedDirectories() = runBlocking {
        val root = kotlin.io.path.createTempDirectory("shadecode-voice-recovery").toFile()
        val unreviewedStaging = File(root, ".unreviewed-shona-pack.staging-interrupted").apply {
            mkdirs()
            File(this, "partial.bin").writeText("partial")
        }
        val unrelated = File(root, "other-model").apply { mkdirs() }
        try {
            val removed = ShadecodeSpeechVoicePackLifecycle(root).recoverInterruptedInstallations()
            assertEquals(0, removed)
            assertTrue(unreviewedStaging.exists())
            assertTrue(unrelated.exists())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun recoveryOnMissingRootIsSafeAndIdempotent() = runBlocking {
        val parent = kotlin.io.path.createTempDirectory("shadecode-voice-empty").toFile()
        try {
            val root = File(parent, "not-created")
            val lifecycle = ShadecodeSpeechVoicePackLifecycle(root)
            assertEquals(0, lifecycle.recoverInterruptedInstallations())
            assertEquals(0, lifecycle.recoverInterruptedInstallations())
            assertFalse(root.exists())
        } finally {
            parent.deleteRecursively()
        }
    }
}
