package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeTopicMatchingTest {
    @Test
    fun matchesExactTopicIgnoringCaseAndWhitespace() {
        assertTrue(nativeLessonMatchesRequestedTopic("Waves", "Introduction to Physics", "  waves  "))
    }

    @Test
    fun matchesRequestedTopicInsideSavedLessonTopicOrTitle() {
        assertTrue(nativeLessonMatchesRequestedTopic("Electromagnetic induction", "Faraday's law", "induction"))
        assertTrue(nativeLessonMatchesRequestedTopic("Mechanics", "Applications of Newton's Laws", "newton"))
    }

    @Test
    fun rejectsBlankOrUnrelatedRequests() {
        assertFalse(nativeLessonMatchesRequestedTopic("Mechanics", "Forces", "  "))
        assertFalse(nativeLessonMatchesRequestedTopic("Mechanics", "Forces", "Organic chemistry"))
    }
}


    @Test
    fun dashboardReviewOpensMatchingSavedLesson() {
        val result = resolveNativeTopicReview(
            selectedSubjectName = "Physics",
            requestedSubjectName = "physics",
            requestedTopic = "  induction ",
            lessons = listOf(
                "Mechanics" to "Newton's laws",
                "Electromagnetic induction" to "Faraday's law",
            ),
        )

        assertEquals(1, result?.matchedLessonIndex)
        assertNull(result?.generationTopic)
    }

    @Test
    fun dashboardReviewKeepsUnmatchedTopicForLessonGeneration() {
        val result = resolveNativeTopicReview(
            selectedSubjectName = "Physics",
            requestedSubjectName = "Physics",
            requestedTopic = "  Circular motion ",
            lessons = listOf("Mechanics" to "Newton's laws"),
        )

        assertNull(result?.matchedLessonIndex)
        assertEquals("Circular motion", result?.generationTopic)
    }

    @Test
    fun dashboardReviewDoesNotResolveAgainstWrongSubject() {
        val result = resolveNativeTopicReview(
            selectedSubjectName = "Chemistry",
            requestedSubjectName = "Physics",
            requestedTopic = "Induction",
            lessons = listOf("Induction" to "Electromagnetic induction"),
        )

        assertNull(result)
    }
