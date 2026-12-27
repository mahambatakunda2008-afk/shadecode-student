package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.withContext
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import javax.sound.sampled.SourceDataLine

/**
 * Narrow app-owned PCM output boundary. Implementations must accept complete
 * PCM16 little-endian mono frames and release their device resources on close.
 */
internal interface DesktopPcm16AudioOutput : AutoCloseable {
    fun start(sampleRateHz: Int)
    fun write(pcm16LittleEndian: ByteArray)
    fun pause()
    fun resume()
    fun finish()
    override fun close()
}

internal fun interface DesktopPcm16AudioOutputFactory {
    fun create(): DesktopPcm16AudioOutput
}

/** Java Sound implementation. No OS speech API or cloud service is involved. */
internal class JavaSoundPcm16AudioOutput : DesktopPcm16AudioOutput {
    private var line: SourceDataLine? = null

    override fun start(sampleRateHz: Int) {
        check(line == null) { "Audio output is already open." }
        require(sampleRateHz in 8_000..48_000) { "Unsupported PCM sample rate." }
        val format = AudioFormat(sampleRateHz.toFloat(), 16, 1, true, false)
        val opened = AudioSystem.getSourceDataLine(format)
        opened.open(format)
        opened.start()
        line = opened
    }

    override fun write(pcm16LittleEndian: ByteArray) {
        val active = checkNotNull(line) { "Audio output is not open." }
        var offset = 0
        while (offset < pcm16LittleEndian.size) {
            val written = active.write(pcm16LittleEndian, offset, pcm16LittleEndian.size - offset)
            check(written > 0) { "Audio output stopped accepting PCM data." }
            offset += written
        }
    }

    override fun pause() {
        checkNotNull(line) { "Audio output is not open." }.stop()
    }

    override fun resume() {
        checkNotNull(line) { "Audio output is not open." }.start()
    }

    override fun finish() {
        line?.drain()
    }

    override fun close() {
        val active = line ?: return
        line = null
        runCatching { active.stop() }
        runCatching { active.flush() }
        active.close()
    }
}

/**
 * Consumes one bounded synthesis stream and sends it to the app-owned audio
 * device. A single call owns one playback session; cancellation or any invalid
 * chunk closes the device. Pause/resume/stop are exposed through the output
 * boundary so a window-level controller can coordinate them with its Job.
 */
internal class DesktopNarrationPcmPlayback(
    private val outputFactory: DesktopPcm16AudioOutputFactory =
        DesktopPcm16AudioOutputFactory { JavaSoundPcm16AudioOutput() },
) {
    suspend fun play(chunks: Flow<DesktopNarrationPcmChunk>) = withContext(Dispatchers.IO) {
        val output = outputFactory.create()
        var expectedSequence = 0
        var sampleRateHz: Int? = null
        var sawLastChunk = false
        var started = false
        try {
            chunks.collect { chunk ->
                currentCoroutineContext().ensureActive()
                check(!sawLastChunk) { "Narration emitted data after its final chunk." }
                check(chunk.sequenceNumber == expectedSequence) {
                    "Narration chunks arrived out of sequence."
                }
                val expectedRate = sampleRateHz
                if (expectedRate == null) {
                    sampleRateHz = chunk.sampleRateHz
                    output.start(chunk.sampleRateHz)
                    started = true
                } else {
                    check(chunk.sampleRateHz == expectedRate) {
                        "Narration sample rate changed during playback."
                    }
                }
                output.write(toPcm16LittleEndian(chunk.samples))
                expectedSequence++
                sawLastChunk = chunk.lastChunk
            }
            check(started && sawLastChunk) { "Narration stream ended without a final audio chunk." }
            output.finish()
        } finally {
            output.close()
        }
    }

    private fun toPcm16LittleEndian(samples: ShortArray): ByteArray =
        ByteBuffer.allocate(samples.size * Short.SIZE_BYTES)
            .order(ByteOrder.LITTLE_ENDIAN)
            .apply { samples.forEach { putShort(it) } }
            .array()
}
