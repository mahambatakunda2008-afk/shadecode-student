package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GemmaPromptFormatterTest {
    @Test
    fun usesRealLineFeedsBetweenTurnMarkers() {
        val actual = formatGemmaPrompt("Explain acceleration")

        assertEquals(
            "<start_of_turn>user\nExplain acceleration<end_of_turn>\n<start_of_turn>model\n",
            actual,
        )
        assertEquals(3, actual.count { it == '\n' })
        assertEquals(0, actual.count { it == '\\' })
    }

    @Test
    fun preservesPromptContent() {
        val prompt = "Line one\nLine two"
        val actual = formatGemmaPrompt(prompt)

        assertEquals(
            "<start_of_turn>user\nLine one\nLine two<end_of_turn>\n<start_of_turn>model\n",
            actual,
        )
    }

    @Test
    fun boundedPromptStillIncludesClosingAndAssistantTurnMarkers() {
        val oversizedPrompt = "x".repeat(12_500)
        val actual = formatGemmaPrompt(oversizedPrompt, maxPromptChars = 12_000)

        assertEquals(12_000, actual.substringAfter("<start_of_turn>user\n").substringBefore("<end_of_turn>").length)
        assertTrue(actual.endsWith("<end_of_turn>\n<start_of_turn>model\n"))
    }

    @Test
    fun reusesOnlyTheSameKnownLoadedModelPath() {
        assertTrue(shouldReuseLoadedNativeModel(true, "/models/gemma.gguf", "/models/gemma.gguf"))
        assertFalse(shouldReuseLoadedNativeModel(true, "/models/gemma.gguf", "/models/other.gguf"))
        assertFalse(shouldReuseLoadedNativeModel(true, null, "/models/gemma.gguf"))
        assertFalse(shouldReuseLoadedNativeModel(false, "/models/gemma.gguf", "/models/gemma.gguf"))
    }

    @Test
    fun sharedNativeModelIsNotUnloadedWhileAnotherRuntimeIsActive() {
        assertFalse(shouldUnloadSharedNativeRuntime(2))
        assertTrue(shouldUnloadSharedNativeRuntime(1))
        assertTrue(shouldUnloadSharedNativeRuntime(0))
    }
}
