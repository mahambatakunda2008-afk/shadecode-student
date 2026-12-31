package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.LinkOption
import java.util.Properties

/**
 * Windows x64 offline narration engine backed by Sherpa's self-contained CLI.
 *
 * The CLI is launched as a local process. No shell, cloud speech provider or
 * operating-system TTS fallback is used. Voice packs are supplied by a
 * repository that has already verified provenance, checksums and licence
 * acceptance.
 */
internal class WindowsSherpaCliNarrationEngine(
    runtimeDirectory: Path,
    voicePacksDirectory: Path,
    temporaryDirectory: Path,
    voicePacks: Collection<DesktopNarrationVoicePack>,
    voicePackReleases: Collection<DesktopNarrationVoicePackRelease> = emptyList(),
    defaultVoicePackIdsByLanguage: Map<String, String> = emptyMap(),
    private val processRunner: DesktopNarrationProcessRunner = WindowsSherpaCliProcessRunner(),
    runtimeVerifier: (Path) -> Boolean = WindowsSherpaRuntimeVerifier::verify,
    isWindows: Boolean = System.getProperty("os.name").startsWith("Windows", ignoreCase = true),
) : DesktopNarrationEngine {
    private val runtimeRoot = runtimeDirectory.toAbsolutePath().normalize()
    private val voicePacksRoot = voicePacksDirectory.toAbsolutePath().normalize()
    private val tempRoot = temporaryDirectory.toAbsolutePath().normalize()
    private val executable = runtimeRoot.resolve(EXECUTABLE_NAME)

    private val runtimeAvailable = isWindows && runtimeVerifier(runtimeRoot)

    private data class VoiceInventory(
        val installedVoicePacks: Map<String, ResolvedVoicePack>,
        val capabilities: DesktopNarrationCapabilities,
    )

    @Volatile
    private var inventory = VoiceInventory(
        installedVoicePacks = emptyMap(),
        capabilities = DesktopNarrationCapabilities(
            runtimeId = RUNTIME_ID,
            offline = runtimeAvailable,
            supportedLanguageTags = emptySet(),
            installedVoicePackIds = emptySet(),
        ),
    )

    init {
        refreshInstalledVoicePacks(voicePacks, voicePackReleases, defaultVoicePackIdsByLanguage)
    }

    /**
     * Rebuilds the in-memory voice inventory from caller-supplied profiles and
     * authenticated release records. Each profile must resolve to exactly one
     * installed version directory; ambiguous multi-version installs fail closed.
     *
     * The caller must obtain releases from the signed catalogue and profiles
     * from a separately reviewed model-runtime profile source. This method
     * never trusts the install manifest alone: it rechecks the signed hashes.
     */
    @Synchronized
    /**
     * Preferred production entry point: derive every Sherpa runtime parameter
     * from the same authenticated release record used to verify installed assets.
     */
    fun refreshInstalledVoicePacks(
        voicePackReleases: Collection<DesktopNarrationVoicePackRelease>,
        defaultVoicePackIdsByLanguage: Map<String, String> = emptyMap(),
    ): DesktopNarrationCapabilities = refreshInstalledVoicePacks(
        voicePacks = voicePackReleases.mapNotNull { it.toRuntimeVoicePack() },
        voicePackReleases = voicePackReleases,
        defaultVoicePackIdsByLanguage = defaultVoicePackIdsByLanguage,
    )

    fun refreshInstalledVoicePacks(
        voicePacks: Collection<DesktopNarrationVoicePack>,
        voicePackReleases: Collection<DesktopNarrationVoicePackRelease>,
        defaultVoicePackIdsByLanguage: Map<String, String> = emptyMap(),
    ): DesktopNarrationCapabilities {
        val profiles = voicePacks.associateBy { it.id }.also {
            require(it.size == voicePacks.size) { "Voice-pack IDs must be unique." }
        }
        val eligible = DesktopNarrationVoicePackCatalogue(voicePackReleases).availableReleases()
        val refreshed = if (runtimeAvailable) {
            profiles.mapNotNull { (id, profile) ->
                val candidates = eligible.filter { release ->
                    release.id == id &&
                        release.languageTag == profile.languageTag &&
                        release.modelFormat == "vits" &&
                        Files.isDirectory(voicePacksRoot.resolve(id).resolve(release.version), LinkOption.NOFOLLOW_LINKS)
                }
                // More than one installed version is ambiguous until a
                // version-selection policy is explicitly approved.
                val release = candidates.singleOrNull() ?: return@mapNotNull null
                resolveInstalledVoicePack(profile, release)?.let { id to (release to it) }
            }.toMap()
        } else {
            emptyMap()
        }
        require(defaultVoicePackIdsByLanguage.all { (languageTag, voicePackId) ->
            profiles[voicePackId]?.languageTag == languageTag
        }) {
            "Every default voice pack must be declared for its own language."
        }
        val supportedLanguages = refreshed.values.map { it.second.metadata.languageTag }.toSet()
        val installedIds = refreshed.keys
        val installedDefaults = defaultVoicePackIdsByLanguage.filter { (languageTag, voicePackId) ->
            languageTag in supportedLanguages && voicePackId in installedIds
        }
        val capabilities = DesktopNarrationCapabilities(
            runtimeId = RUNTIME_ID,
            offline = runtimeAvailable,
            supportedLanguageTags = supportedLanguages,
            installedVoicePackIds = installedIds,
            defaultVoicePackIdsByLanguage = installedDefaults,
        )
        inventory = VoiceInventory(
            installedVoicePacks = refreshed.mapValues { it.value.second },
            capabilities = capabilities,
        )
        return capabilities
    }

    override fun capabilities(): DesktopNarrationCapabilities = inventory.capabilities

    override suspend fun synthesize(
        request: DesktopNarrationRequest,
    ): Flow<DesktopNarrationPcmChunk> {
        val currentInventory = inventory
        val capabilities = currentInventory.capabilities
        require(capabilities.offline) {
            "The Windows offline narration runtime is not installed."
        }
        require(capabilities.supports(request)) {
            "No installed offline voice pack supports the requested language and voice."
        }

        val voicePackId = request.voicePackId
            ?: capabilities.defaultVoicePackIdsByLanguage[request.languageTag]
            ?: error("No explicit default voice pack is installed for this language.")
        val voicePack = currentInventory.installedVoicePacks[voicePackId]
            ?: error("The requested offline voice pack is not installed.")
        require(voicePack.metadata.languageTag == request.languageTag) {
            "The requested voice pack does not match the narration language."
        }

        return flow {
            Files.createDirectories(tempRoot)
            val outputWav = Files.createTempFile(tempRoot, "shadecode-narration-", ".wav")
            Files.deleteIfExists(outputWav)
            try {
                processRunner.synthesize(
                    DesktopNarrationProcessRequest(
                        executable = executable,
                        runtimeDirectory = runtimeRoot,
                        modelPath = voicePack.modelPath,
                        tokensPath = voicePack.tokensPath,
                        lexiconPath = voicePack.lexiconPath,
                        outputWavPath = outputWav,
                        text = request.text,
                        speakerId = voicePack.metadata.speakerId,
                    ),
                )

                require(Files.isRegularFile(outputWav)) {
                    "The offline narration process did not create its WAV output."
                }
                for (chunk in Pcm16WavReader.chunks(outputWav, voicePack.metadata.sampleRateHz)) {
                    emit(chunk)
                }
            } finally {
                Files.deleteIfExists(outputWav)
            }
        }.flowOn(Dispatchers.IO)
    }

    private fun resolveInstalledVoicePack(
        voicePack: DesktopNarrationVoicePack,
        release: DesktopNarrationVoicePackRelease,
    ): ResolvedVoicePack? {
        // Reject a redirected pack root itself, not just symlinks below it.
        // Otherwise a valid-looking child directory could resolve outside the
        // app-managed voice-pack location through a symlinked parent.
        if (Files.isSymbolicLink(voicePacksRoot)) return null
        val packRoot = voicePacksRoot.resolve(voicePack.id).normalize()
        if (!packRoot.startsWith(voicePacksRoot) ||
            !Files.isDirectory(packRoot, LinkOption.NOFOLLOW_LINKS) ||
            Files.isSymbolicLink(packRoot)
        ) return null

        val directory = packRoot.resolve(release.version).normalize()
        if (!directory.startsWith(packRoot) ||
            !Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS) ||
            Files.isSymbolicLink(directory)
        ) return null

        if (!manifestMatches(directory, release)) return null

        val model = directory.resolve(voicePack.modelFileName).normalize()
        val tokens = directory.resolve(voicePack.tokensFileName).normalize()
        val lexicon = directory.resolve(voicePack.lexiconFileName).normalize()
        if (!model.startsWith(directory) ||
            !tokens.startsWith(directory) ||
            !lexicon.startsWith(directory)
        ) {
            return null
        }
        if (Files.isSymbolicLink(model) ||
            Files.isSymbolicLink(tokens) ||
            Files.isSymbolicLink(lexicon) ||
            !Files.isRegularFile(model, LinkOption.NOFOLLOW_LINKS) ||
            !Files.isRegularFile(tokens, LinkOption.NOFOLLOW_LINKS) ||
            !Files.isRegularFile(lexicon, LinkOption.NOFOLLOW_LINKS)
        ) {
            return null
        }
        if (sha256(model) != release.modelSha256 ||
            sha256(tokens) != release.tokensSha256 ||
            sha256(lexicon) != release.lexiconSha256
        ) {
            return null
        }

        return ResolvedVoicePack(
            metadata = voicePack,
            modelPath = model,
            tokensPath = tokens,
            lexiconPath = lexicon,
        )
    }


    private fun manifestMatches(
        directory: Path,
        release: DesktopNarrationVoicePackRelease,
    ): Boolean = runCatching {
        val manifestPath = directory.resolve("voice-pack.properties")
        if (!Files.isRegularFile(manifestPath, LinkOption.NOFOLLOW_LINKS) ||
            Files.isSymbolicLink(manifestPath)
        ) return false
        val properties = Properties()
        Files.newInputStream(manifestPath).use(properties::load)
        properties.getProperty("id") == release.id &&
            properties.getProperty("version") == release.version &&
            properties.getProperty("languageTag") == release.languageTag &&
            properties.getProperty("modelSha256") == release.modelSha256 &&
            properties.getProperty("tokensSha256") == release.tokensSha256 &&
            properties.getProperty("lexiconSha256") == release.lexiconSha256
    }.getOrDefault(false)

    private fun sha256(path: Path): String {
        val digest = java.security.MessageDigest.getInstance("SHA-256")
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

    private data class ResolvedVoicePack(
        val metadata: DesktopNarrationVoicePack,
        val modelPath: Path,
        val tokensPath: Path,
        val lexiconPath: Path,
    )

    private companion object {
        const val RUNTIME_ID = "sherpa-onnx-cli-windows-x64"
        const val EXECUTABLE_NAME = "sherpa-onnx-offline-tts.exe"
    }
}
