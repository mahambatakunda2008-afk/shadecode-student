package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import java.net.HttpURLConnection
import java.net.URI
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.security.MessageDigest
import java.util.Properties
import java.util.UUID

/**
 * Installs the pinned Sherpa CLI runtime into the current user's data directory.
 * This installs runtime binaries only, never a voice model or voice pack.
 */
internal class WindowsSherpaRuntimeInstaller(
    private val dataDirectory: Path = DesktopAppPaths.dataDirectory(),
    private val download: ((Path) -> Unit)? = null,
) {
    suspend fun install(runtimeLicenceAccepted: Boolean): Path = withContext(Dispatchers.IO) {
        require(runtimeLicenceAccepted) {
            "The Sherpa-ONNX runtime licence must be reviewed and accepted before installation."
        }
        require(System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
            "The offline narration runtime is currently available only on Windows x64."
        }

        val root = dataDirectory.resolve("speech-engine/windows-x64").toAbsolutePath().normalize()
        Files.createDirectories(root)
        val versionDirectory = root.resolve("$VERSION-$ARCHIVE_SHA256")
        if (WindowsSherpaRuntimeVerifier.verify(versionDirectory)) {
            activate(root, versionDirectory)
            return@withContext versionDirectory
        }

        val staging = root.resolve(".installing-${UUID.randomUUID()}")
        val archive = root.resolve(".download-${UUID.randomUUID()}.tar.bz2")
        Files.createDirectory(staging)
        try {
            if (download == null) downloadPinnedArchive(archive) else download.invoke(archive)
            require(Files.size(archive) == ARCHIVE_BYTES) {
                "The downloaded Sherpa runtime archive has an unexpected size."
            }
            require(sha256(archive) == ARCHIVE_SHA256) {
                "The downloaded Sherpa runtime archive failed SHA-256 verification."
            }

            extractRequiredFiles(archive, staging)
            val executableHash = sha256(staging.resolve(EXECUTABLE_NAME))
            writeManifest(staging, executableHash)
            require(WindowsSherpaRuntimeVerifier.verify(staging)) {
                "The extracted Sherpa runtime failed its installed-file integrity check."
            }

            if (Files.exists(versionDirectory, LinkOption.NOFOLLOW_LINKS)) {
                deleteTree(versionDirectory)
            }
            Files.move(staging, versionDirectory, StandardCopyOption.ATOMIC_MOVE)
            activate(root, versionDirectory)
            versionDirectory
        } finally {
            Files.deleteIfExists(archive)
            if (Files.exists(staging, LinkOption.NOFOLLOW_LINKS)) deleteTree(staging)
        }
    }

    private suspend fun extractRequiredFiles(archive: Path, destination: Path) {
        val expected = mapOf(
            "bin/$EXECUTABLE_NAME" to EXECUTABLE_NAME,
            "lib/onnxruntime.dll" to "onnxruntime.dll",
            "lib/onnxruntime_providers_shared.dll" to "onnxruntime_providers_shared.dll",
        )
        val found = mutableSetOf<String>()
        var expandedBytes = 0L

        BZip2CompressorInputStream(Files.newInputStream(archive).buffered(), true).use { bzip ->
            TarArchiveInputStream(bzip).use { tar ->
                while (true) {
                    currentCoroutineContext().ensureActive()
                    val entry = tar.nextTarEntry ?: break
                    val name = entry.name.replace('\\', '/')
                    val segments = name.split('/').filter { it.isNotEmpty() }
                    require(!name.startsWith("/") && !name.startsWith("//")) {
                        "The Sherpa archive contains an absolute path."
                    }
                    require(segments.none { it == "." || it == ".." }) {
                        "The Sherpa archive contains an unsafe path."
                    }
                    require(!entry.isSymbolicLink && !entry.isLink) {
                        "The Sherpa archive contains a link entry."
                    }
                    if (entry.isDirectory) continue
                    require(entry.isFile) { "The Sherpa archive contains an unsupported entry type." }

                    val relative = when {
                        segments.takeLast(2) == listOf("bin", EXECUTABLE_NAME) -> "bin/$EXECUTABLE_NAME"
                        segments.takeLast(2) == listOf("lib", "onnxruntime.dll") -> "lib/onnxruntime.dll"
                        segments.takeLast(2) == listOf("lib", "onnxruntime_providers_shared.dll") ->
                            "lib/onnxruntime_providers_shared.dll"
                        else -> null
                    }
                    val outputName = relative?.let(expected::get)
                    val output = outputName?.let(destination::resolve)
                    if (output != null) {
                        require(found.add(relative!!)) { "The Sherpa archive contains a duplicate runtime file." }
                        val expectedSize = EXPECTED_FILE_BYTES.getValue(outputName)
                        require(entry.size == expectedSize) { "Unexpected size for $outputName." }
                        Files.newOutputStream(output, StandardOpenOption.CREATE_NEW).use { sink ->
                            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                            var copied = 0L
                            while (true) {
                                currentCoroutineContext().ensureActive()
                                val count = tar.read(buffer)
                                if (count < 0) break
                                copied += count
                                expandedBytes += count
                                require(copied <= expectedSize && expandedBytes <= MAX_EXPANDED_BYTES) {
                                    "The Sherpa archive expands beyond its permitted size."
                                }
                                sink.write(buffer, 0, count)
                            }
                            require(copied == expectedSize) { "Truncated runtime file: $outputName." }
                        }
                    } else {
                        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                        while (true) {
                            currentCoroutineContext().ensureActive()
                            val count = tar.read(buffer)
                            if (count < 0) break
                            expandedBytes += count
                            require(expandedBytes <= MAX_EXPANDED_BYTES) {
                                "The Sherpa archive expands beyond its permitted size."
                            }
                        }
                    }
                }
            }
        }
        require(found == expected.keys) { "The Sherpa archive is missing one or more pinned runtime files." }
    }

    private fun writeManifest(directory: Path, executableHash: String) {
        val properties = Properties().apply {
            setProperty("runtime", "sherpa-onnx-cli")
            setProperty("version", VERSION)
            setProperty("platform", "windows-x64")
            setProperty("archive.sha256", ARCHIVE_SHA256)
            setProperty("executable.sha256", executableHash)
        }
        Files.newOutputStream(directory.resolve(MANIFEST_NAME), StandardOpenOption.CREATE_NEW).use {
            properties.store(it, "Shadecode Student verified Sherpa runtime")
        }
    }

    private fun activate(root: Path, versionDirectory: Path) {
        val pointer = root.resolve("active-runtime.properties")
        val temporary = root.resolve(".active-${UUID.randomUUID()}.tmp")
        val properties = Properties().apply {
            setProperty("runtime.path", versionDirectory.fileName.toString())
            setProperty("runtime.version", VERSION)
        }
        try {
            Files.newOutputStream(temporary, StandardOpenOption.CREATE_NEW).use {
                properties.store(it, "Active verified Shadecode Student narration runtime")
            }
            Files.move(
                temporary,
                pointer,
                StandardCopyOption.REPLACE_EXISTING,
                StandardCopyOption.ATOMIC_MOVE,
            )
        } finally {
            Files.deleteIfExists(temporary)
        }
    }

    private fun deleteTree(path: Path) {
        Files.walk(path).use { entries ->
            entries.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
        }
    }

    private fun downloadPinnedArchive(destination: Path) {
        val connection = URI(ARCHIVE_URL).toURL().openConnection() as HttpURLConnection
        connection.connectTimeout = 30_000
        connection.readTimeout = 120_000
        connection.instanceFollowRedirects = true
        connection.requestMethod = "GET"
        try {
            require(connection.responseCode in 200..299) {
                "The Sherpa runtime download returned HTTP ${connection.responseCode}."
            }
            connection.inputStream.use { input ->
                Files.newOutputStream(destination, StandardOpenOption.CREATE_NEW).use { output ->
                    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                    var total = 0L
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= ARCHIVE_BYTES) { "The Sherpa runtime download is larger than expected." }
                        output.write(buffer, 0, count)
                    }
                }
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun sha256(path: Path): String {
        val digest = MessageDigest.getInstance("SHA-256")
        Files.newInputStream(path).use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private companion object {
        const val VERSION = "2.0.4"
        const val ARCHIVE_BYTES = 33_731_595L
        const val ARCHIVE_SHA256 = "111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc"
        const val ARCHIVE_URL =
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/" +
                "sherpa-onnx-v2.0.4-win-x64-shared-MT-Release.tar.bz2"
        const val EXECUTABLE_NAME = "sherpa-onnx-offline-tts.exe"
        const val MANIFEST_NAME = "runtime.properties"
        const val MAX_EXPANDED_BYTES = 100L * 1024 * 1024
        val EXPECTED_FILE_BYTES = mapOf(
            EXECUTABLE_NAME to 3_115_008L,
            "onnxruntime.dll" to 17_799_168L,
            "onnxruntime_providers_shared.dll" to 104_960L,
        )
    }
}
