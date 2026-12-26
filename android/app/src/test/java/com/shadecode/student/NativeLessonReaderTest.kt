package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeLessonReaderTest {
    @Test fun activeReadingDurationCountsOnlyForegroundIntervalsAndIsBounded() {
        assertEquals(60, nativeActiveReadingDurationSeconds(0, 1_000L, 61_000L))
        assertEquals(90, nativeActiveReadingDurationSeconds(30, 1_000L, 61_000L))
        assertEquals(30, nativeActiveReadingDurationSeconds(30, null, 61_000L))
        assertEquals(0, nativeActiveReadingDurationSeconds(0, 5_000L, 4_000L))
        assertEquals(300, nativeActiveReadingDurationSeconds(0, 1_000L, 900_000L))
    }

    @Test fun learnerMemoryEventIdentityIsStableAndAccountScoped() {
        val first = nativeLearnerMemoryEventId("account-a", "lesson-1", "lesson_section_viewed", 2)
        assertEquals(first, nativeLearnerMemoryEventId("account-a", "lesson-1", "lesson_section_viewed", 2))
        assertTrue(Regex("^le_[a-f0-9]{32}$").matches(first))
        assertTrue(first != nativeLearnerMemoryEventId("account-b", "lesson-1", "lesson_section_viewed", 2))
        assertTrue(first != nativeLearnerMemoryEventId("account-a", "lesson-1", "lesson_section_viewed", 3))
        assertTrue(first != nativeLearnerMemoryEventId("account-a", "lesson-1", "lesson_opened"))
    }

    @Test fun resumesTheExactLastVisitedSectionBeforeUsingCompletionPercentage() {
        assertEquals(2, nativeLessonResumeIndex(0.8f, 10, "block:2"))
        assertEquals(8, nativeLessonResumeIndex(0.8f, 10, "block:8"))
        assertEquals(8, nativeLessonResumeIndex(0.8f, 10, null))
        assertEquals(8, nativeLessonResumeIndex(0.8f, 10, "block:99"))
        assertEquals(8, nativeLessonResumeIndex(0.8f, 10, "block:not-a-number"))
        assertEquals(0, nativeLessonResumeIndex(0.8f, 0, "block:2"))
    }

    @Test fun parsesWorkedExamplesStepsFormulasAndPracticeAnswers() {
        val blocks = parseNativeLessonBlocks(
            """[
              {
                "type":"worked_example",
                "title":"Calculate acceleration",
                "content":"Use Newton's second law.",
                "formula":"F = ma",
                "steps":["Identify force and mass","Divide force by mass"],
                "example":{"question":"A 10 N force acts on a 5 kg object.","reasoning":"10 / 5 = 2","answer":"2 m/s²"},
                "options":["1 m/s²","2 m/s²"],
                "correctAnswer":"B"
              }
            ]""",
        )

        assertEquals(1, blocks.size)
        val block = blocks.single()
        assertEquals("worked_example", block.type)
        assertEquals("Calculate acceleration", block.title)
        assertEquals("F = ma", block.formula)
        assertEquals(2, block.steps.size)
        assertEquals("A 10 N force acts on a 5 kg object.", block.exampleQuestion)
        assertEquals("2 m/s²", block.exampleAnswer)
        assertEquals(listOf("1 m/s²", "2 m/s²"), block.options)
        assertEquals("B", block.answer)
    }

    @Test fun supportsLegacyFieldAliasesAndStringSteps() {
        val blocks = parseNativeLessonBlocks(
            """[
              {
                "kind":"concept",
                "heading":"Gradient",
                "body":"Gradient measures steepness.",
                "equation":"m = (y₂-y₁)/(x₂-x₁)",
                "step":"Choose two points\nSubtract y-values\nSubtract x-values",
                "answer":"Rise divided by run"
              }
            ]""",
        )

        val block = blocks.single()
        assertEquals("concept", block.type)
        assertEquals("Gradient", block.title)
        assertEquals("Gradient measures steepness.", block.content)
        assertEquals(3, block.steps.size)
        assertEquals("Rise divided by run", block.answer)
    }

    @Test fun malformedOrNonObjectBlocksDoNotCrashTheReader() {
        assertTrue(parseNativeLessonBlocks("not-json").isEmpty())
        assertTrue(parseNativeLessonBlocks("""[null, 7, "text"]""").isEmpty())
    }

    @Test fun blankOptionalExampleFieldsAreNotRenderedAsEmptyValues() {
        val block = parseNativeLessonBlocks(
            """[{"content":"A complete explanation.","example":{"question":" ","answer":"Useful reasoning"}}]""",
        ).single()

        assertEquals(null, block.exampleQuestion)
        assertEquals("Useful reasoning", block.exampleAnswer)
    }
}
