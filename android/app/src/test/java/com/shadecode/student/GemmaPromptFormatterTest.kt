package com.shadecode.student

import org.junit.Assert.assertEquals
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
}
