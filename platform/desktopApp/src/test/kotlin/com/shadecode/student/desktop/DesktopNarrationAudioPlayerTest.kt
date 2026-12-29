package com.shadecode.student.desktop

import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

internal class DesktopNarrationAudioPlayerTest {
    @Test
    fun `plays ordered chunks as mono PCM16 little endian and closes sink`() = runBlocking {
        val sink = RecordingSink()
        val player = DesktopNarrationAudioPlayer { sink }
        val engine = FakeEngine(flow {
            emit(chunk(0, shortArrayOf(0x1234, -2), last = false))
            emit(chunk(1, shortArrayOf(7), last = true))
        })

        player.play(engine, DesktopNarrationRequest("Read this.", "en-US"))

        assertEquals(8_000, sink.sampleRateHz)
        assertEquals(2, sink.writes.size)
        assertContentEquals(
            byteArrayOf(0x34, 0x12, 0xfe.toByte(), 0xff.toByte()),
            sink.writes[0],
        )
        assertContentEquals(byteArrayOf(0x07, 0x00), sink.writes[1])
        assertTrue(sink.finished)
        assertTrue(sink.closed)
    }

    @Test
    fun `rejects missing sequence and closes sink`() = runBlocking {
        val sink = RecordingSink()
        val player = DesktopNarrationAudioPlayer { sink }
        val engine = FakeEngine(flow {
            emit(chunk(0, shortArrayOf(1), last = false))
            emit(chunk(2, shortArrayOf(2), last = true))
        })

        assertFailsWith<IllegalStateException> {
            player.play(engine, DesktopNarrationRequest("Read this.", "en-US"))
        }
        assertTrue(sink.closed)
        assertTrue(!sink.finished)
    }

    @Test
    fun `rejects sample rate changes and closes sink`() = runBlocking {
        val sink = RecordingSink()
        val player = DesktopNarrationAudioPlayer { sink }
        val engine = FakeEngine(flow {
            emit(chunk(0, shortArrayOf(1), last = false, rate = 8_000))
            emit(chunk(1, shortArrayOf(2), last = true, rate = 16_000))
        })

        assertFailsWith<IllegalStateException> {
            player.play(engine, DesktopNarrationRequest("Read this.", "en-US"))
        }
        assertTrue(sink.closed)
    }

    @Test
    fun `rejects stream without final chunk and closes sink`() = runBlocking {
        val sink = RecordingSink()
        val player = DesktopNarrationAudioPlayer { sink }
        val engine = FakeEngine(flow { emit(chunk(0, shortArrayOf(1), last = false)) })

        assertFailsWith<IllegalStateException> {
            player.play(engine, DesktopNarrationRequest("Read this.", "en-US"))
        }
        assertTrue(sink.closed)
    }

    @Test
    fun `does not open audio device when engine cannot support request`() = runBlocking {
        val sink = RecordingSink()
        val player = DesktopNarrationAudioPlayer { sink }
        val engine = FakeEngine(flow { emit(chunk(0, shortArrayOf(1), last = true)) }, supports = false)

        assertFailsWith<IllegalArgumentException> {
            player.play(engine, DesktopNarrationRequest("Read this.", "en-US"))
        }
        assertTrue(!sink.opened)
        assertTrue(!sink.closed)
    }


    @Test
    fun `cancellation closes the active audio sink`() = runBlocking {
        val sink = RecordingSink()
        val player = DesktopNarrationAudioPlayer { sink }
        val engine = FakeEngine(flow {
            emit(chunk(0, shortArrayOf(1), last = false))
            awaitCancellation()
        })
        val playback = launch {
            player.play(engine, DesktopNarrationRequest("Read this.", "en-US"))
        }

        while (!sink.opened) kotlinx.coroutines.yield()
        playback.cancelAndJoin()

        assertTrue(sink.closed)
        assertTrue(!sink.finished)
    }

    private class FakeEngine(
        private val chunks: Flow<DesktopNarrationPcmChunk>,
        private val supports: Boolean = true,
    ) : DesktopNarrationEngine {
        override fun capabilities() = DesktopNarrationCapabilities(
            runtimeId = "test-runtime",
            offline = true,
            supportedLanguageTags = if (supports) setOf("en-US") else emptySet(),
            installedVoicePackIds = if (supports) setOf("test-voice") else emptySet(),
            defaultVoicePackIdsByLanguage = if (supports) mapOf("en-US" to "test-voice") else emptyMap(),
        )

        override suspend fun synthesize(request: DesktopNarrationRequest): Flow<DesktopNarrationPcmChunk> = chunks
    }

    private class RecordingSink : DesktopNarrationAudioSink {
        var sampleRateHz: Int? = null
        val writes = mutableListOf<ByteArray>()
        var opened = false
        var finished = false
        var closed = false

        override fun open(sampleRateHz: Int) {
            this.sampleRateHz = sampleRateHz
            opened = true
        }

        override fun write(pcm16LittleEndian: ByteArray) {
            writes += pcm16LittleEndian
        }

        override fun finish() {
            finished = true
        }

        override fun close() {
            closed = true
        }
    }

    private fun chunk(
        sequence: Int,
        samples: ShortArray,
        last: Boolean,
        rate: Int = 8_000,
    ) = DesktopNarrationPcmChunk(sequence, rate, samples, last)
}
