package com.shadecode.student.desktop

import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption


/** Narrow seam so the install gate can be tested without network access. */
internal interface VoicePackCatalogueProvider {
    fun refresh(): DesktopNarrationVoicePackCatalogue
    fun loadCached(): DesktopNarrationVoicePackCatalogue?
}

/**
 * Retrieves a signed voice catalogue and stores only fully authenticated envelopes.
 *
 * The endpoint and trust store are deliberately injected by the application. This
 * class ships no production URL or signing key. The cache is untrusted storage:
 * every cached envelope is signature-checked and parsed again when read.
 */
internal class VoicePackCatalogueSource(
    private val endpoint: URI?,
    private val loader: SignedVoicePackCatalogueLoader,
    private val cacheFile: Path,
    private val connectionFactory: (URL) -> HttpURLConnection = {
        it.openConnection() as HttpURLConnection
    },
) : VoicePackCatalogueProvider {
    val isConfigured: Boolean get() = endpoint != null

    init {
        endpoint?.let(::requireSafeEndpoint)
    }

    /** Fetches, authenticates, parses and then atomically caches the envelope. */
    override fun refresh(): DesktopNarrationVoicePackCatalogue {
        val configuredEndpoint = endpoint
            ?: throw IllegalStateException("Voice catalogue endpoint is not configured.")
        val connection = connectionFactory(configuredEndpoint.toURL())
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = CONNECT_TIMEOUT_MS
            connection.readTimeout = READ_TIMEOUT_MS
            connection.requestMethod = "GET"
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("Cache-Control", "no-cache")
            connection.connect()

            require(connection.responseCode == HttpURLConnection.HTTP_OK) {
                "Voice catalogue server returned HTTP ${connection.responseCode}; redirects and non-200 responses are not accepted."
            }
            val declaredLength = connection.getHeaderFieldLong("Content-Length", -1L)
            require(declaredLength <= MAX_ENVELOPE_BYTES) {
                "Voice catalogue response exceeds the size limit."
            }
            val envelopeBytes = connection.inputStream.use { readBounded(it, MAX_ENVELOPE_BYTES) }
            require(declaredLength < 0 || envelopeBytes.size.toLong() == declaredLength) {
                "Voice catalogue response length does not match Content-Length."
            }

            // Authentication and strict parsing must succeed before any cache write.
            val catalogue = loader.load(envelopeBytes)
            writeVerifiedCache(envelopeBytes)
            return catalogue
        } finally {
            connection.disconnect()
        }
    }

    /** Returns null when no cache exists. Existing cache content is never trusted without re-verification. */
    override fun loadCached(): DesktopNarrationVoicePackCatalogue? {
        if (!Files.exists(cacheFile, LinkOption.NOFOLLOW_LINKS)) return null
        requireSafeCachePath()
        require(!Files.isSymbolicLink(cacheFile)) { "Voice catalogue cache must not be a symbolic link." }
        val size = Files.size(cacheFile)
        require(size in 1..MAX_ENVELOPE_BYTES.toLong()) {
            "Cached voice catalogue is empty or exceeds the size limit."
        }
        return loader.load(Files.readAllBytes(cacheFile))
    }

    private fun writeVerifiedCache(bytes: ByteArray) {
        require(bytes.isNotEmpty() && bytes.size <= MAX_ENVELOPE_BYTES) {
            "Voice catalogue cache payload is empty or too large."
        }
        requireSafeCachePath()
        val parent = cacheFile.toAbsolutePath().normalize().parent
            ?: throw IllegalArgumentException("Voice catalogue cache needs a parent directory.")
        Files.createDirectories(parent)
        require(!Files.isSymbolicLink(parent)) { "Voice catalogue cache directory must not be a symbolic link." }
        require(!Files.isSymbolicLink(cacheFile)) { "Voice catalogue cache must not be a symbolic link." }

        val temporary = Files.createTempFile(parent, ".voice-catalogue-", ".tmp")
        try {
            Files.write(
                temporary,
                bytes,
                StandardOpenOption.WRITE,
                StandardOpenOption.TRUNCATE_EXISTING,
            )
            // Re-verify the exact bytes immediately before replacing the cache.
            loader.load(Files.readAllBytes(temporary))
            require(!Files.isSymbolicLink(cacheFile)) {
                "Voice catalogue cache must not be a symbolic link."
            }
            Files.move(
                temporary,
                cacheFile,
                StandardCopyOption.ATOMIC_MOVE,
                StandardCopyOption.REPLACE_EXISTING,
            )
        } finally {
            Files.deleteIfExists(temporary)
        }
    }

    private fun requireSafeCachePath() {
        val absolute = cacheFile.toAbsolutePath().normalize()
        var current: Path? = absolute
        while (current != null) {
            if (Files.exists(current, LinkOption.NOFOLLOW_LINKS)) {
                require(!Files.isSymbolicLink(current)) {
                    "Voice catalogue cache path must not contain symbolic links."
                }
            }
            current = current.parent
        }
    }

    private fun requireSafeEndpoint(uri: URI) {
        require(
            uri.isAbsolute &&
                uri.scheme.equals("https", ignoreCase = true) &&
                !uri.host.isNullOrBlank() &&
                uri.userInfo == null &&
                uri.fragment == null,
        ) {
            "Voice catalogue endpoint must be an absolute HTTPS URL without credentials or fragments."
        }
    }

    private fun readBounded(input: java.io.InputStream, maximumBytes: Int): ByteArray {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            require(output.size().toLong() + count <= maximumBytes) {
                "Voice catalogue response exceeds the size limit."
            }
            output.write(buffer, 0, count)
        }
        return output.toByteArray()
    }

    private companion object {
        const val CONNECT_TIMEOUT_MS = 15_000
        const val READ_TIMEOUT_MS = 30_000
        const val MAX_ENVELOPE_BYTES = 3 * 1024 * 1024
    }
}
