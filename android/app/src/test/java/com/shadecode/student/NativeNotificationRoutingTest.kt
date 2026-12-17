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
    fun deviceNotificationsUseTheMatchingAndroidChannelForEveryCategory() {
        assertEquals(NativeNotifications.CHANNEL_STUDY, nativeNotificationChannelForType("study-session"))
        assertEquals(NativeNotifications.CHANNEL_STUDY, nativeNotificationChannelForType("lesson-ready"))
        assertEquals(NativeNotifications.CHANNEL_STUDY, nativeNotificationChannelForType("lesson_progress"))
        assertEquals(NativeNotifications.CHANNEL_STUDY, nativeNotificationChannelForType("cortex-insight"))
        assertEquals(NativeNotifications.CHANNEL_STUDY, nativeNotificationChannelForType("achievements"))
        assertEquals(NativeNotifications.CHANNEL_STUDY, nativeNotificationChannelForType("streaks"))
        assertEquals(NativeNotifications.CHANNEL_TASKS, nativeNotificationChannelForType("task-deadline"))
        assertEquals(NativeNotifications.CHANNEL_EXAMS, nativeNotificationChannelForType("exam-results"))
        assertEquals(NativeNotifications.CHANNEL_ANNOUNCEMENTS, nativeNotificationChannelForType("teacher-message"))
        assertEquals(NativeNotifications.CHANNEL_ANNOUNCEMENTS, nativeNotificationChannelForType("attendance"))
        assertEquals(NativeNotifications.CHANNEL_SYSTEM, nativeNotificationChannelForType("system"))
        assertEquals(NativeNotifications.CHANNEL_SYSTEM, nativeNotificationChannelForType("future-type"))
    }

    @Test
    fun notificationRoutesPreserveNativeDestinationAndResourceIdentifiers() {
        assertEquals("tasks/123", nativeNotificationDestinationForHref("/tasks/123?source=reminder"))
        assertEquals("announcements/550e8400-e29b-41d4-a716-446655440000", nativeNotificationDestinationForHref("/announcements/550e8400-e29b-41d4-a716-446655440000"))
        assertEquals("school-messages/550e8400-e29b-41d4-a716-446655440000", nativeNotificationDestinationForHref("/school-messages/550e8400-e29b-41d4-a716-446655440000"))
        assertEquals("exam-sim", nativeNotificationDestinationForHref("/exam-sim"))
        assertEquals("learn/topic-1", nativeNotificationDestinationForHref("/learn/topic-1#lesson"))
        assertEquals("home", nativeNotificationDestinationForHref("https://example.com/tasks"))
        assertEquals("home", nativeNotificationDestinationForHref(null))
    }

    @Test
    fun notificationActionLabelsSupportNestedRoutes() {
        assertEquals("Open tasks", nativeNotificationActionLabel("tasks/123"))
        assertEquals("Resume study", nativeNotificationActionLabel("focus/session-1"))
        assertEquals("Continue practice", nativeNotificationActionLabel("exam-sim/mock-1"))
        assertEquals("Continue practice", nativeNotificationActionLabel("past-papers/paper-2"))
        assertEquals("Open lesson", nativeNotificationActionLabel("learn/physics/topic-1"))
        assertEquals("View announcement", nativeNotificationActionLabel("announcements/123"))
        assertEquals("Open message", nativeNotificationActionLabel("school-messages/123"))
        assertEquals("Open virtual lab", nativeNotificationActionLabel("virtual-lab/chemistry"))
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
