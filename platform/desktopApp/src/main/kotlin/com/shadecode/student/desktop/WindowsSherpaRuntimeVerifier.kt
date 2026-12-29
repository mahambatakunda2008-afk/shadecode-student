package com.shadecode.student.desktop

import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.security.MessageDigest
import java.util.Properties

/**
 * Fails closed unless the normalized per-user runtime matches the pinned
 * Sherpa-ONNX Windows x64 CLI payload's verified dependency files.
 *
 * The upstream archive hash is checked by the installer before extraction.
 * This verifier checks installed DLL integrity and the CLI executable hash
 * recorded by the installer after verifying the complete pinned archive.
 */
internal object WindowsSherpaRuntimeVerifier {
    private const val EXECUTABLE_NAME = "sherpa-onnx-offline-tts.exe"
    private const val EXECUTABLE_BYTES = 3_115_008L

    private val DLL_PINS = listOf(
        RuntimeDllPin(
            fileName = "onnxruntime.dll",
            bytes = 17_799_168L,
            sha256 = "7f66f939a881baf4f46a2216496798edf4a1429878b646d12674aa62f27d8a25",
        ),
        RuntimeDllPin(
            fileName = "onnxruntime_providers_shared.dll",
            bytes = 104_960L,
            sha256 = "551d0e1fe4c227d8542314ba718d52f4379e0c7bfe729a37c59833a884e27b4d",
        ),
    )

    fun verify(directory: Path): Boolean =
        verify(directory, EXECUTABLE_BYTES, DLL_PINS, requireInstallerManifest = true)

    internal fun verify(
        directory: Path,
        executableBytes: Long,
        dllPins: List<RuntimeDllPin>,
        requireInstallerManifest: Boolean = false,
    ): Boolean = runCatching {
        val root = directory.toAbsolutePath().normalize()
        require(Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS))

        val executable = root.resolve(EXECUTABLE_NAME)
        require(Files.isRegularFile(executable, LinkOption.NOFOLLOW_LINKS))
        require(Files.size(executable) == executableBytes)
        if (requireInstallerManifest) {
            val manifest = root.resolve("runtime.properties")
            require(Files.isRegularFile(manifest, LinkOption.NOFOLLOW_LINKS))
            val properties = Properties().apply {
                Files.newInputStream(manifest).use { input -> load(input) }
            }
            require(properties.getProperty("runtime") == "sherpa-onnx-cli")
            require(properties.getProperty("version") == "2.0.4")
            require(properties.getProperty("platform") == "windows-x64")
            require(properties.getProperty("archive.sha256") ==
                "111d4a471e049b65137bef589837f4fdcab4d4732cc4e4a7f2412f16063d41bc")
            val recordedExecutableHash = properties.getProperty("executable.sha256")
            require(recordedExecutableHash.matches(Regex("[a-f0-9]{64}")))
            require(sha256(executable) == recordedExecutableHash)
        }

        val expectedNames = dllPins.map { it.fileName }.toSet()
        require(expectedNames.size == dllPins.size)
        val actualNames = Files.list(root).use { entries ->
            entries
                .filter { Files.isRegularFile(it, LinkOption.NOFOLLOW_LINKS) }
                .map { it.fileName.toString() }
                .filter { it.endsWith(".dll", ignoreCase = true) }
                .toList()
                .toSet()
        }
        require(actualNames == expectedNames)

        dllPins.all { pin ->
            val file = root.resolve(pin.fileName)
            Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) &&
                Files.size(file) == pin.bytes &&
                sha256(file) == pin.sha256
        }
    }.getOrDefault(false)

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
        return digest.digest().joinToString("") { byte -> "%02x".format(byte) }
    }
}

internal data class RuntimeDllPin(
    val fileName: String,
    val bytes: Long,
    val sha256: String,
)
