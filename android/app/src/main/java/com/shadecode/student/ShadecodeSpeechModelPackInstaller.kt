package com.shadecode.student

import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.UUID
import java.util.zip.ZipInputStream
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal enum class ShadecodeSpeechArchiveFormat { ZIP, TAR_BZ2 }

internal data class ShadecodeSpeechModelPackManifest(
    val packId: String,
    val version: String,
    val archiveUrl: String,
    val archiveSha256: String,
    val archiveBytes: Long,
    val archivePrefix: String,
    val fileSha256: Map<String, String>,
    val requiredFiles: Set<String> = fileSha256.keys,
    val archiveFormat: ShadecodeSpeechArchiveFormat = ShadecodeSpeechArchiveFormat.ZIP,
) {
    init {
        require(packId.matches(Regex("[a-z0-9][a-z0-9._-]{2,79}")))
        require(version.matches(Regex("[A-Za-z0-9._-]{1,40}")))
        require(archiveUrl.startsWith("https://"))
        require(archiveSha256.matches(Regex("[a-fA-F0-9]{64}")))
        require(archiveBytes in 1..MAX_ARCHIVE_BYTES)
        require(
            archivePrefix.isEmpty() ||
                (!archivePrefix.startsWith("/") && !archivePrefix.contains('\\') &&
                    !archivePrefix.split('/').dropLast(1).any { it.isBlank() || it == "." || it == ".." } &&
                    archivePrefix.endsWith("/")),
        )
        require(requiredFiles.isNotEmpty())
        require(requiredFiles.all { it.matches(Regex("[A-Za-z0-9._-]{1,120}")) })
        require(fileSha256.keys.all { it in requiredFiles })
        require(fileSha256.values.all { it.matches(Regex("[a-fA-F0-9]{64}")) })
    }
    companion object {
        const val MAX_ARCHIVE_BYTES = 750L * 1024L * 1024L
        const val MAX_EXTRACTED_BYTES = 800L * 1024L * 1024L
    }
}

internal sealed interface ShadecodeSpeechModelInstallResult {
    data class Installed(val directory: File, val bytesInstalled: Long) : ShadecodeSpeechModelInstallResult
    data class Failed(val safeMessage: String) : ShadecodeSpeechModelInstallResult
}

/** Caller must obtain explicit user consent before invoking install(). */
internal class ShadecodeSpeechModelPackInstaller(private val modelRoot: File) {
    companion object {
        // Protect shared partial archives and active model directories across installer instances.
        private val installMutex = Mutex()
    }
    suspend fun install(
        manifest: ShadecodeSpeechModelPackManifest,
        onProgress: (downloadedBytes: Long, totalBytes: Long) -> Unit = { _, _ -> },
    ): ShadecodeSpeechModelInstallResult = withContext(Dispatchers.IO) {
        installMutex.withLock {
        val suffix = UUID.randomUUID().toString()
        val staging = File(modelRoot, "." + manifest.packId + ".staging-" + suffix)
        val archive = File(modelRoot, "." + manifest.packId + "." + manifest.version + ".download.part")
        val target = File(modelRoot, manifest.packId)
        val backup = File(modelRoot, "." + manifest.packId + ".backup-" + suffix)
        try {
            if (!modelRoot.exists() && !modelRoot.mkdirs()) return@withContext ShadecodeSpeechModelInstallResult.Failed("Could not prepare private model storage.")
            require(modelRoot.isDirectory && modelRoot.canonicalFile != File("/").canonicalFile)
            downloadArchive(manifest, archive, onProgress)
            if (!sha256(archive).equals(manifest.archiveSha256, ignoreCase = true)) { archive.delete(); error("Downloaded model failed its integrity check.") }
            require(staging.mkdir()) { "Could not prepare model installation." }
            try {
                extractAndVerify(manifest, archive, staging)
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                archive.delete()
                throw failure
            }
            var movedOld = false
            if (target.exists()) {
                require(target.renameTo(backup)) { "Could not safely replace the existing model." }
                movedOld = true
            }
            if (!staging.renameTo(target)) {
                if (movedOld) backup.renameTo(target)
                error("Could not activate the verified model.")
            }
            if (movedOld) backup.deleteRecursively()
            archive.delete()
            ShadecodeSpeechModelInstallResult.Installed(target, manifest.requiredFiles.sumOf { File(target, it).length() })
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            ShadecodeSpeechModelInstallResult.Failed("Model download or installation failed. The previous installation was left untouched.")
        } finally {
            staging.deleteRecursively()
            if (backup.exists() && !target.exists()) backup.renameTo(target)
            if (backup.exists() && target.exists()) backup.deleteRecursively()
        }
        }
    }

