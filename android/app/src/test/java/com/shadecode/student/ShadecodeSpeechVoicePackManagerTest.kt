package com.shadecode.student

import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechVoicePackManagerTest {
    @Test
    fun refreshPublishesOnlyCatalogueApprovedPacksAndAdvancesRevision() {
        val root = kotlin.io.path.createTempDirectory("shadecode-voice-manager").toFile()
        val unreviewed = File(root, "unreviewed-shona").apply {
            mkdirs()
            File(this, "model.onnx").writeText("not approved")
        }
        try {
            val manager = ShadecodeSpeechVoicePackManager(root)
            val first = manager.refresh()
            val second = manager.refresh()

            assertEquals(1L, first.revision)
            assertEquals(2L, second.revision)
            assertEquals(second, manager.snapshot())
            assertTrue(second.installedPackIds.isEmpty())
            ShadecodeSpeechLanguage.values().forEach { language ->
                assertEquals(
                    ShadecodeSpeechVoiceAvailability.NOT_APPROVED,
                    second.availabilityFor(language),
                )
            }
            assertTrue(unreviewed.exists())
            assertFalse("Unreviewed files must never appear as installed voices",
                second.installedPackIds.contains("unreviewed-shona"))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun startupRecoveryRefreshesThePublishedSnapshot() = runBlocking {
        val parent = kotlin.io.path.createTempDirectory("shadecode-voice-manager-recovery").toFile()
        try {
            val root = File(parent, "voice-models")
            val manager = ShadecodeSpeechVoicePackManager(root)
            val snapshot = manager.recoverAndRefresh()

            assertEquals(1L, snapshot.revision)
            assertEquals(snapshot, manager.snapshot())
            assertTrue(snapshot.installedPackIds.isEmpty())
            assertFalse(root.exists())
        } finally {
            parent.deleteRecursively()
        }
    }

    @Test
    fun failedRemovalStillRefreshesAvailabilityState() = runBlocking {
        val root = kotlin.io.path.createTempDirectory("shadecode-voice-manager-remove").toFile()
        try {
            val manager = ShadecodeSpeechVoicePackManager(root)
            val before = manager.refresh()
            assertFalse(manager.remove("not-approved-pack"))
            val after = manager.snapshot()

            assertEquals(before.revision + 1L, after.revision)
            assertEquals(ShadecodeSpeechVoiceAvailability.NOT_APPROVED,
                after.availabilityFor(ShadecodeSpeechLanguage.SHONA))
        } finally {
            root.deleteRecursively()
        }
    }
}
