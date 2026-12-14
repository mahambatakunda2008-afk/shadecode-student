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
    fun requiresVisualInspectionForImageAndVectorPages() {
        assertEquals(true, NativePaperProcessor.requiresVisualInspection(1, "Question 1", true))
        assertEquals(false, NativePaperProcessor.requiresVisualInspection(2, "Question 2", false))
        assertEquals(true, NativePaperProcessor.requiresVisualInspection(3, "Question 3, refer to the graph below.", false))
    }

    @Test
    fun requiresVisualInspectionForUnreadableOrLowQualityText() {
        assertEquals(true, NativePaperProcessor.requiresVisualInspection(1, "", false))
        assertEquals(true, NativePaperProcessor.requiresVisualInspection(2, "Question �", false))
        assertEquals(false, NativePaperProcessor.requiresVisualInspection(0, "Question 1", true))
    }

    @Test
    fun capsUntrustedOperatorCounts() {
        assertEquals(
            10_000,
            NativePaperProcessor.countVectorGraphicOperators(List(12_000) { "S" }),
        )
    }
}
