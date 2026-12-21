package com.shadecode.student.desktop

import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.runBlocking

class FileStudyReminderStoreTest {
    @Test
    fun reminderSurvivesStoreRecreationAndIsDeliveredOnlyOnce() = withTempDirectory { root ->
        val store = FileStudyReminderStore(root)
        val reminder = DesktopStudyReminder(
            learnerId = "learner-a",
            sessionId = "session-1",
            title = "Mathematics revision",
            startsAtEpochMillis = 20_000L,
            remindAtEpochMillis = 10_000L,
        )
        runBlocking { store.schedule(reminder) }

        val reopened = FileStudyReminderStore(root)
        runBlocking {
            assertEquals(listOf(reminder), reopened.list("learner-a"))
            assertEquals(listOf(reminder), reopened.due("learner-a", 10_000L))
            reopened.markDelivered("learner-a", "session-1", 10_001L)
            assertTrue(reopened.due("learner-a", 30_000L).isEmpty())
            assertTrue(reopened.list("learner-a").isEmpty())
            assertTrue(reopened.due("learner-b", 30_000L).isEmpty())

            val rescheduled = reminder.copy(remindAtEpochMillis = 15_000L)
            reopened.schedule(rescheduled)
            assertEquals(listOf(rescheduled), reopened.list("learner-a"))
        }
    }

    @Test
    fun reschedulingReplacesAnExistingReminderAndCancelRemovesIt() = withTempDirectory { root ->
        val store = FileStudyReminderStore(root)
        val first = DesktopStudyReminder("learner-a", "session-1", "First", 20_000L, 10_000L)
        val replacement = first.copy(title = "Updated", remindAtEpochMillis = 12_000L)
        runBlocking {
            store.schedule(first)
            store.schedule(replacement)
            assertEquals(listOf(replacement), store.due("learner-a", 12_000L))
            store.cancel("learner-a", "session-1")
            assertTrue(store.list("learner-a").isEmpty())
            assertTrue(store.due("learner-a", 30_000L).isEmpty())
        }
    }

    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-reminders-test")
        try { block(root) } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
