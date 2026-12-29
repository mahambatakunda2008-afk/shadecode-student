package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.collect
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import javax.sound.sampled.SourceDataLine
import kotlin.coroutines.coroutineContext

/** Narrow sink contract keeps playback testable without a physical sound device. */
internal interface DesktopNarrationAudioSink : AutoCloseable {
    fun open(sampleRateHz: Int)
    fun write(pcm16LittleEndian: ByteArray)
    fun finish()
}

/**
 * Collects one synthesis stream and plays its mono PCM16 chunks in strict order.
 * A playback call owns its sink; cancellation and every failure close it.
 */
internal class DesktopNarrationAudioPlayer(
    private val sinkFactory: () -> DesktopNarrationAudioSink = { JavaSoundNarrationAudioSink() },
) {
    private companion object {
        const val MAX_DEVICE_WRITE_BYTES = 1_024
    }

    suspend fun play(engine: DesktopNarrationEngine, request: DesktopNarrationRequest) {
        require(engine.capabilities().supports(request)) {
            "No installed offline voice pack supports the requested language and voice."
        }
        withContext(Dispatchers.IO) {
            val sink = sinkFactory()
            var opened = false
            var expectedSequence = 0
            var sampleRateHz: Int? = null
            var finalChunkSeen = false
            try {
                engine.synthesize(request).collect { chunk ->
                    coroutineContext.ensureActive()
                    check(!finalChunkSeen) { "Narration emitted audio after its final chunk." }
                    check(chunk.sequenceNumber == expectedSequence) {
                        "Narration audio chunks arrived out of order or with a gap."
                    }
                    if (sampleRateHz == null) {
                        sampleRateHz = chunk.sampleRateHz
                        sink.open(chunk.sampleRateHz)
                        opened = true
                    } else {
                        check(sampleRateHz == chunk.sampleRateHz) {
                            "Narration sample rate changed during playback."
                        }
                    }
                    val pcm = chunk.toPcm16LittleEndian()
                    // Keep each blocking device write short so cancellation is
                    // observed frequently even when the audio line is back-pressured.
                    var offset = 0
                    while (offset < pcm.size) {
                        coroutineContext.ensureActive()
                        val end = minOf(offset + MAX_DEVICE_WRITE_BYTES, pcm.size)
                        sink.write(pcm.copyOfRange(offset, end))
                        offset = end
                    }
                    expectedSequence += 1
                    finalChunkSeen = chunk.lastChunk
                }
                check(opened && finalChunkSeen) {
                    "Narration ended without a complete final audio chunk."
                }
                sink.finish()
            } finally {
                sink.close()
            }
        }
    }
}

internal fun DesktopNarrationPcmChunk.toPcm16LittleEndian(): ByteArray {
    val bytes = ByteBuffer.allocate(samples.size * Short.SIZE_BYTES).order(ByteOrder.LITTLE_ENDIAN)
    samples.forEach(bytes::putShort)
    return bytes.array()
}

/** Windows/JVM playback sink. No audio is written to disk. */
internal class JavaSoundNarrationAudioSink : DesktopNarrationAudioSink {
    private var line: SourceDataLine? = null

    override fun open(sampleRateHz: Int) {
        check(line == null) { "Audio sink is already open." }
        val format = AudioFormat(sampleRateHz.toFloat(), 16, 1, true, false)
        val candidate = AudioSystem.getSourceDataLine(format)
        candidate.open(format)
        candidate.start()
        line = candidate
    }

    override fun write(pcm16LittleEndian: ByteArray) {
        val active = checkNotNull(line) { "Audio sink is not open." }
        var offset = 0
        while (offset < pcm16LittleEndian.size) {
            val written = active.write(pcm16LittleEndian, offset, pcm16LittleEndian.size - offset)
            check(written > 0) { "Audio device stopped accepting narration data." }
            offset += written
        }
    }

    override fun finish() {
        line?.drain()
    }

    override fun close() {
        line?.let {
            runCatching { it.stop() }
            it.close()
        }
        line = null
    }
}
