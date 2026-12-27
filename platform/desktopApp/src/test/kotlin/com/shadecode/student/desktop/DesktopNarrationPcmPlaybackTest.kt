package com.shadecode.student.desktop

import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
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

    private class RecordingOutput(
        private val failOnWrite: Boolean = false,
    ) : DesktopPcm16AudioOutput {
        val startedAt = mutableListOf<Int>()
        val writes = mutableListOf<ByteArray>()
        var finishCount = 0
        var closeCount = 0

        override fun start(sampleRateHz: Int) {
            startedAt += sampleRateHz
        }

        override fun write(pcm16LittleEndian: ByteArray) {
            check(!failOnWrite) { "Simulated audio device failure." }
            writes += pcm16LittleEndian
        }

        override fun pause() = Unit
        override fun resume() = Unit
        override fun finish() { finishCount++ }
        override fun close() { closeCount++ }
    }
}
