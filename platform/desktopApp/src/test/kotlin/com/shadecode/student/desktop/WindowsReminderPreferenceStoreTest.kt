package com.shadecode.student.desktop

import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class WindowsReminderPreferenceStoreTest {
    @Test
    fun backgroundNotificationsAreDisabledUntilExplicitlyEnabled() {
        val root = Files.createTempDirectory("reminder-preferences")
        val store = WindowsReminderPreferenceStore(root)

        assertFalse(store.isEnabled("learner-a"))

        store.setEnabled("learner-a", true)
        assertTrue(store.isEnabled("learner-a"))

        store.setEnabled("learner-a", false)
        assertFalse(store.isEnabled("learner-a"))
    }

    @Test
    fun preferencesAreIsolatedByLearner() {
        val root = Files.createTempDirectory("reminder-preferences")
        val store = WindowsReminderPreferenceStore(root)

        store.setEnabled("learner-a", true)

        assertTrue(store.isEnabled("learner-a"))
        assertFalse(store.isEnabled("learner-b"))
        assertNotEquals(
            store.preferencePathForTest("learner-a"),
            store.preferencePathForTest("learner-b"),
        )
    }

    @Test
    fun unreadablePreferenceFailsClosed() {
        val root = Files.createTempDirectory("reminder-preferences")
        val store = WindowsReminderPreferenceStore(root)
        Files.createDirectories(root)
        Files.writeString(store.preferencePathForTest("learner-a"), "{not-json")

        assertFalse(store.isEnabled("learner-a"))
    }

    @Test
    fun preferenceFilenameDoesNotExposeLearnerIdentifier() {
        val root = Files.createTempDirectory("reminder-preferences")
        val store = WindowsReminderPreferenceStore(root)
        val path = store.preferencePathForTest("learner-private-id")

        assertFalse(path.fileName.toString().contains("learner-private-id"))
    }
}
