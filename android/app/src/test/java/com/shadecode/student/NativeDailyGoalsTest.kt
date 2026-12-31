package com.shadecode.student

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeDailyGoalsTest {
    private val today = LocalDate.of(2026, 12, 31)

    @Test
    fun urgentExamRanksBeforeResumeLessonAndLaterExam() {
        val exams = listOf(
            NativeUpcomingExam("later", "Biology", "2027-01-12"),
            NativeUpcomingExam("urgent", "Physics", "2027-01-04"),
        )
        val lesson = NativeDailyLesson("lesson-1", "Waves", "Physics", 0.6f)

        val goals = buildNativeDailyGoals(exams, lesson, today, limit = 3)

        assertEquals(
            listOf(NativeDailyGoalKind.EXAM_PREP, NativeDailyGoalKind.RESUME_LESSON, NativeDailyGoalKind.EXAM_PREP),
            goals.map { it.kind },
        )
        assertEquals("Physics exam in 4 days", goals[0].title)
        assertEquals("Finish Waves", goals[1].title)
        assertEquals("Biology exam in 12 days", goals[2].title)
    }

    @Test
    fun keepsOnlyNearestExamPerSubjectAndIgnoresOutsideWindowOrInvalidDates() {
        val exams = listOf(
            NativeUpcomingExam("far", "Chemistry", "2027-03-01"),
            NativeUpcomingExam("later", "Physics", "2027-01-10"),
            NativeUpcomingExam("near", "physics", "2027-01-03"),
            NativeUpcomingExam("bad", "Maths", "not-a-date"),
        )

        val goals = buildNativeDailyGoals(exams, null, today, limit = 5)

        assertEquals(1, goals.size)
        assertEquals("physics exam in 3 days", goals.single().title)
    }

    @Test
    fun includesTodayExamAndDoesNotCreateLessonGoalForCompletedProgress() {
        val exams = listOf(NativeUpcomingExam("today", "Maths", today.toString()))
        val lesson = NativeDailyLesson("done", "Algebra", "Maths", 1f)

        val goals = buildNativeDailyGoals(exams, lesson, today)

        assertEquals(1, goals.size)
        assertEquals("Maths exam today", goals.single().title)
        assertTrue(goals.single().kind == NativeDailyGoalKind.EXAM_PREP)
    }

    @Test
    fun respectsGoalLimit() {
        val exams = listOf(
            NativeUpcomingExam("a", "Maths", "2027-01-01"),
            NativeUpcomingExam("b", "Physics", "2027-01-02"),
            NativeUpcomingExam("c", "Biology", "2027-01-03"),
        )

        assertEquals(2, buildNativeDailyGoals(exams, null, today, limit = 2).size)
    }
}
