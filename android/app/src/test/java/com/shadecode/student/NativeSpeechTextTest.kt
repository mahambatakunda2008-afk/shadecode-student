package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeSpeechTextTest {
    @Test
    fun emptyLessonProducesNoSpeech() {
        assertTrue(prepareNativeSpeechText("", "  ").isEmpty())
    }

    @Test
    fun lessonContentIsSplitIntoBoundedChunks() {
        val text = (1..90).joinToString(" ") { "word$it" }
        val chunks = prepareNativeSpeechText("Fractions", text, maxChunkLength = 48)
        assertTrue(chunks.size > 1)
        assertTrue(chunks.all { it.length <= 48 })
        assertTrue(chunks.joinToString(" ").contains("word90"))
    }

    @Test
    fun formulaIsAppendedWithReadableSymbolNames() {
        val chunks = prepareNativeSpeechText("Algebra", "Solve the equation.", "x^2 + 3 × x = 10")
        val speech = chunks.joinToString(" ")
        assertTrue(speech.contains("to the power of 2"))
        assertTrue(speech.contains("plus"))
        assertTrue(speech.contains("times"))
        assertTrue(speech.contains("equals"))
    }

    @Test
    fun formulaPronunciationCoversCommonRelations() {
        assertEquals(
            "a less than or equal to b divided by c",
            speakMathNotation("a ≤ b / c"),
        )
        assertEquals("pi times r squared", speakMathNotation("π × r squared"))
    }

    @Test
    fun aSingleVeryLongTokenIsStillSplitSafely() {
        val chunks = prepareNativeSpeechText("", "x".repeat(130), maxChunkLength = 48)
        assertTrue(chunks.all { it.length <= 48 })
        assertEquals(130, chunks.sumOf { it.length })
    }
}
