package com.shadecode.student

import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Serializes voice-pack install, playback leases and removal.
 *
 * A lease owns its VITS runtime for the full synthesis/playback operation. Removal and
 * replacement wait until that operation exits, so model files are never deleted while
 * an engine is using them. This coordinator is deliberately separate from ASR packs.
 */
internal class ShadecodeSpeechVoicePackLifecycle(
    private val voiceRoot: File,
) {
    companion object {
        private val lifecycleMutex = Mutex()
    }

    private val installer = ShadecodeSpeechVoicePackInstaller(voiceRoot)

    suspend fun install(
        pack: ShadecodeSpeechVoicePack,
        archive: ShadecodeSpeechModelPackManifest,
        onProgress: (downloadedBytes: Long, totalBytes: Long) -> Unit = { _, _ -> },
    ): ShadecodeSpeechModelInstallResult = lifecycleMutex.withLock {
        installer.install(pack, archive, onProgress)
    }

    suspend fun <T> withInstalledVoice(
        packId: String,
        action: suspend (ShadecodeSherpaVitsSpeechEngine) -> T,
    ): T? = lifecycleMutex.withLock {
        val pack = ShadecodeSpeechVoiceCatalog.approvedPack(packId) ?: return@withLock null
        if (!shadecodeSpeechVoicePackIsInstalled(pack, voiceRoot)) return@withLock null
        val engine = ShadecodeSpeechVoiceCatalog.createInstalledVitsEngine(packId, voiceRoot)
            ?: return@withLock null
        try {
            action(engine)
        } finally {
            engine.close()
        }
    }

    suspend fun remove(packId: String): Boolean = lifecycleMutex.withLock {
        val pack = ShadecodeSpeechVoiceCatalog.approvedPack(packId) ?: return@withLock false
        val root = runCatching { voiceRoot.canonicalFile }.getOrNull() ?: return@withLock false
        if (!root.exists() || !root.isDirectory || root == File("/")) return@withLock false
        val rawTarget = File(root, pack.packId)
        if (Files.isSymbolicLink(rawTarget.toPath())) return@withLock false
        val target = runCatching { rawTarget.canonicalFile }.getOrNull()
            ?: return@withLock false
        if (target.parentFile != root || target == root || !target.isDirectory) return@withLock false

        // Only remove the exact catalogue-owned pack directory, never siblings or the root.
        target.deleteRecursively() && !target.exists()
    }

    suspend fun recoverInterruptedInstallations(): Int = lifecycleMutex.withLock {
        val root = runCatching { voiceRoot.canonicalFile }.getOrNull() ?: return@withLock 0
        if (!root.exists() || !root.isDirectory || root == File("/")) return@withLock 0
        var removed = 0
        val approvedIds = ShadecodeSpeechVoiceCatalog.allApprovedPackIds()
        approvedIds.forEach { id ->
            val target = File(root, id)
            if (Files.isSymbolicLink(target.toPath())) return@forEach
            val backups = root.listFiles().orEmpty()
                .filter { it.name.startsWith(".$id.backup-") &&
                    !Files.isSymbolicLink(it.toPath()) && it.canonicalFile.parentFile == root }
                .sortedByDescending { it.lastModified() }
            // If activation was interrupted after moving the old pack aside, restore it.
            if (!target.exists()) {
                val recoverable = backups.firstOrNull()
                if (recoverable != null && recoverable.renameTo(target)) {
                    removed += 1
                }
            }
            backups.filter { it.exists() }.forEach { backup ->
                if (backup.deleteRecursively()) removed += 1
            }
            root.listFiles().orEmpty().forEach { child ->
                val isStaging = child.name.startsWith(".$id.staging-")
                if (isStaging && !Files.isSymbolicLink(child.toPath()) &&
                    child.canonicalFile.parentFile == root && child.deleteRecursively()) {
                    removed += 1
                }
            }
        }
        removed
    }
}
