package com.shadecode.student

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class NativePracticePersistenceTest {
    @Test
    fun unfinishedAttemptSurvivesDatabaseCloseAndReopen() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "practice-recovery-${UUID.randomUUID()}.db"
        val now = System.currentTimeMillis()
        val attempt = NativePracticeAttemptEntity(
            attemptId = UUID.randomUUID().toString(),
            subjectId = "subject-test",
            questionsJson = """[{"id":"lesson:1","lessonTitle":"Algebra","prompt":"Solve x + 2 = 5","options":["2","3"],"answer":"3","explanation":"Subtract two."}]""",
            answersJson = "[1]",
            confirmedJson = "[false]",
            currentIndex = 0,
            status = "in_progress",
            startedAt = now,
            updatedAt = now,
        )

        try {
            val firstOpen = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            firstOpen.practiceAttempts().save(attempt)
            firstOpen.close()

            val afterRestart = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                val restored = afterRestart.practiceAttempts().latest("subject-test")
                assertNotNull(restored)
                assertEquals(attempt, restored)
                assertEquals(listOf(attempt), afterRestart.practiceAttempts().history("subject-test"))
            } finally {
                afterRestart.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }
    @Test
    fun queuedLessonCreateSurvivesStoreRecreationAndRemainsAccountScoped() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val accountA = "recovery-test-${UUID.randomUUID()}"
        val accountB = "recovery-test-${UUID.randomUUID()}"
        val payload = JSONObject()
            .put("localId", "local:recovery-test")
            .put("id", UUID.randomUUID().toString())
            .put("title", "Recovered lesson")
        val firstStore = NativeStore(context)
        val queued = firstStore.enqueuePendingOperation(accountA, "lesson_create", payload)

        val reopenedStore = NativeStore(context)
        assertEquals(listOf(queued), reopenedStore.pendingOperations(accountA))
        assertTrue(reopenedStore.pendingOperations(accountB).isEmpty())

        reopenedStore.removePendingOperation(accountA, queued.id)
        assertTrue(NativeStore(context).pendingOperations(accountA).isEmpty())
    }


    @Test
    fun completedAttemptAndRetakeRemainInHistoryAfterDatabaseReopen() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "practice-retake-${UUID.randomUUID()}.db"
        val subjectId = "subject-retake"
        val now = System.currentTimeMillis()
        val completed = NativePracticeAttemptEntity(
            attemptId = UUID.randomUUID().toString(),
            subjectId = subjectId,
            questionsJson = """[{"id":"lesson:1","lessonTitle":"Algebra","prompt":"Solve x + 2 = 5","options":["2","3"],"answer":"3","explanation":"Subtract two."}]""",
            answersJson = "[1]",
            confirmedJson = "[true]",
            currentIndex = 0,
            status = "completed",
            startedAt = now - 1_000,
            updatedAt = now - 500,
            completedAt = now - 500,
        )
        val retake = NativePracticeAttemptEntity(
            attemptId = UUID.randomUUID().toString(),
            subjectId = subjectId,
            questionsJson = completed.questionsJson,
            answersJson = "[null]",
            confirmedJson = "[false]",
            currentIndex = 0,
            status = "in_progress",
            startedAt = now,
            updatedAt = now,
        )

        try {
            val firstOpen = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            firstOpen.practiceAttempts().save(completed)
            firstOpen.practiceAttempts().save(retake)
            firstOpen.close()

            val reopened = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                val history = reopened.practiceAttempts().history(subjectId)
                assertEquals(2, history.size)
                assertEquals(retake, reopened.practiceAttempts().latest(subjectId))
                assertEquals(retake.attemptId, history.first().attemptId)
                assertEquals("in_progress", history.first().status)
                assertEquals(completed.attemptId, history.last().attemptId)
                assertEquals("completed", history.last().status)
            } finally {
                reopened.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }
}
