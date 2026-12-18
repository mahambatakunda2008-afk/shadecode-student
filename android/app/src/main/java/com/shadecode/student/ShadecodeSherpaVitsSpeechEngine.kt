package com.shadecode.student

import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import java.io.File

/**
 * Runtime adapter for an explicitly approved, locally installed Sherpa-ONNX VITS pack.
 *
 * A pack must be selected by a trusted catalog and independently declare its language.
 * This class does not infer language from a model filename and does not make a model
 * eligible for Shona/Ndebele merely because it can technically load.
 */
internal class ShadecodeSherpaVitsSpeechEngine(
    private val modelDirectory: File,
    private val modelFileName: String,
    private val tokensFileName: String = "tokens.txt",
    private val lexiconFileName: String,
    override val engineId: String,
    val declaredLanguageTag: String,
    private val threadCount: Int = 2,
) : ShadecodeAudioEngine, AutoCloseable {
    private val lock = Any()
    private var runtime: OfflineTts? = null

    init {
        require(engineId.isNotBlank() && engineId.length <= 96)
        require(declaredLanguageTag.matches(Regex("[a-z]{2,3}(-[A-Za-z0-9]{2,8})?")))
        require(modelFileName.isSafeModelFileName())
        require(tokensFileName.isSafeModelFileName())
        require(lexiconFileName.isSafeModelFileName())
        require(threadCount in 1..4)
    }

    override val sampleRateHz: Int
        get() = synchronized(lock) { tts().sampleRate() }

    override fun synthesizePcm(text: String): ShortArray? {
        if (text.isBlank() || text.length > MAX_TEXT_CHARS) return null
        return synchronized(lock) {
            // Do not swallow VM-fatal conditions such as OutOfMemoryError.
            val audio = try {
                tts().generate(text)
            } catch (_: Exception) {
                return@synchronized null
            }
            if (audio.sampleRate !in MIN_SAMPLE_RATE..MAX_SAMPLE_RATE) return@synchronized null
            if (audio.samples.isEmpty() ||
                audio.samples.size > audio.sampleRate * MAX_OUTPUT_SECONDS
            ) return@synchronized null
            shadecodeFloatPcmToShort(audio.samples)
        }
    }

    private fun tts(): OfflineTts {
        runtime?.let { return it }
        val root = modelDirectory.canonicalFile
        require(root.isDirectory) { "Offline voice pack is not installed." }
        val model = root.resolve(modelFileName).canonicalFile
        val tokens = root.resolve(tokensFileName).canonicalFile
        require(model.parentFile == root && model.isFile && model.length() > 0L) {
            "Offline voice model is missing."
        }
        require(tokens.parentFile == root && tokens.isFile && tokens.length() > 0L) {
            "Offline voice tokens are missing."
        }
        val lexicon = root.resolve(lexiconFileName).canonicalFile.also { file ->
            require(file.parentFile == root && file.isFile && file.length() > 0L) {
                "Offline voice lexicon is missing. This VITS adapter does not yet accept pre-phonemized input."
            }
        }.absolutePath

        val config = OfflineTtsConfig(
            model = OfflineTtsModelConfig(
                vits = OfflineTtsVitsModelConfig(
                    model = model.absolutePath,
                    tokens = tokens.absolutePath,
                    lexicon = lexicon,
                ),
                numThreads = threadCount,
                debug = false,
                provider = "cpu",
            ),
            maxNumSentences = 1,
        )
        return OfflineTts(config = config).also { created ->
            val rate = created.sampleRate()
            if (rate !in MIN_SAMPLE_RATE..MAX_SAMPLE_RATE) {
                created.release()
                error("Offline voice pack returned an unsupported sample rate.")
            }
            runtime = created
        }
    }

    override fun close() {
        synchronized(lock) {
            runtime?.release()
            runtime = null
        }
    }

    private fun String.isSafeModelFileName(): Boolean =
        isNotBlank() && length <= 128 && this != "." && this != ".." &&
            !contains('/') && !contains('\\') && !contains("..")

    private companion object {
        const val MAX_TEXT_CHARS = MAX_NATIVE_SPEECH_CHUNK_CHARS
        const val MAX_OUTPUT_SECONDS = MAX_NATIVE_SPEECH_CHUNK_SECONDS
        const val MIN_SAMPLE_RATE = 8_000
        const val MAX_SAMPLE_RATE = 48_000
    }
}

internal fun shadecodeFloatPcmToShort(samples: FloatArray): ShortArray {
    if (samples.isEmpty()) return ShortArray(0)
    return ShortArray(samples.size) { index ->
        val value = samples[index]
        if (!value.isFinite()) 0.toShort()
        else if (value <= -1.0f) Short.MIN_VALUE
        else (value.coerceIn(-1.0f, 1.0f) * Short.MAX_VALUE).toInt().toShort()
    }
}
