package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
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
import java.util.concurrent.ConcurrentHashMap

internal enum class VoicePackAsset(val fileName: String, val maximumBytes: Long) {
    MODEL("model.onnx", 512L * 1024 * 1024),
    TOKENS("tokens.txt", 16L *  1024 * 1024),
    LEXICON("lexicon.txt", 64L * 1024 * 1024),
}

/**
 * Installs only assets whose bytes match the hashes in an authenticated,
 * production-eligible release. Asset locations are transport hints: SHA-256
 * pins in the signed release remain the content trust anchor.
 */
internal class VoicePackInstallManager(
    private val rootDirectory: Path = DesktopAppPaths.dataDirectory().resolve("voice-packs"),
    private val fetchAsset: suspend (URI, Path, Long) -> Unit = ::downloadHttpsAsset,
) {
    suspend fun install(
        release: DesktopNarrationVoicePackRelease,
        assetLocations: Map<VoicePackAsset, URI>,
        licenceAccepted: Boolean,
    ): Path = withContext(Dispatchers.IO) {
        require(licenceAccepted) {
            "The voice-pack model and dataset licences must be reviewed and accepted before download."
        }
        release.requireProductionEligible()
        require(assetLocations.keys == VoicePackAsset.entries.toSet()) {
            "A model, tokens and lexicon asset location are required."
        }
        val signedLocations = mapOf(
            VoicePackAsset.MODEL to URI(release.modelUrl),
            VoicePackAsset.TOKENS to URI(release.tokensUrl),
            VoicePackAsset.LEXICON to URI(release.lexiconUrl),
        )
        assetLocations.values.forEach(::requireSafeHttpsUri)
        require(assetLocations == signedLocations) {
            "Asset locations must exactly match the authenticated catalogue URLs."
        }
        val expectedSizes = mapOf(
            VoicePackAsset.MODEL to release.modelSizeBytes,
            VoicePackAsset.TOKENS to release.tokensSizeBytes,
            VoicePackAsset.LEXICON to release.lexiconSizeBytes,
        )

        val root = rootDirectory.toAbsolutePath().normalize()
        val packRoot = root.resolve(release.id).normalize()
        require(packRoot.startsWith(root)) { "Voice-pack identity escapes the installation directory." }
        val destination = packRoot.resolve(release.version).normalize()
        require(destination.startsWith(packRoot)) { "Voice-pack version escapes its installation directory." }
        // A process-wide per-pack lock serializes installs even when separate
        // manager instances are created by independent UI actions.
        installLock(packRoot).withLock {
        // Check existing path components before creating descendants. Creating
        // packRoot first would follow a symlinked root and write outside the
        // application data directory before the later check could reject it.
        if (Files.exists(root, LinkOption.NOFOLLOW_LINKS)) {
            require(!Files.isSymbolicLink(root)) {
                "Refusing to install through a symbolic-link voice-pack root."
            }
        }
        Files.createDirectories(root)
        require(Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS) && !Files.isSymbolicLink(root)) {
            "Voice-pack root is not a real directory."
        }
        if (Files.exists(packRoot, LinkOption.NOFOLLOW_LINKS)) {
            require(!Files.isSymbolicLink(packRoot)) {
                "Refusing to install through a symbolic-link voice-pack directory."
            }
        }
        Files.createDirectories(packRoot)
        require(Files.isDirectory(packRoot, LinkOption.NOFOLLOW_LINKS) && !Files.isSymbolicLink(packRoot)) {
            "Voice-pack installation directory is not a real directory."
        }

        if (isVerifiedInstall(destination, release)) return@withContext destination

        val staging = packRoot.resolve(".staging-${UUID.randomUUID()}")
        Files.createDirectory(staging)
        try {
            val expectedHashes = mapOf(
                VoicePackAsset.MODEL to release.modelSha256,
                VoicePackAsset.TOKENS to release.tokensSha256,
                VoicePackAsset.LEXICON to release.lexiconSha256,
            )
            for (asset in VoicePackAsset.entries) {
                currentCoroutineContext().ensureActive()
                val target = staging.resolve(asset.fileName)
                fetchAsset(assetLocations.getValue(asset), target, asset.maximumBytes)
                require(Files.isRegularFile(target, LinkOption.NOFOLLOW_LINKS)) {
                    "Downloaded voice-pack asset is missing or is not a regular file."
                }
                require(Files.size(target) == expectedSizes.getValue(asset)) {
                    "Downloaded ${asset.name.lowercase()} asset does not match its signed byte length."
                }
                require(sha256(target) == expectedHashes.getValue(asset)) {
                    "Downloaded ${asset.name.lowercase()} asset failed SHA-256 verification."
                }
            }
            writeManifest(staging, release)
            require(isVerifiedInstall(staging, release)) {
                "The staged voice pack failed its final integrity check."
            }

            var backup: Path? = null
            if (Files.exists(destination, LinkOption.NOFOLLOW_LINKS)) {
                require(!Files.isSymbolicLink(destination)) { "Refusing to replace a symbolic-link voice-pack directory." }
                backup = packRoot.resolve(".previous-${UUID.randomUUID()}")
                Files.move(destination, backup, StandardCopyOption.ATOMIC_MOVE)
            }
            try {
                Files.move(staging, destination, StandardCopyOption.ATOMIC_MOVE)
            } catch (failure: Throwable) {
                if (backup != null && Files.exists(backup, LinkOption.NOFOLLOW_LINKS) &&
                    !Files.exists(destination, LinkOption.NOFOLLOW_LINKS)
                ) {
                    Files.move(backup, destination, StandardCopyOption.ATOMIC_MOVE)
                }
                throw failure
            }
            backup?.let { previous -> runCatching { deleteTree(previous) } }
            destination
        } finally {
            if (Files.exists(staging, LinkOption.NOFOLLOW_LINKS)) deleteTree(staging)
        }
        }
    }

    /**
     * Removes only the exact version named by a previously authenticated release.
     * The on-disk manifest identity is checked before deletion; asset corruption
     * does not prevent a learner from removing that same installed version.
     */
    suspend fun remove(release: DesktopNarrationVoicePackRelease): Boolean = withContext(Dispatchers.IO) {
        val root = rootDirectory.toAbsolutePath().normalize()
        val packRoot = root.resolve(release.id).normalize()
        require(packRoot.startsWith(root)) { "Voice-pack identity escapes the installation directory." }
        val destination = packRoot.resolve(release.version).normalize()
        require(destination.startsWith(packRoot)) { "Voice-pack version escapes its installation directory." }

        installLock(packRoot).withLock {
            if (!Files.exists(destination, LinkOption.NOFOLLOW_LINKS)) return@withLock false
            require(!Files.isSymbolicLink(root) && !Files.isSymbolicLink(packRoot) && !Files.isSymbolicLink(destination)) {
                "Refusing to remove a voice pack through a symbolic-link path."
            }
            require(Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS) &&
                Files.isDirectory(packRoot, LinkOption.NOFOLLOW_LINKS) &&
                Files.isDirectory(destination, LinkOption.NOFOLLOW_LINKS)
            ) { "Voice-pack removal path is not a real directory." }

            val manifest = destination.resolve("voice-pack.properties")
            require(Files.isRegularFile(manifest, LinkOption.NOFOLLOW_LINKS) && !Files.isSymbolicLink(manifest)) {
                "Cannot verify the installed voice-pack identity for removal."
            }
            val properties = Properties().also { value -> Files.newInputStream(manifest).use(value::load) }
            val expectedKeys = setOf(
                "id", "version", "languageTag", "modelSha256", "tokensSha256", "lexiconSha256",
            )
            require(properties.stringPropertyNames() == expectedKeys &&
                properties.getProperty("id") == release.id &&
                properties.getProperty("version") == release.version &&
                properties.getProperty("languageTag") == release.languageTag &&
                properties.getProperty("modelSha256") == release.modelSha256 &&
                properties.getProperty("tokensSha256") == release.tokensSha256 &&
                properties.getProperty("lexiconSha256") == release.lexiconSha256
            ) { "Installed voice-pack manifest does not match the selected release." }

            deleteTree(destination)
            val remaining = Files.list(packRoot).use { it.findAny().isPresent }
            if (!remaining) Files.deleteIfExists(packRoot)
            true
        }
    }

    fun isVerifiedInstall(directory: Path, release: DesktopNarrationVoicePackRelease): Boolean {
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS) || Files.isSymbolicLink(directory)) return false
        val expected = mapOf(
            VoicePackAsset.MODEL to release.modelSha256,
            VoicePackAsset.TOKENS to release.tokensSha256,
            VoicePackAsset.LEXICON to release.lexiconSha256,
        )
        val manifest = directory.resolve("voice-pack.properties")
        if (!Files.isRegularFile(manifest, LinkOption.NOFOLLOW_LINKS) || Files.isSymbolicLink(manifest)) {
            return false
        }
        val properties = runCatching {
            Properties().also { value -> Files.newInputStream(manifest).use(value::load) }
        }.getOrNull() ?: return false
        val expectedManifestKeys = setOf(
            "id", "version", "languageTag", "modelSha256", "tokensSha256", "lexiconSha256",
        )
        val actualManifestKeys = properties.stringPropertyNames()
        val manifestMatches = actualManifestKeys == expectedManifestKeys &&
            properties.getProperty("id") == release.id &&
            properties.getProperty("version") == release.version &&
            properties.getProperty("languageTag") == release.languageTag &&
            properties.getProperty("modelSha256") == release.modelSha256 &&
            properties.getProperty("tokensSha256") == release.tokensSha256 &&
            properties.getProperty("lexiconSha256") == release.lexiconSha256
        val expectedFiles = expected.keys.map { it.fileName }.toSet() + "voice-pack.properties"
        val actualFiles = runCatching {
            Files.list(directory).use { paths -> paths.map { it.fileName.toString() }.toList().toSet() }
        }.getOrNull() ?: return false
        return manifestMatches && actualFiles == expectedFiles && expected.all { (asset, hash) ->
            val file = directory.resolve(asset.fileName)
            Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) &&
                !Files.isSymbolicLink(file) &&
                runCatching { Files.size(file) in 1..asset.maximumBytes && sha256(file) == hash }.getOrDefault(false)
        }
    }

    private fun writeManifest(directory: Path, release: DesktopNarrationVoicePackRelease) {
        val properties = Properties().apply {
            setProperty("id", release.id)
            setProperty("version", release.version)
            setProperty("languageTag", release.languageTag)
            setProperty("modelSha256", release.modelSha256)
            setProperty("tokensSha256", release.tokensSha256)
            setProperty("lexiconSha256", release.lexiconSha256)
        }
        Files.newOutputStream(directory.resolve("voice-pack.properties"), StandardOpenOption.CREATE_NEW).use {
            properties.store(it, "Shadecode Student verified voice pack")
        }
    }

    private fun requireSafeHttpsUri(uri: URI) {
        require(uri.scheme.equals("https", ignoreCase = true) &&
            !uri.host.isNullOrBlank() &&
            uri.userInfo == null &&
            uri.fragment == null
        ) { "Voice-pack asset URLs must be absolute HTTPS URLs without credentials or fragments." }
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

    private suspend fun downloadHttpsAsset(uri: URI, target: Path, maximumBytes: Long) {
        val connection = uri.toURL().openConnection() as? HttpURLConnection
            ?: throw IllegalArgumentException("Unsupported voice-pack asset transport.")
        try {
            connection.connectTimeout = 30_000
            connection.readTimeout = 120_000
            connection.instanceFollowRedirects = false
            connection.requestMethod = "GET"
            connection.connect()
            require(connection.responseCode == HttpURLConnection.HTTP_OK) {
                "Voice-pack asset server returned HTTP ${connection.responseCode}."
            }
            val declaredLength = connection.contentLengthLong
            require(declaredLength == -1L || declaredLength in 1..maximumBytes) {
                "Voice-pack asset declares an invalid or excessive content length."
            }
            connection.inputStream.use { input ->
                Files.newOutputStream(target, StandardOpenOption.CREATE_NEW).use { output ->
                    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                    var total = 0L
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= maximumBytes) { "Voice-pack asset exceeds its download limit." }
                        output.write(buffer, 0, count)
                    }
                    require(total > 0L && (declaredLength == -1L || total == declaredLength)) {
                        "Voice-pack asset download was empty or incomplete."
                    }
                }
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun installLock(packRoot: Path): Mutex =
        INSTALL_LOCKS.computeIfAbsent(packRoot) { Mutex() }

    private fun deleteTree(path: Path) {
        if (!Files.exists(path, LinkOption.NOFOLLOW_LINKS)) return
        Files.walk(path).use { paths ->
            paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
        }
    }

    private companion object {
        val INSTALL_LOCKS = ConcurrentHashMap<Path, Mutex>()
    }
}
