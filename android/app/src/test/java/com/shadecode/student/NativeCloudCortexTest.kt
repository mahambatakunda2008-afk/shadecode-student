package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeCloudCortexTest {
    @Test fun preservesWorkedExamplesAndStepByStepReasoning() {
        val input = JSONArray().put(
            JSONObject()
                .put("type", "example")
                .put("content", "A worked example with a complete explanation of the method.")
                .put("steps", JSONArray().put("Identify the known values").put("Substitute into the equation"))
                .put(
                    "example",
                    JSONObject()
                        .put("question", "Find the acceleration.")
                        .put("answer", "The acceleration is 2 m/s².")
                        .put("reasoning", "Apply Newton's second law and divide force by mass."),
                ),
        )

        val normalized = JSONArray(NativeCloudCortex().normalizeBlocks(input))
        val block = normalized.getJSONObject(0)
        assertEquals(2, block.getJSONArray("steps").length())
        assertEquals("Identify the known values", block.getJSONArray("steps").getString(0))
        assertEquals("Find the acceleration.", block.getJSONObject("example").getString("question"))
        assertEquals("The acceleration is 2 m/s².", block.getJSONObject("example").getString("answer"))
        assertTrue(block.getJSONObject("example").getString("reasoning").contains("Newton"))
    }

    @Test fun skipsBlankTeachingStepsAndEmptyExampleFields() {
        val input = JSONArray().put(
            JSONObject()
                .put("type", "concept")
                .put("content", "A sufficiently complete explanation of this concept.")
                .put("steps", JSONArray().put(" ").put("First useful step"))
                .put("example", JSONObject().put("question", " ").put("answer", "Useful answer")),
        )

        val block = JSONArray(NativeCloudCortex().normalizeBlocks(input)).getJSONObject(0)
        assertEquals(1, block.getJSONArray("steps").length())
        assertEquals("First useful step", block.getJSONArray("steps").getString(0))
        assertEquals(1, block.getJSONObject("example").length())
        assertEquals("Useful answer", block.getJSONObject("example").getString("answer"))
    }
}
