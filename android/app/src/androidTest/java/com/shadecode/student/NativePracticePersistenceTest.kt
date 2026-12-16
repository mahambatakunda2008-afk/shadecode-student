package com.shadecode.student

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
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
}
