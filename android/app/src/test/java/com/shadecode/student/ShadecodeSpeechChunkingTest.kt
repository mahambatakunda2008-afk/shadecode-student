package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Test

class ShadecodeSpeechChunkingTest {
    @Test
    fun keepsEveryModelInputBelowThirtySecondsWithHalfSecondOverlap() {
        val ranges = shadecodeSpeechChunkRanges(totalSamples = 50 * 16_000, sampleRateHz = 16_000)

        assertEquals(2, ranges.size)
        assertEquals(0, ranges[0].startSample)
        assertEquals(30 * 16_000, ranges[0].endSampleExclusive)
        assertEquals(29 * 16_000 + 8_000, ranges[1].startSample)
        assertEquals(50 * 16_000, ranges[1].endSampleExclusive)
    }

    @Test
    fun shortRecordingsStayInOneChunk() {
        val ranges = shadecodeSpeechChunkRanges(totalSamples = 12 * 16_000, sampleRateHz = 16_000)

        assertEquals(1, ranges.size)
        assertEquals(12 * 16_000, ranges.single().endSampleExclusive)
    }

    @Test
    fun removesRepeatedBoundaryWordsWithoutChangingRemainingText() {
        assertEquals(
            "mangwanani tinotanga chidzidzo",
            shadecodeRemoveSpeechChunkOverlap(
                previous = "Tichasangana mangwanani",
                current = "MANGWANANI tinotanga chidzidzo",
            ),
        )
    }

    @Test
    fun keepsCurrentTextWhenNoBoundaryOverlapExists() {
        assertEquals(
            "tinotanga chidzidzo",
            shadecodeRemoveSpeechChunkOverlap(
                previous = "Tichasangana mangwanani",
                current = "tinotanga chidzidzo",
            ),
        )
    }
}
