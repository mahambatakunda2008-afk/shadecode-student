package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

internal class DesktopLessonNarrationControlsTest {
    @Test
    fun narrationTextIncludesTeachingContentAndOmitsEmptyFields() {
        val text = desktopNarrationTextForBlock(
            DesktopLessonBlock(
                type = "worked-example",
                title = "Ohm's law",
                content = "Voltage equals current times resistance.",
                formula = "V = IR",
                exampleQuestion = "Find V when I=2 A and R=5 Ω.",
                exampleAnswer = "10 V",
                steps = listOf("Multiply current by resistance", "State the unit"),
                options = emptyList(),
                answer = null,
                explanation = null,
            ),
        )

        assertTrue(text.contains("Ohm's law"))
        assertTrue(text.contains("Voltage equals current times resistance."))
        assertTrue(text.contains("Formula: V = IR"))
        assertTrue(text.contains("Example question: Find V when I=2 A and R=5 Ω."))
        assertTrue(text.contains("Worked answer: 10 V"))
        assertTrue(text.contains("Steps: Multiply current by resistance. State the unit"))
    }

    @Test
    fun narrationTextIsBoundedToTheEngineRequestLimit() {
        val text = desktopNarrationTextForBlock(
            DesktopLessonBlock(
                type = "concept",
                title = "Long lesson",
                content = "x".repeat(20_000),
                formula = null,
                exampleQuestion = null,
                exampleAnswer = null,
                steps = emptyList(),
                options = emptyList(),
                answer = null,
                explanation = null,
            ),
        )

        assertEquals(12_000, text.length)
    }

    @Test
    fun missingBlockProducesNoNarrationText() {
        assertEquals("", desktopNarrationTextForBlock(null))
    }
}
