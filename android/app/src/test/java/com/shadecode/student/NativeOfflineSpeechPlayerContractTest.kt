package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeOfflineSpeechPlayerContractTest {
    @Test
    fun preparedLessonChunksFitTheBoundedNativeInputContract() {
        val chunks = prepareNativeSpeechText(
            title = "Learning systems",
            content = (1..1_000).joinToString(" ") { "concept$it" },
        )

        assertTrue(chunks.isNotEmpty())
        assertTrue(validateNativeSpeechChunks(chunks))
        assertTrue(chunks.all { it.length <= MAX_NATIVE_SPEECH_CHUNK_CHARS })
    }

    @Test
    fun oversizedCallerChunkIsRejectedBeforeAudioPlayback() {
        assertFalse(validateNativeSpeechChunks(listOf("x".repeat(MAX_NATIVE_SPEECH_CHUNK_CHARS + 1))))
        assertTrue(validateNativeSpeechChunks(listOf("x".repeat(MAX_NATIVE_SPEECH_CHUNK_CHARS))))
        assertTrue(validateNativeSpeechChunks(emptyList()))
    }

    @Test
    fun playbackHeadIsComparedAsUnsignedAfterSignedIntegerWrap() {
        assertEquals(0L, shadecodeUnsignedPlaybackHeadFrames(0))
        assertEquals(2_147_483_647L, shadecodeUnsignedPlaybackHeadFrames(Int.MAX_VALUE))
        assertEquals(2_147_483_648L, shadecodeUnsignedPlaybackHeadFrames(Int.MIN_VALUE))
        assertEquals(4_294_967_295L, shadecodeUnsignedPlaybackHeadFrames(-1))
    }
}
