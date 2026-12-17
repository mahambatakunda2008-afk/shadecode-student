package com.shadecode.student.desktop.storage

import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class DesktopDatabaseTest {
    @Test
    fun progressAndOutboxSurviveCloseAndReopen() {
        val root = Files.createTempDirectory("shadecode-db-test")
        val progress = DesktopLessonProgress("learner-1", "lesson-physics-01", "physics", 0.65f, false, 100L)
        val operation = PendingSyncOperation(
            "op-001", "learner-1", "lesson.progress.updated",
            """{"lessonId":"lesson-physics-01","progress":0.65}""", 101L,
        )
        DesktopDatabase.open(root, "learner-1").use { database ->
            database.saveSubject(DesktopSubject("physics", "Physics", "physics", 90L))
            database.saveLesson(DesktopLesson(
                "lesson-physics-01", "physics", "Motion", "Speed and velocity",
                "An introduction", "O Level",
                """[{"type":"text","content":"Speed is distance divided by time."}]""",
                updatedAt = 95L,
            ))
            database.saveProgressAndEnqueue(progress, operation)
        }
        DesktopDatabase.open(root, "learner-1").use { reopened ->
            assertEquals("Physics", reopened.subjects().single().name)
            assertEquals("Speed and velocity", reopened.lessonsForSubject("physics").single().title)
            assertEquals(progress, reopened.progressForLesson("lesson-physics-01"))
            assertEquals(operation, reopened.pendingSync().single())
        }
        root.toFile().deleteRecursively()
    }

    @Test
    fun accountsReceiveSeparateDatabases() {
        val root = Files.createTempDirectory("shadecode-account-test")
        DesktopDatabase.open(root, "learner-a").use { database ->
            database.saveProgressAndEnqueue(
                DesktopLessonProgress("learner-a", "lesson-1", "maths", 1f, true, 10L),
                PendingSyncOperation("op-a", "learner-a", "lesson.completed", "{}", 11L),
            )
        }
        DesktopDatabase.open(root, "learner-b").use { other ->
            assertNull(other.progressForLesson("lesson-1"))
            assertEquals(0, other.pendingSync().size)
        }
        root.toFile().deleteRecursively()
    }

    @Test
    fun rejectsCrossAccountWrites() {
        val root = Files.createTempDirectory("shadecode-account-guard-test")
        DesktopDatabase.open(root, "learner-a").use { database ->
            assertFailsWith<IllegalArgumentException> {
                database.saveProgressAndEnqueue(
                    DesktopLessonProgress("learner-b", "lesson-1", "maths", 0.5f, false, 10L),
                    PendingSyncOperation("op-b", "learner-b", "lesson.updated", "{}", 11L),
                )
            }
            assertNull(database.progressForLesson("lesson-1"))
        }
        root.toFile().deleteRecursively()
    }

    @Test
    fun duplicateOutboxOperationIsIdempotent() {
        val root = Files.createTempDirectory("shadecode-outbox-test")
        val operation = PendingSyncOperation("stable-op", "learner-a", "lesson.updated", """{"v":1}""", 10L)
        DesktopDatabase.open(root, "learner-a").use { database ->
            database.saveProgressAndEnqueue(
                DesktopLessonProgress("learner-a", "lesson-1", "maths", 0.2f, false, 10L), operation,
            )
            database.saveProgressAndEnqueue(
                DesktopLessonProgress("learner-a", "lesson-1", "maths", 0.4f, false, 20L),
                operation.copy(payload = """{"v":2}""", createdAt = 20L),
            )
            assertEquals(1, database.pendingSync().size)
            assertEquals(0.4f, database.progressForLesson("lesson-1")?.progress)
        }
        root.toFile().deleteRecursively()
    }
}
