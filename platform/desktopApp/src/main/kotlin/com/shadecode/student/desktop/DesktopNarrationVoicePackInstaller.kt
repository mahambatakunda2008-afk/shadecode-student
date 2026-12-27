package com.shadecode.student.desktop

import java.io.BufferedInputStream
import java.io.FileInputStream
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.UUID
import java.util.zip.ZipFile
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * A release candidate is trusted only when compiled into the application catalogue.
 * Archive metadata cannot grant itself language approval, rights, or consent.
 */
internal data class DesktopNarrationVoicePackRelease(
    val voice: DesktopNarrationVoicePack,
    val version: String,
    val sourceName: String,
    val sourceRevision: String,
    val sourceUrl: String,
    val licenseId: String,
    val licenseName: String,
    val licenseUrl: String,
    val commercialUseAllowed: Boolean,
    val sourceRightsCleared: Boolean,
    val speakerConsentVerified: Boolean,
    val nativeSpeakerReviewerCount: Int,
    val evaluationPassed: Boolean,
    val archiveSha256: String,
    val archiveBytes: Long,
    val fileSha256: Map<String, String>,
) {
    init {
        require(version.matches(Regex("^[A-Za-z0-9._-]{1,40}$")))
        require(sourceName.isNotBlank() && sourceName.length <= 160)
        require(sourceRevision.isNotBlank() && sourceRevision.length <= 160)
        require(sourceUrl.startsWith("https://"))
        require(licenseId.isNotBlank() && licenseId.length <= 120)
        require(licenseName.isNotBlank() && licenseName.length <= 160)
        require(licenseUrl.startsWith("https://"))
        require(nativeSpeakerReviewerCount >= 0)
        require(archiveSha256.matches(Regex("^[a-fA-F0-9]{64}$")))
        require(archiveBytes in 1..MAX_ARCHIVE_BYTES)
        val required = setOf(
            voice.modelFileName,
            voice.tokensFileName,
            voice.lexiconFileName,
            "LICENSE",
        )
        require(required.size == 4 && fileSha256.keys == required) { "Voice release must pin distinct model, tokens, lexicon and licence files." }
        require(fileSha256.values.all { it.matches(Regex("^[a-fA-F0-9]{64}$")) })
    }

    val releaseEligible: Boolean
        get() = commercialUseAllowed &&
            sourceRightsCleared &&
            speakerConsentVerified &&
            nativeSpeakerReviewerCount >= MIN_NATIVE_REVIEWERS &&
            evaluationPassed

    companion object {
        const val MAX_ARCHIVE_BYTES = 750L * 1024L * 1024L
        const val MAX_EXTRACTED_BYTES = 800L * 1024L * 1024L
        const val MAX_ARCHIVE_ENTRIES = 8
        const val MIN_NATIVE_REVIEWERS = 2
    }
}

/** The app must show the licence and obtain an affirmative user action before install. */
internal data class DesktopNarrationVoicePackConsent(
    val packId: String,
    val version: String,
    val licenseId: String,
    val accepted: Boolean,
    val acceptedAtEpochMillis: Long,
)

internal object DesktopNarrationVoicePackCatalog {
    // Deliberately empty. No production voice has cleared the release gate yet.
    private val approvedReleases: List<DesktopNarrationVoicePackRelease> = emptyList()

    fun allApproved(): List<DesktopNarrationVoicePackRelease> = approvedReleases.toList()

    fun isApproved(candidate: DesktopNarrationVoicePackRelease): Boolean =
        approvedReleases.any { it === candidate && it.releaseEligible }
}

internal sealed interface DesktopNarrationVoicePackInstallResult {
    data class Installed(val directory: Path, val bytesInstalled: Long) : DesktopNarrationVoicePackInstallResult
    data class Failed(val safeMessage: String) : DesktopNarrationVoicePackInstallResult
}

/**
 * Installs only a user-selected local ZIP matching a trusted, pinned release.
 * This class intentionally has no network client or URL downloader.
 */
internal object DesktopNarrationVoicePackStorageLock { val mutex = Mutex() }

