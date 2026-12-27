package com.shadecode.student.desktop

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

internal class DesktopNarrationPcmPlaybackTest {
    @Test
    fun `streams ordered PCM16 chunks to one output and closes it`() = runBlocking {
        val output = RecordingOutput()
        val playback = DesktopNarrationPcmPlayback(DesktopPcm16AudioOutputFactory { output })

        playback.play(
            flow {
                emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(0x1234, -2), false))
                emit(DesktopNarrationPcmChunk(1, 16_000, shortArrayOf(0x0102), true))
            },
        )

        assertEquals(listOf(16_000), output.startedAt)
        assertEquals(
            listOf(
                listOf(0x34, 0x12, 0xFE, 0xFF),
                listOf(0x02, 0x01),
            ),
            output.writes.map { bytes -> bytes.map { it.toInt() and 0xFF } },
        )
        assertEquals(1, output.finishCount)
        assertEquals(1, output.closeCount)
    }

    @Test
    fun `rejects out of order chunks and always closes output`() = runBlocking {
        val output = RecordingOutput()
        val playback = DesktopNarrationPcmPlayback(DesktopPcm16AudioOutputFactory { output })

        assertFailsWith<IllegalStateException> {
            playback.play(
                flow {
                    emit(DesktopNarrationPcmChunk(1, 16_000, shortArrayOf(1), false))
                    emit(DesktopNarrationPcmChunk(2, 16_000, shortArrayOf(2), true))
                },
            )
        }

        assertEquals(1, output.closeCount)
        assertEquals(0, output.finishCount)
    }

    @Test
    fun `rejects sample rate changes within a playback session`() = runBlocking {
        val output = RecordingOutput()
        val playback = DesktopNarrationPcmPlayback(DesktopPcm16AudioOutputFactory { output })

        assertFailsWith<IllegalStateException> {
            playback.play(
                flow {
                    emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(1), false))
                    emit(DesktopNarrationPcmChunk(1, 22_050, shortArrayOf(2), true))
                },
            )
        }

        assertEquals(1, output.closeCount)
        assertEquals(1, output.writes.size)
    }

    @Test
    fun `rejects streams without a final chunk`() = runBlocking {
        val output = RecordingOutput()
        val playback = DesktopNarrationPcmPlayback(DesktopPcm16AudioOutputFactory { output })

        assertFailsWith<IllegalStateException> {
            playback.play(flow {
                emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(1), false))
            })
        }

        assertEquals(1, output.closeCount)
        assertEquals(0, output.finishCount)
    }

    @Test
    fun `stop closes an output blocked in write so the session can finish cancellation`() = runBlocking {
        val writeEntered = CountDownLatch(1)
        val writeReleased = CountDownLatch(1)
        val output = BlockingOutput(writeEntered, writeReleased)
        val session = DesktopNarrationPcmPlayback(
            DesktopPcm16AudioOutputFactory { output },
        ).newSession()

        val job = launch {
            session.play(flow {
                emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(1), true))
            })
        }

        val entered = withContext(Dispatchers.IO) {
            writeEntered.await(5, TimeUnit.SECONDS)
        }
        assertTrue(entered)
        session.stop()
        job.cancelAndJoin()

        assertEquals(1, output.closeCount)
    }

    @Test
    fun `pause and resume control the active output and stop releases the session`() = runBlocking {
        val output = RecordingOutput()
        val session = DesktopNarrationPcmPlayback(
            DesktopPcm16AudioOutputFactory { output },
        ).newSession()
        val job = launch {
            session.play(flow {
                emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(1), false))
                awaitCancellation()
            })
        }

        val entered = withContext(Dispatchers.IO) {
            output.writeEntered.await(5, TimeUnit.SECONDS)
            true
        }
        assertTrue(entered)
        session.pause()
        assertEquals(1, output.pauseCount)
        session.resume()
        assertEquals(1, output.resumeCount)
        session.stop()
        job.cancelAndJoin()
        assertEquals(1, output.closeCount)
    }

    @Test
    fun `stop while paused releases the gate without writing later chunks`() = runBlocking {
        val output = RecordingOutput()
        val session = DesktopNarrationPcmPlayback(
            DesktopPcm16AudioOutputFactory { output },
        ).newSession()
        val releaseSecondChunk = CompletableDeferred<Unit>()
        val job = launch {
            session.play(flow {
                emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(1), false))
                releaseSecondChunk.await()
                emit(DesktopNarrationPcmChunk(1, 16_000, shortArrayOf(2), true))
            })
        }

        val entered = withContext(Dispatchers.IO) {
            output.writeEntered.await(5, TimeUnit.SECONDS)
            true
        }
        assertTrue(entered)
        session.pause()
        releaseSecondChunk.complete(Unit)
        delay(50)
        assertEquals(1, output.writes.size)

        session.stop()
        job.join()
        assertEquals(1, output.writes.size)
        assertEquals(1, output.closeCount)
    }

    @Test
    fun `closes output when the audio device fails`() = runBlocking {
        val output = RecordingOutput(failOnWrite = true)
        val playback = DesktopNarrationPcmPlayback(DesktopPcm16AudioOutputFactory { output })

        assertFailsWith<IllegalStateException> {
            playback.play(flow {
                emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(1), true))
            })
        }

        assertTrue(output.startedAt.isNotEmpty())
        assertEquals(1, output.closeCount)
    }

    private class BlockingOutput(
        private val writeEntered: CountDownLatch,
        private val writeReleased: CountDownLatch,
    ) : DesktopPcm16AudioOutput {
        var closeCount = 0
        override fun start(sampleRateHz: Int) = Unit
        override fun write(pcm16LittleEndian: ByteArray) {
            writeEntered.countDown()
            check(writeReleased.await(5, TimeUnit.SECONDS)) { "Timed out waiting for output close." }
        }
        override fun pause() = Unit
        override fun resume() = Unit
        override fun finish() = Unit
        override fun close() {
            closeCount++
            writeReleased.countDown()
        }
    }

    private class RecordingOutput(
        private val failOnWrite: Boolean = false,
    ) : DesktopPcm16AudioOutput {
        val startedAt = mutableListOf<Int>()
        val writes = mutableListOf<ByteArray>()
        var finishCount = 0
        var closeCount = 0
        var pauseCount = 0
        var resumeCount = 0
        val writeEntered = CountDownLatch(1)

        override fun start(sampleRateHz: Int) {
            startedAt += sampleRateHz
        }

        override fun write(pcm16LittleEndian: ByteArray) {
            check(!failOnWrite) { "Simulated audio device failure." }
            writes += pcm16LittleEndian
            writeEntered.countDown()
        }

        override fun pause() { pauseCount++ }
        override fun resume() { resumeCount++ }
        override fun finish() { finishCount++ }
        override fun close() { closeCount++ }
    }
}
