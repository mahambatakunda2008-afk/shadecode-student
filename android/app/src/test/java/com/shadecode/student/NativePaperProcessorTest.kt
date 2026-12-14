package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Test
import org.json.JSONArray
import org.json.JSONObject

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
        val pages = JSONArray()
            .put(
                JSONObject()
                    .put("pageNumber", 1)
                    .put("text", "Question 1")
                    .put("visual", JSONObject().put("hasVisualContent", true).put("imageCount", 1)),
            )
            .put(
                JSONObject()
                    .put("pageNumber", 2)
                    .put("text", "Question 2")
                    .put("visual", JSONObject().put("hasVisualContent", false).put("imageCount", 0)),
            )
            .put(
                JSONObject()
                    .put("pageNumber", 3)
                    .put("text", "Question 3, refer to the graph below.")
                    .put("visual", JSONObject().put("hasVisualContent", false).put("imageCount", 0)),
            )
        val ingestion = JSONObject().put("pages", pages)
        assertEquals(setOf(1, 3), NativePaperProcessor.pagesRequiringVisualInspection(ingestion))
    }

    @Test
    fun requiresVisualInspectionWhenGraphicScanWasIncomplete() {
        val page = JSONObject()
            .put("pageNumber", 4)
            .put("text", "Question 4")
            .put("visual", JSONObject().put("hasVisualContent", true).put("vectorGraphicCount", 0))
        assertEquals(
            setOf(4),
            NativePaperProcessor.pagesRequiringVisualInspection(JSONObject().put("pages", JSONArray().put(page))),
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
