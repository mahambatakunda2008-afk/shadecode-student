package com.shadecode.student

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
