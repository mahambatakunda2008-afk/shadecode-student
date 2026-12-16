package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeNotificationRoutingTest {
    @Test
    fun categoryLabelsNormalizeServerAliases() {
        assertEquals("study_session", notificationTypeKey(" Study-Session "))
        assertEquals("Study and learning", notificationTypeLabel("study-session"))
        assertEquals("Streaks", notificationTypeLabel("streaks"))
        assertEquals("Achievements", notificationTypeLabel("ACHIEVEMENTS"))
        assertEquals("Results", notificationTypeLabel("exam-results"))
        assertEquals("Deadlines", notificationTypeLabel("task-deadline"))
        assertEquals("Announcements", notificationTypeLabel("announcements"))
        assertEquals("School messages", notificationTypeLabel("teacher_message"))
    }

    @Test
    fun categoryPreferencesGateEveryLearningAndSchoolNotification() {
        val defaults = NativeNotificationPreferences()
        assertTrue(preferencesForType("study-session", defaults))
        assertTrue(preferencesForType("lesson-ready", defaults))
        assertTrue(preferencesForType("cortex_insight", defaults))
        assertTrue(preferencesForType("exam-results", defaults))
        assertTrue(preferencesForType("teacher-message", defaults))

        assertFalse(preferencesForType("lesson_ready", defaults.copy(lessonReady = false)))
        assertFalse(preferencesForType("cortex_insight", defaults.copy(cortexInsights = false)))
        assertFalse(preferencesForType("study_reminder", defaults.copy(studyReminders = false)))
        assertFalse(preferencesForType("exam_result", defaults.copy(examResults = false)))
        assertFalse(preferencesForType("teacher_message", defaults.copy(announcements = false)))
        assertFalse(preferencesForType("lesson_ready", defaults.copy(enabled = false)))
        assertFalse(preferencesForType("unknown_future_type", defaults))
    }
}
