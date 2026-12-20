package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DesktopLessonReaderTest {
    @Test
    fun parsesLegacyAndCurrentTeachingBlockFields() {
        val blocks = parseDesktopLessonBlocks(
            """
            [
              {
                "type": "worked-example",
                "heading": "Solving equations",
                "body": "Collect like terms.",
                "formula": "ax + b = c",
                "example": {
                  "question": "Solve 2x + 4 = 10",
                  "solution": "x = 3"
                },
                "steps": ["Subtract four", "Divide by two"]
              },
              {
                "kind": "multiple-choice",
                "title": "Check your understanding",
                "text": "Which value is correct?",
                "options": ["2", "3", "4"],
                "correctAnswer": "3"
              },
              {
                "type": "future-block-type",
                "content": "Keep this content available."
              }
            ]
            """.trimIndent(),
        )

        assertEquals(3, blocks.size)
        assertEquals("Solving equations", blocks[0].title)
        assertEquals("Collect like terms.", blocks[0].content)
        assertEquals("ax + b = c", blocks[0].formula)
        assertEquals("Solve 2x + 4 = 10", blocks[0].exampleQuestion)
        assertEquals("x = 3", blocks[0].exampleAnswer)
        assertEquals(listOf("Subtract four", "Divide by two"), blocks[0].steps)
        assertEquals(listOf("2", "3", "4"), blocks[1].options)
        assertEquals("3", blocks[1].answer)
        assertEquals("future-block-type", blocks[2].type)
        assertEquals("Keep this content available.", blocks[2].content)
    }

    @Test
    fun malformedOrEmptyLessonBlocksReturnAnEmptyList() {
        assertTrue(parseDesktopLessonBlocks("not-json").isEmpty())
        assertTrue(parseDesktopLessonBlocks("[]").isEmpty())
    }
}
