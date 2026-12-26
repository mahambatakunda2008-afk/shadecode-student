package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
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
                "correctAnswer": "3",
                "feedback": "Subtract four, then divide by two."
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
        assertEquals("Subtract four, then divide by two.", blocks[1].explanation)
        assertEquals("future-block-type", blocks[2].type)
        assertEquals("Keep this content available.", blocks[2].content)
    }

    @Test
    fun extractsOnlySafeHttpsMarkdownResourceLinksAndClassifiesMedia() {
        val links = desktopLessonLinks(
            """
            Read [the notes](https://school.example/notes.pdf) and view
            ![diagram](https://cdn.example/diagram.png).
            Listen [to audio](https://cdn.example/topic.mp3?download=1).
            Ignore [insecure](http://cdn.example/file.mp4),
            [credential URL](https://user:pass@cdn.example/file.mp4),
            and [javascript](javascript:alert(1)).
            """.trimIndent(),
        )

        assertEquals(3, links.size)
        assertEquals(listOf("PDF", "Image", "Audio"), links.map { it.kind })
        assertEquals("the notes", links[0].label)
        assertTrue(links.all { it.uri.scheme == "https" })
    }

    @Test
    fun acceptsCorrectMultipleChoiceAnswersAsTextOrOptionLabel() {
        val options = listOf("2", "3", "4")
        assertTrue(desktopLessonAnswerIsCorrect("3", "3", options))
        assertTrue(desktopLessonAnswerIsCorrect("3", "B", options))
        assertTrue(desktopLessonAnswerIsCorrect("3", "B. 3", options))
        assertTrue(desktopLessonAnswerIsCorrect("3", "b) 3", options))
        assertFalse(desktopLessonAnswerIsCorrect("2", "3", options))
        assertFalse(desktopLessonAnswerIsCorrect("4", "B", options))
        assertFalse(desktopLessonAnswerIsCorrect("", "B", options))
        assertFalse(desktopLessonAnswerIsCorrect("3", "", options))
    }

    @Test
    fun resumesTheExactLastVisitedSectionBeforeUsingMonotonicCompletionPercentage() {
        assertEquals(2, desktopLessonResumeIndex(0.8f, 10, "block:2"))
        assertEquals(8, desktopLessonResumeIndex(0.8f, 10, "block:8"))
        assertEquals(8, desktopLessonResumeIndex(0.8f, 10, null))
        assertEquals(8, desktopLessonResumeIndex(0.8f, 10, "block:99"))
        assertEquals(8, desktopLessonResumeIndex(0.8f, 10, "block:not-a-number"))
        assertEquals(0, desktopLessonResumeIndex(0.8f, 0, "block:2"))
    }

    @Test
    fun malformedOrEmptyLessonBlocksReturnAnEmptyList() {
        assertTrue(parseDesktopLessonBlocks("not-json").isEmpty())
        assertTrue(parseDesktopLessonBlocks("[]").isEmpty())
    }
}
