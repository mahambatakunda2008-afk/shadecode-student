package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Test

class NativePaperProcessorTest {
    @Test
    fun countsVectorPathPaintingOperators() {
        assertEquals(
            4,
            NativePaperProcessor.countVectorGraphicOperators(
                listOf("BT", "Tf", "Tj", "m", "l", "S", "re", "f", "B*", "sh", "ET"),
            ),
        )
    }

    @Test
    fun ignoresTextAndPathConstructionWithoutPainting() {
        assertEquals(
            0,
            NativePaperProcessor.countVectorGraphicOperators(listOf("BT", "Tf", "Tj", "m", "l", "c", "ET")),
        )
    }

    @Test
    fun capsUntrustedOperatorCounts() {
        assertEquals(
            10_000,
            NativePaperProcessor.countVectorGraphicOperators(List(12_000) { "S" }),
        )
    }
}
