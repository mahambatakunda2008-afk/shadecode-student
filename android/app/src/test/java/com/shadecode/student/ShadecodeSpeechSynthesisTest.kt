package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechSynthesisTest {
    @Test
    fun longPassagesAreSplitWithoutExceedingProviderLimit() {
        val text = (1..180).joinToString(" ") { "lesson$it explains the concept clearly." }
        val chunks = splitShadecodeNeuralSpeechText(text, maxChunkLength = 500)

        assertTrue(chunks.size > 1)
        assertTrue(chunks.all { it.length <= 500 })
        assertEquals(
            text.replace(Regex("\\s+"), " ").trim(),
            chunks.joinToString(" ").replace(Regex("\\s+"), " ").trim(),
        )
    }

    @Test
    fun shortPassageRemainsOneChunkAndBlankTextIsIgnored() {
        assertEquals(listOf("Read this lesson."), splitShadecodeNeuralSpeechText("Read this lesson."))
        assertTrue(splitShadecodeNeuralSpeechText("  \n ").isEmpty())
    }

    @Test
    fun longUnbrokenTokenIsStillBounded() {
        val chunks = splitShadecodeNeuralSpeechText("x".repeat(1_100), maxChunkLength = 500)
        assertEquals(listOf(500, 500, 100), chunks.map { it.length })
    }
}