internal class DesktopNarrationVoicePackInstaller(
    private val voiceRoot: Path,
    private val approvedReleases: List<DesktopNarrationVoicePackRelease> =
        DesktopNarrationVoicePackCatalog.allApproved(),
    private val consentLedger: DesktopNarrationVoicePackConsentLedger =
        DesktopNarrationVoicePackConsentLedger(voiceRoot.resolve(".consent")),
) {
    suspend fun install(
        release: DesktopNarrationVoicePackRelease,
        selectedArchive: Path,
        consent: DesktopNarrationVoicePackConsent,
    ): DesktopNarrationVoicePackInstallResult = withContext(Dispatchers.IO) {
        DesktopNarrationVoicePackStorageLock.mutex.withLock {
        if (approvedReleases.none { it === release && it.releaseEligible }) {
            return@withLock DesktopNarrationVoicePackInstallResult.Failed("This voice pack is not in the trusted release catalogue.")
        }
        if (!consentLedger.hasMatchingAcceptance(release, consent)) {
            return@withLock DesktopNarrationVoicePackInstallResult.Failed("Accept this voice pack's licence before installing it.")
        }

        val suffix = UUID.randomUUID().toString()
        var staging: Path? = null
        var backup: Path? = null
        var target: Path? = null
        try {
            require(!Files.isSymbolicLink(voiceRoot)) { "Voice storage cannot be a symbolic link." }
            Files.createDirectories(voiceRoot)
            val root = voiceRoot.toRealPath()
            require(Files.isDirectory(root) && root.parent != null) { "Voice storage is invalid." }

            require(!Files.isSymbolicLink(selectedArchive)) { "Selected archive cannot be a symbolic link." }
            val archive = selectedArchive.toRealPath()
            require(Files.isRegularFile(archive)) { "Select a regular voice-pack archive." }
            require(Files.size(archive) == release.archiveBytes) { "Voice archive size does not match the reviewed release." }
            require(sha256(archive).equals(release.archiveSha256, ignoreCase = true)) {
                "Voice archive integrity check failed."
            }

            val packId = release.voice.id
            target = root.resolve(packId)
            require(target.parent == root && target != root) { "Voice installation path is invalid." }
            require(!Files.isSymbolicLink(target)) { "Existing voice installation is not a safe directory." }
            staging = root.resolve(".$packId.staging-$suffix")
            backup = root.resolve(".$packId.backup-$suffix")
            Files.createDirectory(staging)

            extractAndVerify(release, archive, staging)

            var movedOld = false
            if (Files.exists(target)) {
                require(Files.isDirectory(target)) { "Existing voice installation is not a directory." }
                move(target, backup)
                movedOld = true
            }
            try {
                move(staging, target)
            } catch (failure: Exception) {
                if (movedOld && Files.exists(backup)) move(backup, target)
                throw failure
            }
            if (Files.exists(backup)) runCatching { deleteTree(backup) }
            val installedBytes = release.fileSha256.keys.sumOf { Files.size(target.resolve(it)) }
            DesktopNarrationVoicePackInstallResult.Installed(target, installedBytes)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            DesktopNarrationVoicePackInstallResult.Failed(
                "Voice pack installation failed. The previous installation was preserved.",
            )
        } finally {
            staging?.let { runCatching { deleteTree(it) } }
            if (backup != null && target != null && Files.exists(backup) && !Files.exists(target)) {
                runCatching { move(backup, target) }
            }
            if (backup != null && target != null && Files.exists(backup) && Files.exists(target)) {
                runCatching { deleteTree(backup) }
            }
        }
        }
    }

    private suspend fun extractAndVerify(
        release: DesktopNarrationVoicePackRelease,
        archive: Path,
        destination: Path,
    ) {
        val expected = release.fileSha256
        val found = mutableSetOf<String>()
        var totalBytes = 0L
        ZipFile(archive.toFile()).use { zip ->
            val entries = zip.entries()
            var entryCount = 0
            while (entries.hasMoreElements()) {
                currentCoroutineContext().ensureActive()
                val entry = entries.nextElement()
                entryCount += 1
                require(entryCount <= DesktopNarrationVoicePackRelease.MAX_ARCHIVE_ENTRIES) {
                    "Voice archive contains too many entries."
                }
                require(!entry.isDirectory) { "Voice archive directories are not accepted." }
                val name = entry.name
                require(name.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")) && name != "..") {
                    "Voice archive contains an unsafe path."
                }
                require(name in expected) { "Voice archive contains an unexpected file." }
                require(found.add(name)) { "Voice archive contains a duplicate file." }
                val output = destination.resolve(name)
                require(output.parent == destination) { "Voice archive path escaped its staging directory." }
                val digest = MessageDigest.getInstance("SHA-256")
                var fileBytes = 0L
                zip.getInputStream(entry).use { input ->
                    Files.newOutputStream(output).use { out ->
                        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                        while (true) {
                            currentCoroutineContext().ensureActive()
                            val count = input.read(buffer)
                            if (count < 0) break
                            fileBytes += count
                            totalBytes += count
                            require(totalBytes <= DesktopNarrationVoicePackRelease.MAX_EXTRACTED_BYTES) {
                                "Voice archive expands beyond the permitted size."
                            }
                            out.write(buffer, 0, count)
                            digest.update(buffer, 0, count)
                        }
                    }
                }
                require(fileBytes > 0L) { "Voice archive contains an empty required file." }
                val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
                require(actualHash.equals(expected.getValue(name), ignoreCase = true)) {
                    "Voice file integrity check failed."
                }
            }
        }
        require(found == expected.keys) { "Voice archive is missing one or more required files." }
    }

    private suspend fun sha256(path: Path): String {
        val digest = MessageDigest.getInstance("SHA-256")
        BufferedInputStream(FileInputStream(path.toFile())).use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            while (true) {
                currentCoroutineContext().ensureActive()
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun move(source: Path, destination: Path) {
        try {
            Files.move(source, destination, StandardCopyOption.ATOMIC_MOVE)
        } catch (_: AtomicMoveNotSupportedException) {
            Files.move(source, destination)
        }
    }

    private fun deleteTree(path: Path) {
        if (!Files.exists(path)) return
        Files.walk(path).use { paths ->
            paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
        }
    }
}
