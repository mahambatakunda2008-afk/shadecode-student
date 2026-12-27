package com.shadecode.student.desktop

import java.io.BufferedInputStream
import java.io.FileInputStream
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.Comparator
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Runtime admission gate. A folder on disk is not an installed voice merely
 * because its expected filenames exist: every file must match an approved,
 * rights-cleared release before metadata is exposed to the synthesis engine.
 */
internal class DesktopNarrationVoicePackRuntimeRegistry(
    private val voiceRoot: Path,
) {
    suspend fun createEngine(
        runtimeDirectory: Path,
        temporaryDirectory: Path,
        defaultVoicePackIdsByLanguage: Map<String, String> = emptyMap(),
        processRunner: DesktopNarrationProcessRunner = WindowsSherpaCliProcessRunner(),
        isWindows: Boolean = System.getProperty("os.name").startsWith("Windows", ignoreCase = true),
    ): DesktopNarrationEngine {
        val verifiedPacks = loadVerifiedVoicePacks()
        if (verifiedPacks.isEmpty()) return DesktopNarrationUnavailableEngine
        return WindowsSherpaCliNarrationEngine(
            runtimeDirectory = runtimeDirectory,
            voicePacksDirectory = voiceRoot,
            temporaryDirectory = temporaryDirectory,
            voicePacks = verifiedPacks,
            defaultVoicePackIdsByLanguage = defaultVoicePackIdsByLanguage,
            processRunner = processRunner,
            isWindows = isWindows,
        )
    }

    suspend fun loadVerifiedVoicePacks(): List<DesktopNarrationVoicePack> = withContext(Dispatchers.IO) {
        if (Files.isSymbolicLink(voiceRoot) || !Files.exists(voiceRoot)) {
            return@withContext emptyList()
        }
        val root = runCatching { voiceRoot.toRealPath() }
            .getOrNull()
            ?.takeIf { Files.isDirectory(it) }
            ?: return@withContext emptyList()

        DesktopNarrationVoicePackCatalog.allApproved().asSequence()
            .filter { it.releaseEligible && DesktopNarrationVoicePackCatalog.isApproved(it) }
            .mapNotNull { release ->
                val directory = root.resolve(release.voice.id).normalize()
                if (directory.parent != root || !Files.isDirectory(directory) ||
                    Files.isSymbolicLink(directory)
                ) return@mapNotNull null
                val realDirectory = runCatching { directory.toRealPath() }.getOrNull()
                    ?: return@mapNotNull null
                if (realDirectory.parent != root) return@mapNotNull null

                val valid = release.fileSha256.all { (name, expectedHash) ->
                    val file = realDirectory.resolve(name).normalize()
                    file.parent == realDirectory &&
                        !Files.isSymbolicLink(file) &&
                        Files.isRegularFile(file) &&
                        runCatching { sha256(file).equals(expectedHash, ignoreCase = true) }.getOrDefault(false)
                }
                release.voice.takeIf { valid }
            }
            .toList()
    }


    /**
     * Inventory reports only packs admitted by the compiled trusted catalogue.
     * Unrecognised directories are counted, never exposed as usable voices.
     */
    suspend fun inventory(): DesktopNarrationVoicePackInventory = withContext(Dispatchers.IO) {
        DesktopNarrationVoicePackStorageLock.mutex.withLock {
            val approved = DesktopNarrationVoicePackCatalog.allApproved()
            if (Files.isSymbolicLink(voiceRoot) || !Files.exists(voiceRoot)) {
                return@withLock DesktopNarrationVoicePackInventory(emptyList(), 0)
            }
            val root = runCatching { voiceRoot.toRealPath() }.getOrNull()
                ?.takeIf { Files.isDirectory(it) }
                ?: return@withLock DesktopNarrationVoicePackInventory(emptyList(), 0)

            val verified = loadVerifiedVoicePacks().map { it.id }.toSet()
            val items = approved.filter { it.voice.id in verified }.map { release ->
                val directory = root.resolve(release.voice.id)
                val bytes = release.fileSha256.keys.sumOf { Files.size(directory.resolve(it)) }
                DesktopNarrationVoicePackInventoryItem(
                    voice = release.voice,
                    version = release.version,
                    directory = directory,
                    bytesInstalled = bytes,
                )
            }
            val approvedIds = approved.map { it.voice.id }.toSet()
            val ignored = Files.list(root).use { entries ->
                entries.filter { path ->
                    !path.fileName.toString().startsWith(".") &&
                        Files.isDirectory(path) &&
                        path.fileName.toString() !in approvedIds
                }.count().toInt()
            }
            DesktopNarrationVoicePackInventory(items, ignored)
        }
    }

    /**
     * Removes only a pack identity from the compiled trusted catalogue.
     * It refuses arbitrary IDs and symlinked roots/pack directories.
     */
    suspend fun removeApprovedVoicePack(release: DesktopNarrationVoicePackRelease): Boolean =
        withContext(Dispatchers.IO) {
            DesktopNarrationVoicePackStorageLock.mutex.withLock {
                if (!DesktopNarrationVoicePackCatalog.isApproved(release)) return@withLock false
                if (Files.isSymbolicLink(voiceRoot) || !Files.exists(voiceRoot)) return@withLock false
                val root = runCatching { voiceRoot.toRealPath() }.getOrNull()
                    ?.takeIf { Files.isDirectory(it) } ?: return@withLock false
                val target = root.resolve(release.voice.id).normalize()
                if (target.parent != root || target == root ||
                    Files.isSymbolicLink(target) || !Files.isDirectory(target)
                ) return@withLock false
                val realTarget = runCatching { target.toRealPath() }.getOrNull()
                    ?: return@withLock false
                if (realTarget.parent != root) return@withLock false

                Files.walk(realTarget).use { paths ->
                    paths.sorted(Comparator.reverseOrder()).forEach { entry ->
                        if (entry != realTarget && !entry.normalize().startsWith(realTarget)) {
                            error("Voice removal encountered a path outside its pack directory.")
                        }
                        Files.deleteIfExists(entry)
                    }
                }
                true
            }
        }

    private fun sha256(path: Path): String {
        val digest = MessageDigest.getInstance("SHA-256")
        BufferedInputStream(FileInputStream(path.toFile())).use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}

/** One verified voice shown in the local voice-pack inventory. */
internal data class DesktopNarrationVoicePackInventoryItem(
    val voice: DesktopNarrationVoicePack,
    val version: String,
    val directory: Path,
    val bytesInstalled: Long,
)

/** Unrecognised folders are counted but never presented as available voices. */
internal data class DesktopNarrationVoicePackInventory(
    val installed: List<DesktopNarrationVoicePackInventoryItem>,
    val ignoredUntrustedDirectoryCount: Int,
)
