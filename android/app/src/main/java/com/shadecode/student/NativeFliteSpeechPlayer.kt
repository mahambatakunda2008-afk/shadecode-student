package com.shadecode.student

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** App-owned offline PCM synthesis and playback. No Android TextToSpeech service is used. */
internal object NativeFliteEngine {
    init {
        System.loadLibrary("shadecode_cortex_native")
    }

    external fun nativeSampleRate(): Int
    external fun nativeSynthesize(text: String): ShortArray?
}

internal const val MAX_NATIVE_SPEECH_CHUNK_CHARS = 500
internal const val MAX_NATIVE_SPEECH_CHUNK_SECONDS = 30

internal fun validateNativeSpeechChunks(chunks: List<String>): Boolean =
    chunks.all { it.length <= MAX_NATIVE_SPEECH_CHUNK_CHARS }

internal fun shadecodeUnsignedPlaybackHeadFrames(position: Int): Long =
    position.toLong() and 0xffff_ffffL

internal fun isBoundedNativeSpeechPcm(sampleCount: Int, sampleRateHz: Int): Boolean =
    sampleRateHz in 4_000..48_000 && sampleCount in 1..(sampleRateHz * MAX_NATIVE_SPEECH_CHUNK_SECONDS)

internal interface ShadecodeAudioEngine {
    val engineId: String
    val sampleRateHz: Int
    fun synthesizePcm(text: String): ShortArray?
}

/**
 * Temporary English-only integration adapter. This is not a production
 * Zimbabwean-language voice and must be replaced by evaluated neural voices.
 */
internal class FliteEnglishBaselineEngine : ShadecodeAudioEngine {
    override val engineId: String = "flite-cmu-us-kal-baseline"
    override val sampleRateHz: Int
        get() = NativeFliteEngine.nativeSampleRate()

    override fun synthesizePcm(text: String): ShortArray? =
        NativeFliteEngine.nativeSynthesize(text)
}

internal class NativeOfflineSpeechPlayer(
    private val engine: ShadecodeAudioEngine = FliteEnglishBaselineEngine(),
) : AutoCloseable {
    private val playbackMutex = Mutex()

    @Volatile
    private var activeTrack: AudioTrack? = null

    suspend fun speak(chunks: List<String>) {
        require(validateNativeSpeechChunks(chunks)) {
            "Offline speech sections must be split into bounded chunks."
        }
        playbackMutex.withLock {
            withContext(Dispatchers.IO) {
            val sampleRate = engine.sampleRateHz
            require(sampleRate in 4_000..48_000) { "Embedded speech voice is unavailable." }
            val minBuffer = AudioTrack.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_OUT_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
            )
            check(minBuffer > 0) { "Android audio output is unavailable." }

            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build(),
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                )
                .setBufferSizeInBytes(maxOf(minBuffer, 8_192))
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()

            activeTrack = track
            try {
                track.play()
                var submittedFrames = 0L
                for (chunk in chunks) {
                    currentCoroutineContext().ensureActive()
                    if (chunk.isBlank()) continue
                    val pcm = engine.synthesizePcm(chunk)
                        ?: throw IllegalStateException("The embedded voice could not synthesize this lesson section.")
                    check(isBoundedNativeSpeechPcm(pcm.size, sampleRate)) {
                        "The voice generated an unexpectedly long audio section."
                    }
                    var offset = 0
                    while (offset < pcm.size) {
                        currentCoroutineContext().ensureActive()
                        val written = track.write(
                            pcm,
                            offset,
                            minOf(pcm.size - offset, 4_096),
                            AudioTrack.WRITE_BLOCKING,
                        )
                        check(written > 0) { "Audio playback stopped unexpectedly." }
                        offset += written
                        submittedFrames += written.toLong()
                    }
                }
                // Wait until all submitted mono PCM frames have played before release.
                while (shadecodeUnsignedPlaybackHeadFrames(track.playbackHeadPosition) < submittedFrames) {
                    currentCoroutineContext().ensureActive()
                    delay(12)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } finally {
                if (activeTrack === track) activeTrack = null
                runCatching { track.pause() }
                runCatching { track.flush() }
                runCatching { track.stop() }
                track.release()
            }
            }
        }
    }

    /** Stop current playback immediately. The caller should also cancel its speak job. */
    fun stop() {
        val track = activeTrack ?: return
        runCatching { track.pause() }
        runCatching { track.flush() }
        runCatching { track.stop() }
    }

    override fun close() {
        stop()
        (engine as? AutoCloseable)?.close()
    }
}

/** Compatibility name for existing Student screens while engines are migrated. */
internal typealias NativeFliteSpeechPlayer = NativeOfflineSpeechPlayer
