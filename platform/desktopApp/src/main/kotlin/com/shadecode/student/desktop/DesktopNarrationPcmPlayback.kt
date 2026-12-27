package com.shadecode.student.desktop

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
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

/** App-owned PCM output boundary. Implementations release device resources on close. */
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
    @Volatile
    private var line: SourceDataLine? = null

    // Serialize open and close: Stop must not miss a line that is still opening.
    @Synchronized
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

    @Synchronized
    override fun close() {
        val active = line ?: return
        line = null
        runCatching { active.stop() }
        runCatching { active.flush() }
        active.close()
    }
}

/**
 * One playback adapter can create independently controlled sessions. Stop
 * closes the device from the caller thread as well as cancelling collection,
 * allowing a blocked Java Sound write to be released by SourceDataLine.close().
 */
internal class DesktopNarrationPcmPlayback(
    private val outputFactory: DesktopPcm16AudioOutputFactory =
        DesktopPcm16AudioOutputFactory { JavaSoundPcm16AudioOutput() },
) {
    fun newSession(): Session = Session(outputFactory)

    internal class Session(
        private val outputFactory: DesktopPcm16AudioOutputFactory,
    ) {
        private val outputLock = Any()
        private var activeOutput: DesktopPcm16AudioOutput? = null
        private var stopped = false
        private var paused = false
        private var resumeSignal = CompletableDeferred<Unit>().also { it.complete(Unit) }

        fun pause() {
            synchronized(outputLock) {
                if (stopped || paused) return
                paused = true
                resumeSignal = CompletableDeferred()
                activeOutput?.pause()
            }
        }

        fun resume() {
            synchronized(outputLock) {
                if (stopped || !paused) return
                paused = false
                activeOutput?.resume()
                resumeSignal.complete(Unit)
            }
        }

        fun stop() {
            synchronized(outputLock) {
                stopped = true
                paused = false
                resumeSignal.complete(Unit)
                val output = activeOutput
                activeOutput = null
                runCatching { output?.close() }
            }
        }

        private suspend fun awaitPlaybackPermission() {
            while (true) {
                val gate = synchronized(outputLock) {
                    if (stopped) throw CancellationException("Narration session was stopped.")
                    if (!paused) return
                    resumeSignal
                }
                gate.await()
                currentCoroutineContext().ensureActive()
            }
        }

        suspend fun play(chunks: Flow<DesktopNarrationPcmChunk>) = withContext(Dispatchers.IO) {
            val output = outputFactory.create()
            synchronized(outputLock) {
                if (stopped) {
                    output.close()
                    throw CancellationException("Narration session was stopped before playback began.")
                }
                activeOutput = output
            }
            var expectedSequence = 0
            var sampleRateHz: Int? = null
            var sawLastChunk = false
            var started = false
            try {
                chunks.collect { chunk ->
                    currentCoroutineContext().ensureActive()
                    awaitPlaybackPermission()
                    check(!sawLastChunk) { "Narration emitted data after its final chunk." }
                    check(chunk.sequenceNumber == expectedSequence) {
                        "Narration chunks arrived out of sequence."
                    }
                    val expectedRate = sampleRateHz
                    if (expectedRate == null) {
                        sampleRateHz = chunk.sampleRateHz
                        output.start(chunk.sampleRateHz)
                        synchronized(outputLock) {
                            if (stopped) {
                                output.close()
                                throw CancellationException("Narration session was stopped.")
                            }
                            if (paused) output.pause()
                        }
                        started = true
                    } else {
                        check(chunk.sampleRateHz == expectedRate) {
                            "Narration sample rate changed during playback."
                        }
                    }
                    synchronized(outputLock) {
                        if (stopped) throw CancellationException("Narration session was stopped.")
                    }
                    output.write(toPcm16LittleEndian(chunk.samples))
                    expectedSequence++
                    sawLastChunk = chunk.lastChunk
                }
                check(started && sawLastChunk) { "Narration stream ended without a final audio chunk." }
                output.finish()
            } finally {
                synchronized(outputLock) {
                    if (activeOutput === output) {
                        activeOutput = null
                        output.close()
                    }
                }
            }
        }

        private fun toPcm16LittleEndian(samples: ShortArray): ByteArray =
            ByteBuffer.allocate(samples.size * Short.SIZE_BYTES)
                .order(ByteOrder.LITTLE_ENDIAN)
                .apply { samples.forEach { putShort(it) } }
                .array()
    }

    /** Compatibility helper for isolated tests and one-shot consumers. */
    suspend fun play(chunks: Flow<DesktopNarrationPcmChunk>) = newSession().play(chunks)
}
