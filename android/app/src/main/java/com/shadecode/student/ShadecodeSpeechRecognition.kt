package com.shadecode.student

/**
 * Provider-neutral recognition contract for Shadecode Speech.
 *
 * Implementations must declare whether inference is on-device and whether
 * they can emit word timing/language evidence. A recognizer that returns only
 * a sentence cannot be treated as a word-level code-switch engine.
 */
internal enum class ShadecodeSpeechRecognitionRuntime {
    BUNDLED_ON_DEVICE,
    PLATFORM_ON_DEVICE,
    REMOTE,
}

internal data class ShadecodeSpeechRecognitionCapabilities(
    val runtime: ShadecodeSpeechRecognitionRuntime,
    val supportedLanguages: Set<ShadecodeSpeechLanguage>,
    val supportsPartialResults: Boolean,
    val supportsWordTimestamps: Boolean,
    val supportsWordLanguageHypotheses: Boolean,
    val supportsSpeakerDiarization: Boolean = false,
) {
    init {
        require(supportedLanguages.isNotEmpty())
        require(ShadecodeSpeechLanguage.UNKNOWN !in supportedLanguages)
        require(!supportsWordLanguageHypotheses || supportsWordTimestamps) {
            "Word-level language evidence requires word timestamps."
        }
    }

    val supportsWordLevelCodeSwitching: Boolean
        get() = supportsWordTimestamps && supportsWordLanguageHypotheses

    val isFullyOffline: Boolean
        get() = runtime != ShadecodeSpeechRecognitionRuntime.REMOTE
}

internal data class ShadecodeSpeechRecognitionRequest(
    val preferredLanguages: List<ShadecodeSpeechLanguage>,
    val requireOffline: Boolean = true,
    val requireWordLevelEvidence: Boolean = false,
    /** Online engines may be considered only when this explicit preference is enabled. */
    val allowOnlineEnhancement: Boolean = false,
    /** Opt into online-first quality when connectivity and consent are available. */
    val preferOnlineEnhancement: Boolean = false,
    /** Explicit per-request consent before raw audio may leave the device. */
    val allowAudioUpload: Boolean = false,
    /** Separate consent for transcript/context processing by online services. */
    val allowTranscriptUpload: Boolean = false,
    val contextHint: String? = null,
) {
    init {
        require(preferredLanguages.isNotEmpty())
        require(preferredLanguages.distinct().size == preferredLanguages.size)
        require(ShadecodeSpeechLanguage.UNKNOWN !in preferredLanguages)
        require(!preferOnlineEnhancement || allowOnlineEnhancement)
        require(contextHint == null || contextHint.length <= 240)
    }
}

internal data class ShadecodeSpeechAudioInput(
    val pcm16Mono: ByteArray,
    val sampleRateHz: Int,
) {
    init {
        require(sampleRateHz in 8_000..48_000)
        require(pcm16Mono.isNotEmpty() && pcm16Mono.size <= 10 * 1024 * 1024)
        require(pcm16Mono.size % 2 == 0) { "16-bit PCM input must contain complete samples." }
    }
}

internal data class ShadecodeSpeechRecognitionResult(
    val transcript: ShadecodeAudioTranscript,
    val runtime: ShadecodeSpeechRecognitionRuntime,
    val engineId: String,
    val wordLevelEvidenceAvailable: Boolean,
) {
    init {
        require(engineId.isNotBlank() && engineId.length <= 96)
        require(
            !wordLevelEvidenceAvailable ||
                transcript.spans.all { it.endMs >= it.startMs },
        )
    }
}

internal sealed interface ShadecodeSpeechRecognitionOutcome {
    data class Success(val result: ShadecodeSpeechRecognitionResult) : ShadecodeSpeechRecognitionOutcome
    data class Failure(val reason: ShadecodeSpeechRecognitionFailure) : ShadecodeSpeechRecognitionOutcome
}

internal fun interface ShadecodeSpeechPartialResultListener {
    fun onPartialTranscript(transcript: String)
}

/**
 * Implementations own their inference runtime. Audio is supplied as bounded
 * PCM, and coroutine cancellation must stop inference and release native state.
 */
internal interface ShadecodeSpeechRecognizer {
    val capabilities: ShadecodeSpeechRecognitionCapabilities

    suspend fun recognize(
        audio: ShadecodeSpeechAudioInput,
        request: ShadecodeSpeechRecognitionRequest,
        partialResults: ShadecodeSpeechPartialResultListener? = null,
    ): ShadecodeSpeechRecognitionOutcome
}

internal sealed interface ShadecodeSpeechRecognitionFailure {
    data class UnsupportedLanguages(val languages: Set<ShadecodeSpeechLanguage>) :
        ShadecodeSpeechRecognitionFailure

    data object OfflineEngineUnavailable : ShadecodeSpeechRecognitionFailure
    data object OnlineRecognitionNotPermitted : ShadecodeSpeechRecognitionFailure
    data object NetworkUnavailable : ShadecodeSpeechRecognitionFailure
    data object DataUploadNotPermitted : ShadecodeSpeechRecognitionFailure
    data class ModelNotInstalled(val requiredFile: String) : ShadecodeSpeechRecognitionFailure
    data object NoSpeechDetected : ShadecodeSpeechRecognitionFailure
    data object WordLevelEvidenceUnavailable : ShadecodeSpeechRecognitionFailure
    data class EngineFailure(val safeMessage: String) : ShadecodeSpeechRecognitionFailure
}

/**
 * The app selects an engine only when its declared capabilities satisfy the
 * request. It never silently downgrades an offline request to network speech.
 */
internal object ShadecodeSpeechRecognitionPolicy {
    fun validate(
        request: ShadecodeSpeechRecognitionRequest,
        capabilities: ShadecodeSpeechRecognitionCapabilities,
    ): ShadecodeSpeechRecognitionFailure? {
        val unsupported = request.preferredLanguages.filterNot {
            it in capabilities.supportedLanguages
        }.toSet()
        if (unsupported.isNotEmpty()) {
            return ShadecodeSpeechRecognitionFailure.UnsupportedLanguages(unsupported)
        }
        if (request.requireOffline && !capabilities.isFullyOffline) {
            return ShadecodeSpeechRecognitionFailure.OfflineEngineUnavailable
        }
        if (request.requireWordLevelEvidence && !capabilities.supportsWordLevelCodeSwitching) {
            return ShadecodeSpeechRecognitionFailure.WordLevelEvidenceUnavailable
        }
        return null
    }

    fun validateResult(
        request: ShadecodeSpeechRecognitionRequest,
        capabilities: ShadecodeSpeechRecognitionCapabilities,
        result: ShadecodeSpeechRecognitionResult,
    ): ShadecodeSpeechRecognitionFailure? {
        validate(request, capabilities)?.let { return it }
        if (result.runtime != capabilities.runtime) {
            return ShadecodeSpeechRecognitionFailure.EngineFailure("Recognition runtime did not match declared engine capabilities.")
        }
        if (result.wordLevelEvidenceAvailable && !capabilities.supportsWordLevelCodeSwitching) {
            return ShadecodeSpeechRecognitionFailure.EngineFailure("Engine returned undeclared word-level evidence.")
        }
        if (request.requireWordLevelEvidence && !result.wordLevelEvidenceAvailable) {
            return ShadecodeSpeechRecognitionFailure.WordLevelEvidenceUnavailable
        }
        return null
    }
}
