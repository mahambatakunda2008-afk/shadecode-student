package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NativePracticeEngineTest {
    private fun question(
        answer: String?,
        options: List<String> = listOf("Alpha", "Beta", "Gamma", "Delta"),
    ) = NativePracticeQuestion(
        id = "lesson:1",
        lessonTitle = "Cell structure",
        prompt = "Which option is correct?",
        options = options,
        answer = answer,
        explanation = "Review the relevant concept.",
    )

    @Test fun extractsOnlySupportedPracticeBlocksFromSavedLessons() {
        val lesson = NativeLessonEntity(
            id = "lesson-id",
            subjectId = "subject-id",
            topic = "Cells",
            title = "Cell structure",
            description = "",
            difficulty = "medium",
            blocksJson = """[
                {"type":"concept","content":"A cell is the basic unit of life."},
                {"type":"practice","question":"Which organelle releases energy?","options":["Nucleus","Mitochondrion"],"answer":"Mitochondrion"}
            ]""",
            progress = 0f,
        )

        val questions = extractNativePractice(lesson)
        assertEquals(1, questions.size)
        assertEquals("Which organelle releases energy?", questions.single().prompt)
        assertEquals("Mitochondrion", questions.single().answer)
    }

    @Test fun extractsNestedWorkedReasoningForPracticeFeedback() {
        val lesson = NativeLessonEntity(
            id = "lesson-example",
            subjectId = "subject-id",
            topic = "Algebra",
            title = "Linear equations",
            description = "",
            difficulty = "medium",
            blocksJson = """[
                {"type":"checkpoint","content":"Use the worked example to check your understanding.","example":{"question":"Solve 2x = 8","answer":"x = 4","reasoning":"Divide both sides by two to isolate x."}}
            ]""",
            progress = 0f,
        )

        val extracted = extractNativePractice(lesson).single()
        assertEquals("Solve 2x = 8", extracted.prompt)
        assertEquals("x = 4", extracted.answer)
        assertEquals("Divide both sides by two to isolate x.", extracted.explanation)
    }

    @Test fun explicitPracticeQuestionWinsOverNestedExampleAndExampleOptionsAreKept() {
        val lesson = NativeLessonEntity(
            id = "lesson-priority",
            subjectId = "subject-id",
            topic = "Algebra",
            title = "Linear equations",
            description = "",
            difficulty = "medium",
            blocksJson = """[
                {"type":"checkpoint","question":"What is the next step?","content":"Read the worked example.","example":{"question":"Solve 2x = 8","options":["Divide by 2","Add 2"],"answer":"A","reasoning":"Isolate x by dividing both sides by two."}}
            ]""",
            progress = 0f,
        )

        val extracted = extractNativePractice(lesson).single()
        assertEquals("What is the next step?", extracted.prompt)
        assertEquals(listOf("Divide by 2", "Add 2"), extracted.options)
        assertEquals("A", extracted.answer)
        assertEquals("Isolate x by dividing both sides by two.", extracted.explanation)
    }

    @Test fun instructionalContentRemainsFallbackWhenNoQuestionOrExamplePromptExists() {
        val lesson = NativeLessonEntity(
            id = "lesson-fallback",
            subjectId = "subject-id",
            topic = "Biology",
            title = "Cells",
            description = "",
            difficulty = "easy",
            blocksJson = """[{"type":"practice","content":"Explain the function of the nucleus."}]""",
            progress = 0f,
        )

        assertEquals("Explain the function of the nucleus.", extractNativePractice(lesson).single().prompt)
    }

    @Test fun snapshotsAndAnswersSurviveSerialization() {
        val original = listOf(question("B"), question("1"))
        val restored = decodeNativePracticeQuestions(encodeNativePracticeQuestions(original))
        assertEquals(original, restored)

        val answers = listOf(1, null, 0)
        assertEquals(answers, decodeNativePracticeAnswers(encodeNativePracticeAnswers(answers), listOf(question("A"), question("B"), question("C"))))

        val confirmed = listOf(true, false, true)
        assertEquals(confirmed, decodeNativePracticeConfirmed(encodeNativePracticeConfirmed(confirmed), 3))
    }

    @Test fun restoredAnswersOutsideTheirQuestionOptionRangeAreDiscarded() {
        val questions = listOf(
            question("A", options = listOf("Alpha", "Beta")),
            question("A", options = emptyList()),
            question("A", options = listOf("Alpha")),
        )
        assertEquals(
            listOf(null, null, null),
            decodeNativePracticeAnswers("[\"not-an-index\",0,9]", questions),
        )
    }

    @Test fun malformedSavedAnswersRecoverAsUnansweredInsteadOfCrashing() {
        val questions = listOf(question("A"), question("B"))
        assertEquals(listOf(null, null), decodeNativePracticeAnswers("not-json", questions))
    }

    @Test fun gradesAnswerTextLettersAndOneBasedNumbers() {
        assertEquals(1, nativePracticeCorrectOption(question("B")))
        assertEquals(0, nativePracticeCorrectOption(question("1")))
        assertEquals(2, nativePracticeCorrectOption(question("Gamma")))
        assertEquals(4, nativePracticeCorrectOption(question("E", options = listOf("A", "B", "C", "D", "E"))))
        assertEquals(2, nativePracticeCorrectOption(question("Option C. Gamma")))
        assertEquals(2, nativePracticeCorrectOption(question("C: Gamma")))
        assertEquals(2, nativePracticeCorrectOption(question("Option C - Gamma")))
        assertEquals(2, nativePracticeCorrectOption(question("Answer C - Gamma")))
        assertEquals(2, nativePracticeCorrectOption(question("Answer: C")))
        assertEquals(2, nativePracticeCorrectOption(question("Option: C")))
        assertNull(nativePracticeCorrectOption(question("Not in the options")))
    }

    @Test fun scoreIncludesOnlyConfirmedAndAutomaticallyGradableAnswers() {
        val questions = listOf(question("B"), question("1"), question("Manual marking required"))
        val score = scoreNativePractice(
            questions = questions,
            answers = listOf(1, 0, 2),
            confirmed = listOf(true, true, true),
        )
        assertEquals(2, score.correct)
        assertEquals(2, score.graded)
        assertEquals(3, score.total)
        assertEquals(100, score.percentage)
    }

    @Test fun unansweredAndUnconfirmedQuestionsDoNotAffectTheScore() {
        val score = scoreNativePractice(
            questions = listOf(question("A"), question("B")),
            answers = listOf(0, 1),
            confirmed = listOf(true, false),
        )
        assertEquals(1, score.correct)
        assertEquals(1, score.graded)
        assertTrue(score.percentage == 100)
    }
}