    private suspend fun downloadArchive(
        manifest: ShadecodeSpeechModelPackManifest,
        destination: File,
        onProgress: (Long, Long) -> Unit,
    ) {
        val existingBytes = if (destination.isFile) destination.length() else 0L
        require(existingBytes <= manifest.archiveBytes) { "Partial model download is larger than its manifest." }
        if (existingBytes == manifest.archiveBytes) {
            onProgress(existingBytes, manifest.archiveBytes)
            return
        }
        var currentUrl = URL(manifest.archiveUrl)
        var redirects = 0
        var connection: HttpURLConnection? = null
        while (true) {
            val candidate = (currentUrl.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 15_000
                readTimeout = 30_000
                instanceFollowRedirects = false
                setRequestProperty("Accept", "application/octet-stream")
                if (existingBytes > 0L) setRequestProperty("Range", "bytes=" + existingBytes + "-")
            }
            candidate.connect()
            val code = candidate.responseCode
            if (code in 300..399) {
                val location = candidate.getHeaderField("Location")
                candidate.disconnect()
                require(!location.isNullOrBlank() && redirects < 4) { "Too many or invalid model download redirects." }
                val redirected = URL(currentUrl, location)
                require(redirected.protocol.equals("https", ignoreCase = true)) { "Model download redirect must remain HTTPS." }
                currentUrl = redirected
                redirects += 1
                continue
            }
            connection = candidate
            break
        }
        try {
            val active = requireNotNull(connection)
            val code = active.responseCode
            if (code == 416 && destination.length() == manifest.archiveBytes) return
            require(code == HttpURLConnection.HTTP_OK || code == HttpURLConnection.HTTP_PARTIAL) {
                "Model server did not return a successful response."
            }
            require(code != HttpURLConnection.HTTP_PARTIAL || existingBytes > 0L) { "Model server returned a partial response without a resume request." }
            val append = code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L
            if (append) {
                val range = active.getHeaderField("Content-Range") ?: ""
                val parsedRange = Regex("^bytes (\\d+)-(\\d+)/(\\d+)$").matchEntire(range)
                    ?: error("Model server returned an invalid resume range.")
                val rangeStart = parsedRange.groupValues[1].toLong()
                val rangeEnd = parsedRange.groupValues[2].toLong()
                val rangeTotal = parsedRange.groupValues[3].toLong()
                require(
                    rangeStart == existingBytes &&
                        rangeEnd == manifest.archiveBytes - 1L &&
                        rangeTotal == manifest.archiveBytes,
                ) { "Model server returned a range that did not match the manifest size." }
            }
            val declaredLength = active.contentLengthLong
            val expectedResponseBytes = if (append) manifest.archiveBytes - existingBytes else manifest.archiveBytes
            require(declaredLength <= 0L || declaredLength == expectedResponseBytes) {
                "Model archive size did not match its manifest."
            }
            var received = if (append) existingBytes else 0L
            var lastProgress = received
            BufferedInputStream(active.inputStream).use { input ->
                FileOutputStream(destination, append).use { output ->
                    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val count = input.read(buffer)
                        if (count < 0) break
                        received += count
                        require(received <= manifest.archiveBytes && received <= ShadecodeSpeechModelPackManifest.MAX_ARCHIVE_BYTES) {
                            "Model archive exceeded its declared size."
                        }
                        output.write(buffer, 0, count)
                        if (received - lastProgress >= 1024L * 1024L || received == manifest.archiveBytes) {
                            onProgress(received, manifest.archiveBytes)
                            lastProgress = received
                        }
                    }
                    output.fd.sync()
                }
            }
            require(destination.length() == manifest.archiveBytes) { "Model archive is incomplete." }
        } finally {
            connection?.disconnect()
        }
    }

    private suspend fun extractAndVerify(manifest: ShadecodeSpeechModelPackManifest, archive: File, destination: File) {
        val found = mutableSetOf<String>()
        var extractedBytes = 0L
        when (manifest.archiveFormat) {
            ShadecodeSpeechArchiveFormat.ZIP -> {
                ZipInputStream(BufferedInputStream(FileInputStream(archive))).use { zip ->
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val entry = zip.nextEntry ?: break
                        val relative = relativeArchivePath(manifest, entry.name, entry.isDirectory)
                        if (entry.isDirectory) {
                            require(relative.isEmpty()) { "Unexpected model archive directory." }
                        } else {
                            extractedBytes = extractExpectedFile(
                                manifest, relative, zip, destination, found, extractedBytes,
                                allowAncillaryFiles = false,
                            )
                        }
                        zip.closeEntry()
                    }
                }
            }
            ShadecodeSpeechArchiveFormat.TAR_BZ2 -> {
                TarArchiveInputStream(
                    BZip2CompressorInputStream(BufferedInputStream(FileInputStream(archive))),
                ).use { tar ->
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val entry = tar.nextTarEntry ?: break
                        require(!entry.isSymbolicLink && !entry.isLink &&
                            !entry.isCharacterDevice && !entry.isBlockDevice && !entry.isFIFO) {
                            "Model archive contains a non-regular entry."
                        }
                        val relative = relativeArchivePath(manifest, entry.name, entry.isDirectory)
                        if (!entry.isDirectory && entry.isFile) {
                            extractedBytes = extractExpectedFile(
                                manifest, relative, tar, destination, found, extractedBytes,
                                allowAncillaryFiles = true,
                            )
                        } else {
                            require(entry.isDirectory) { "Model archive contains an unsupported entry." }
                        }
                    }
                }
            }
        }
        require(found == manifest.requiredFiles)
    }

    private fun relativeArchivePath(
        manifest: ShadecodeSpeechModelPackManifest,
        rawName: String,
        isDirectory: Boolean,
    ): String {
        require(!rawName.startsWith("/") && !rawName.contains('\\')) { "Unsafe model archive path." }
        val normalized = rawName.removeSuffix("/")
        require(normalized.isNotBlank() && normalized.split('/').none { it.isBlank() || it == "." || it == ".." }) {
            "Unsafe model archive path."
        }
        if (manifest.archivePrefix.isNotEmpty()) require(rawName.startsWith(manifest.archivePrefix)) {
            "Model archive entry is outside its expected root."
        }
        val relative = if (manifest.archivePrefix.isEmpty()) rawName else rawName.removePrefix(manifest.archivePrefix)
        if (isDirectory && relative.isEmpty()) return ""
        require(relative.isNotBlank()) { "Unexpected empty model archive path." }
        return relative.removeSuffix("/")
    }

    private suspend fun extractExpectedFile(
        manifest: ShadecodeSpeechModelPackManifest,
        relative: String,
        input: InputStream,
        destination: File,
        found: MutableSet<String>,
        alreadyExtractedBytes: Long,
        allowAncillaryFiles: Boolean,
    ): Long {
        if (relative !in manifest.requiredFiles) {
            require(allowAncillaryFiles) { "Unexpected model archive file." }
            return alreadyExtractedBytes
        }
        require(found.add(relative)) { "Duplicate model file." }
        val output = File(destination, relative)
        require(output.canonicalFile.parentFile == destination.canonicalFile)
        val expectedHash = manifest.fileSha256[relative]
        val digest = expectedHash?.let { MessageDigest.getInstance("SHA-256") }
        var extractedBytes = alreadyExtractedBytes
        FileOutputStream(output).use { fileOut ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            while (true) {
                currentCoroutineContext().ensureActive()
                val count = input.read(buffer)
                if (count < 0) break
                extractedBytes += count
                require(extractedBytes <= ShadecodeSpeechModelPackManifest.MAX_EXTRACTED_BYTES)
                digest?.update(buffer, 0, count)
                fileOut.write(buffer, 0, count)
            }
            fileOut.fd.sync()
        }
        if (expectedHash != null && digest != null) {
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            require(actual.equals(expectedHash, ignoreCase = true))
        }
        return extractedBytes
    }

    private suspend fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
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
}