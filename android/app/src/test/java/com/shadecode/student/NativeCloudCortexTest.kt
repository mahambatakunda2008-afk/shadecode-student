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

    @Test fun preservesNativePracticeQuestionAnswerAndFeedbackFields() {
        val input = JSONArray().put(
            JSONObject()
                .put("type", "practice")
                .put("content", "A complete practice question block for the native learner.")
                .put("question", "Which law relates force, mass and acceleration?")
                .put("prompt", "Choose the correct law.")
                .put("options", JSONArray().put("Newton's first law").put(42).put(" ").put("Newton's second law"))
                .put("correctAnswer", "B")
                .put("explanation", "Newton's second law states that resultant force equals mass times acceleration.")
                .put("reasoning", "Rearrange F = ma to identify the relationship.")
                .put("solution", "Select Newton's second law."),
        )

        val block = JSONArray(NativeCloudCortex().normalizeBlocks(input)).getJSONObject(0)
        assertEquals("Which law relates force, mass and acceleration?", block.getString("question"))
        assertEquals("Choose the correct law.", block.getString("prompt"))
        assertEquals(2, block.getJSONArray("options").length())
        assertEquals("Newton's first law", block.getJSONArray("options").getString(0))
        assertEquals("Newton's second law", block.getJSONArray("options").getString(1))
        assertEquals("B", block.getString("correctAnswer"))
        assertTrue(block.getString("explanation").contains("resultant force"))
        assertTrue(block.getString("reasoning").contains("Rearrange"))
        assertEquals("Select Newton's second law.", block.getString("solution"))
    }

    @Test fun preservesAndBoundsNestedWorkedExampleOptions() {
        val input = JSONArray().put(
            JSONObject()
                .put("type", "practice")
                .put("content", "A practice block with a nested multiple-choice worked example.")
                .put(
                    "example",
                    JSONObject()
                        .put("question", "Which value is correct?")
                        .put("options", JSONArray().put(" A ").put(7).put(" ").put("B").put("C").put("D").put("E").put("F").put("G").put("H").put("I")),
                ),
        )

        val block = JSONArray(NativeCloudCortex().normalizeBlocks(input)).getJSONObject(0)
        val options = block.getJSONObject("example").getJSONArray("options")
        assertEquals(6, options.length())
        assertEquals("A", options.getString(0))
        assertEquals("B", options.getString(1))
        assertEquals("F", options.getString(5))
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
