package com.shadecode.student.desktop

import java.io.BufferedInputStream
import java.io.FileInputStream
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Runtime admission gate. A folder on disk is not an installed voice merely
 * because its expected filenames exist: every file must match an approved,
 * rights-cleared release before metadata is exposed to the synthesis engine.
 */
internal class DesktopNarrationVoicePackRuntimeRegistry(
    private val voiceRoot: Path,
    private val approvedReleases: List<DesktopNarrationVoicePackRelease> =
        DesktopNarrationVoicePackCatalog.allApproved(),
) {
    suspend fun loadVerifiedVoicePacks(): List<DesktopNarrationVoicePack> = withContext(Dispatchers.IO) {
        val root = runCatching {
            require(!Files.isSymbolicLink(voiceRoot))
            if (!Files.exists(voiceRoot)) return@withContext emptyList()
            voiceRoot.toRealPath().also { require(Files.isDirectory(it)) }
        }.getOrElse { return@withContext emptyList() }

        approvedReleases.asSequence()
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
