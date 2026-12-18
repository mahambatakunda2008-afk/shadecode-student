package com.shadecode.student.desktop.storage

import java.nio.file.Files
import java.sql.DriverManager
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
    fun remoteLessonRefreshPreservesProgressAndLocalLessons() {
        val root = Files.createTempDirectory("shadecode-refresh-test")
        DesktopDatabase.open(root, "learner-a").use { database ->
            database.saveSubject(DesktopSubject("physics", "Physics", "physics", 1L))
            database.saveLesson(
                DesktopLesson("remote-1", "physics", "Motion", "Velocity", "", "standard", """[{"content":"Velocity is displacement per time."}]""", updatedAt = 2L),
            )
            database.saveLesson(
                DesktopLesson("local:note-1", "physics", "Notes", "My revision note", "", "local", """[{"content":"Remember the vector direction."}]""", updatedAt = 3L),
            )
            database.saveProgressAndEnqueue(
                DesktopLessonProgress("learner-a", "remote-1", "physics", 0.75f, false, 4L),
                PendingSyncOperation("progress-1", "learner-a", "lesson_progress", """{"lessonId":"remote-1","progress":0.75}""", 4L),
            )
            database.replaceRemoteLessonsForSubject(
                "physics",
                listOf(DesktopLesson("remote-2", "physics", "Forces", "Newton's laws", "", "standard", """[{"content":"A resultant force changes momentum."}]""", updatedAt = 5L)),
            )
            assertEquals(listOf("local:note-1", "remote-2"), database.lessonsForSubject("physics").map { it.id }.sorted())
            assertEquals(0.75f, database.progressForLesson("remote-1")?.progress)
            assertEquals(1, database.pendingSync().size)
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

    @Test
    fun tasksPersistAcrossRestartAndCanBeCompletedOrDeleted() {
        val root = Files.createTempDirectory("shadecode-task-test")
        val task = DesktopTask("task-1", "Revise vectors", "Complete the textbook questions", null, false, 100L, 100L)
        DesktopDatabase.open(root, "learner-a").use { database ->
            database.saveTask(task)
            assertEquals(1, database.tasks(includeCompleted = false).size)
            database.saveTask(task.copy(completed = true, updatedAt = 200L))
            assertEquals(0, database.tasks(includeCompleted = false).size)
        }
        DesktopDatabase.open(root, "learner-a").use { reopened ->
            assertEquals(task.copy(completed = true, updatedAt = 200L), reopened.tasks().single())
            reopened.deleteTask("task-1")
            assertEquals(0, reopened.tasks().size)
        }
        root.toFile().deleteRecursively()
    }


    @Test
    fun calendarEventsPersistAndQueryByOverlappingTimeRange() {
        val root = Files.createTempDirectory("shadecode-calendar-test")
        val event = DesktopCalendarEvent(
            id = "event-1", source = "shadecode", externalId = null,
            title = "Physics revision", description = "Vectors and motion",
            location = "Study desk", startAt = 1_000L, endAt = 2_000L,
            timeZoneId = "Africa/Harare", updatedAt = 900L,
        )
        DesktopDatabase.open(root, "learner-a").use { database ->
            database.saveCalendarEvent(event)
            assertEquals(listOf(event), database.calendarEvents(1_500L, 2_500L))
            assertEquals(emptyList(), database.calendarEvents(2_000L, 3_000L))
        }
        DesktopDatabase.open(root, "learner-a").use { reopened ->
            assertEquals(listOf(event), reopened.calendarEvents(0L, 3_000L))
            reopened.deleteCalendarEvent("event-1")
            assertEquals(emptyList(), reopened.calendarEvents(0L, 3_000L))
        }
        root.toFile().deleteRecursively()
    }

    @Test
    fun reimportingExternalEventUpdatesExistingRecordInsteadOfDuplicating() {
        val root = Files.createTempDirectory("shadecode-calendar-upsert-test")
        DesktopDatabase.open(root, "learner-a").use { database ->
            database.saveCalendarEvent(
                DesktopCalendarEvent(
                    id = "google-local-1", source = "google", externalId = "provider-event-42",
                    title = "Original title", startAt = 1_000L, endAt = 2_000L,
                    timeZoneId = "Africa/Harare", updatedAt = 10L,
                ),
            )
            database.saveCalendarEvent(
                DesktopCalendarEvent(
                    id = "new-random-local-id", source = "google", externalId = "provider-event-42",
                    title = "Updated title", startAt = 3_000L, endAt = 4_000L,
                    timeZoneId = "Africa/Harare", updatedAt = 20L,
                ),
            )
            val events = database.calendarEvents(0L, 5_000L)
            assertEquals(1, events.size)
            assertEquals("google-local-1", events.single().id)
            assertEquals("Updated title", events.single().title)
            assertEquals(20L, events.single().updatedAt)
        }
        root.toFile().deleteRecursively()
    }

    @Test
    fun versionTwoDatabaseMigratesToCalendarSchemaWithoutLosingVersion() {
        val root = Files.createTempDirectory("shadecode-calendar-migration-test")
        val accountDirectory = root.resolve("accounts")
        Files.createDirectories(accountDirectory)
        val accountId = "learner-v2"
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(accountId.toByteArray(Charsets.UTF_8))
            .joinToString("") { byte -> "%02x".format(byte) }
        Class.forName("org.sqlite.JDBC")
        DriverManager.getConnection("jdbc:sqlite:${accountDirectory.resolve(digest)}.db").use { connection ->
            connection.createStatement().use { it.execute("PRAGMA user_version=2") }
        }
        DesktopDatabase.open(root, accountId).use { database ->
            val event = DesktopCalendarEvent(
                id = "migrated-event", title = "Study session", startAt = 10L, endAt = 20L,
                timeZoneId = "Africa/Harare", updatedAt = 5L,
            )
            database.saveCalendarEvent(event)
            assertEquals(listOf(event), database.calendarEvents(0L, 30L))
        }
        root.toFile().deleteRecursively()
    }


    @Test
    fun studyPlanCalendarReconciliationReplacesOnlyPlanOwnedEvents() {
        val root = Files.createTempDirectory("shadecode-study-plan-calendar-test")
        val planEvent = DesktopCalendarEvent(
            id = "study-plan:plan-1:session-1",
            source = "study_plan",
            externalId = "plan-1:session-1",
            title = "Mathematics · Vectors",
            description = "45 minutes · learn · Planned",
            startAt = 1_000L,
            endAt = 86_401_000L,
            allDay = true,
            timeZoneId = "Africa/Harare",
            updatedAt = 100L,
        )
        val personalEvent = DesktopCalendarEvent(
            id = "personal-1",
            source = "shadecode",
            title = "Personal appointment",
            startAt = 2_000L,
            endAt = 3_000L,
            timeZoneId = "Africa/Harare",
            updatedAt = 100L,
        )
        DesktopDatabase.open(root, "learner-a").use { database ->
            database.saveCalendarEvent(personalEvent)
            database.replaceStudyPlanCalendarEvents(listOf(planEvent))
            assertEquals(listOf(planEvent, personalEvent).sortedBy { it.startAt }, database.calendarEvents(0L, 90_000_000L))
            database.replaceStudyPlanCalendarEvents(emptyList())
            assertEquals(listOf(personalEvent), database.calendarEvents(0L, 90_000_000L))
        }
        root.toFile().deleteRecursively()
    }


}
