package com.shadecode.student.desktop

import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

internal class DesktopNarrationSessionControllerTest {
    @Test
    fun `refuses narration when no approved offline voice pack is installed`() = runBlocking {
        val engine = FakeEngine(installed = false)
        val controller = DesktopNarrationSessionController(
            engine = engine,
            playback = DesktopNarrationPcmPlayback(),
            scope = this,
        )

        assertFalse(controller.start(request()))
        assertEquals(DesktopNarrationSessionState.Unavailable, controller.state.value)
    }

    @Test
    fun `plays a supported request and returns to stopped state`() = runBlocking {
        val output = RecordingOutput()
        val controller = DesktopNarrationSessionController(
            engine = FakeEngine(installed = true),
            playback = DesktopNarrationPcmPlayback(DesktopPcm16AudioOutputFactory { output }),
            scope = this,
        )

        assertTrue(controller.start(request()))
        controller.state.first { it == DesktopNarrationSessionState.Stopped }

        assertEquals(1, output.finishCount)
        assertEquals(1, output.closeCount)
    }

    @Test
    fun `pause and resume update the active session state`() = runBlocking {
        val output = RecordingOutput()
        val controller = DesktopNarrationSessionController(
            engine = FakeEngine(installed = true, holdOpen = true),
            playback = DesktopNarrationPcmPlayback(DesktopPcm16AudioOutputFactory { output }),
            scope = this,
        )

        assertTrue(controller.start(request()))
        controller.state.first { it == DesktopNarrationSessionState.Playing }
        assertTrue(controller.pause())
        assertEquals(DesktopNarrationSessionState.Paused, controller.state.value)
        assertTrue(controller.resume())
        assertEquals(DesktopNarrationSessionState.Playing, controller.state.value)
        controller.stop()
        assertEquals(DesktopNarrationSessionState.Stopped, controller.state.value)
    }

    @Test
    fun `stop cancels the active stream and closes audio output`() = runBlocking {
        val output = RecordingOutput()
        val engine = FakeEngine(installed = true, holdOpen = true)
        val controller = DesktopNarrationSessionController(
            engine = engine,
            playback = DesktopNarrationPcmPlayback(DesktopPcm16AudioOutputFactory { output }),
            scope = this,
        )

        assertTrue(controller.start(request()))
        controller.state.first { it == DesktopNarrationSessionState.Playing }
        controller.stop()

        assertEquals(DesktopNarrationSessionState.Stopped, controller.state.value)
        assertEquals(1, output.closeCount)
    }

    private fun request() = DesktopNarrationRequest(
        text = "Read only the active lesson block.",
        languageTag = "en",
        voicePackId = "approved-en",
    )

    private class FakeEngine(
        installed: Boolean,
        private val holdOpen: Boolean = false,
    ) : DesktopNarrationEngine {
        private val capability = DesktopNarrationCapabilities(
            runtimeId = "test-runtime",
            offline = installed,
            supportedLanguageTags = if (installed) setOf("en") else emptySet(),
            installedVoicePackIds = if (installed) setOf("approved-en") else emptySet(),
        )

        override fun capabilities() = capability

        override suspend fun synthesize(request: DesktopNarrationRequest): Flow<DesktopNarrationPcmChunk> {
            check(capability.supports(request))
            return flow {
                emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(1, 2), !holdOpen))
                if (holdOpen) awaitCancellation()
            }
        }
    }

    private class RecordingOutput : DesktopPcm16AudioOutput {
        var finishCount = 0
        var closeCount = 0
        override fun start(sampleRateHz: Int) = Unit
        override fun write(pcm16LittleEndian: ByteArray) = Unit
        override fun pause() = Unit
        override fun resume() = Unit
        override fun finish() { finishCount++ }
        override fun close() { closeCount++ }
    }
}
