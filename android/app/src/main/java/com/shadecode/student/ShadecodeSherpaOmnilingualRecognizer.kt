package com.shadecode.student

import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineOmnilingualAsrCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineStream
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * First real offline ASR adapter. The runtime is in the APK; the large model
 * pack is installed separately in app-private storage.
 *
 * Omnilingual CTC currently returns utterance text, not reliable word-level
 * language hypotheses. This adapter deliberately reports no partial or
 * word-level evidence. Language support is restricted to the first evaluated
 * programme languages, not every language in the model's inventory.
 */
internal class ShadecodeSherpaOmnilingualRecognizer(
    private val modelDirectory: File,
    private val numThreads: Int = 2,
) : ShadecodeSpeechRecognizer, ShadecodeSpeechEngineReadiness {
    init {
        require(numThreads in 1..8)
    }

    override val capabilities = ShadecodeSpeechRecognitionCapabilities(
        runtime = ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE,
        supportedLanguages = setOf(
            ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
            ShadecodeSpeechLanguage.SHONA,
        ),
        supportsPartialResults = false,
        supportsWordTimestamps = false,
        supportsWordLanguageHypotheses = false,
    )

    override val isReady: Boolean
        get() = File(modelDirectory, MODEL_FILENAME).isFile &&
            File(modelDirectory, TOKENS_FILENAME).isFile

    private val inferenceMutex = Mutex()
    private var recognizer: OfflineRecognizer? = null

    override suspend fun recognize(
        audio: ShadecodeSpeechAudioInput,
        request: ShadecodeSpeechRecognitionRequest,
        partialResults: ShadecodeSpeechPartialResultListener?,
    ): ShadecodeSpeechRecognitionOutcome {
        ShadecodeSpeechRecognitionPolicy.validate(request, capabilities)?.let {
            return ShadecodeSpeechRecognitionOutcome.Failure(it)
        }
        if (request.requireWordLevelEvidence) {
            return ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.WordLevelEvidenceUnavailable,
            )
        }

        val modelFile = File(modelDirectory, MODEL_FILENAME)
        val tokensFile = File(modelDirectory, TOKENS_FILENAME)
        if (!modelFile.isFile) {
            return ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.ModelNotInstalled(MODEL_FILENAME),
            )
        }
        if (!tokensFile.isFile) {
            return ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.ModelNotInstalled(TOKENS_FILENAME),
            )
        }

        return try {
            inferenceMutex.withLock {
                withContext(Dispatchers.IO) {
                    val activeRecognizer = recognizer ?: createRecognizer(modelFile, tokensFile)
                        .also { recognizer = it }
                    require(audio.sampleRateHz == 16_000) {
                        "The offline Omnilingual model requires 16 kHz audio."
                    }
                    val totalSamples = audio.pcm16Mono.size / 2
                    val ranges = shadecodeSpeechChunkRanges(totalSamples, audio.sampleRateHz)
                    val spans = mutableListOf<ShadecodeAudioSpan>()
                    for (range in ranges) {
                        val startByte = range.startSample * 2
                        val endByte = range.endSampleExclusive * 2
                        val chunkPcm = audio.pcm16Mono.copyOfRange(startByte, endByte)
                        val stream: OfflineStream = activeRecognizer.createStream()
                        val chunkText = try {
                            stream.acceptWaveform(
                                shadecodePcm16LeToFloat(chunkPcm),
                                sampleRate = audio.sampleRateHz,
                            )
                            activeRecognizer.decode(stream)
                            activeRecognizer.getResult(stream).text.trim()
                        } finally {
                            stream.release()
                        }
                        if (chunkText.isNotBlank()) {
                            val previousText = spans.lastOrNull()?.text.orEmpty()
                            val deduplicated = if (previousText.isBlank()) {
                                chunkText
                            } else {
                                shadecodeRemoveSpeechChunkOverlap(previousText, chunkText)
                            }
                            if (deduplicated.isNotBlank()) {
                                spans += ShadecodeAudioSpan(
                                    text = deduplicated,
                                    startMs = range.startSample * 1_000L / audio.sampleRateHz,
                                    endMs = range.endSampleExclusive * 1_000L / audio.sampleRateHz,
                                    languageTag = null,
                                    confidence = null,
                                )
                            }
                        }
                    }
                    if (spans.isEmpty()) {
                        ShadecodeSpeechRecognitionOutcome.Failure(
                            ShadecodeSpeechRecognitionFailure.NoSpeechDetected,
                        )
                    } else {
                        val transcript = ShadecodeAudioTranscript(
                            spans = spans,
                            mode = ShadecodeTranscriptMode.VERBATIM,
                        )
                        val result = ShadecodeSpeechRecognitionResult(
                            transcript = transcript,
                            runtime = ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE,
                            engineId = ENGINE_ID,
                            wordLevelEvidenceAvailable = false,
                        )
                        ShadecodeSpeechRecognitionPolicy.validateResult(
                            request = request,
                            capabilities = capabilities,
                            result = result,
                        )?.let {
                            ShadecodeSpeechRecognitionOutcome.Failure(it)
                        } ?: ShadecodeSpeechRecognitionOutcome.Success(result)
                    }
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.EngineFailure(
                    "On-device speech recognition failed. Check that the speech model pack is valid.",
                ),
            )
        }
    }

    /** Release native model memory when the speech feature is no longer needed. */
    suspend fun release() {
        inferenceMutex.withLock {
            withContext(Dispatchers.IO) {
                recognizer?.release()
                recognizer = null
            }
        }
    }

    private fun createRecognizer(modelFile: File, tokensFile: File): OfflineRecognizer {
        val modelConfig = OfflineModelConfig(
            omnilingual = OfflineOmnilingualAsrCtcModelConfig(
                model = modelFile.absolutePath,
            ),
            tokens = tokensFile.absolutePath,
            numThreads = numThreads,
            provider = "cpu",
        )
        return OfflineRecognizer(
            config = OfflineRecognizerConfig(
                featConfig = FeatureConfig(sampleRate = 16_000, featureDim = 80),
                modelConfig = modelConfig,
            ),
        )
    }

    private companion object {
        const val ENGINE_ID = "sherpa-onnx-omnilingual-ctc-300m-int8"
        const val MODEL_FILENAME = "model.int8.onnx"
        const val TOKENS_FILENAME = "tokens.txt"
    }
}

/** Convert little-endian signed PCM16 samples to the normalized FloatArray sherpa expects. */
internal fun shadecodePcm16LeToFloat(pcm16: ByteArray): FloatArray {
    require(pcm16.isNotEmpty() && pcm16.size % 2 == 0)
    return FloatArray(pcm16.size / 2) { index ->
        val offset = index * 2
        val unsigned = (pcm16[offset].toInt() and 0xff) or
            ((pcm16[offset + 1].toInt() and 0xff) shl 8)
        val signed = if (unsigned >= 0x8000) unsigned - 0x1_0000 else unsigned
        signed / 32768.0f
    }
}
