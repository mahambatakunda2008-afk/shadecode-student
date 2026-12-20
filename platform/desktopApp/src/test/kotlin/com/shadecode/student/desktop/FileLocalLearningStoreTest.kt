package com.shadecode.student.desktop

import com.shadecode.student.core.CachedLesson
import com.shadecode.student.core.LearningProgress
import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertFails
import kotlin.test.assertTrue

class FileLocalLearningStoreTest {
    @Test
    fun lessonSurvivesStoreRecreationAndKeepsLargeContent() = withTempDirectory { root ->
        val lesson = CachedLesson(
            learnerId = "learner-a",
            lessonId = "lesson-1",
            title = "Algorithms",
            content = "content-".repeat(20_000),
            contentVersion = "v3",
            cachedAtEpochMillis = 1234,
        )
        runBlocking { FileLocalLearningStore(root).saveLesson(lesson) }

        val reopened = FileLocalLearningStore(root)
        val actual = runBlocking { reopened.getLesson("learner-a", "lesson-1") }

        assertEquals(lesson, actual)
    }

    @Test
    fun lessonsAndProgressAreIsolatedByLearner() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        val first = CachedLesson("learner-a", "same-lesson", "A", "A content", "v1", 1)
        val second = CachedLesson("learner-b", "same-lesson", "B", "B content", "v1", 2)
        val progress = LearningProgress("learner-a", "same-lesson", true, "section-4", 3, 2)

        runBlocking {
            store.saveLesson(first)
            store.saveLesson(second)
            store.saveProgress(progress)
        }

        runBlocking {
            assertEquals(first, store.getLesson("learner-a", "same-lesson"))
            assertEquals(second, store.getLesson("learner-b", "same-lesson"))
            assertNull(store.getLesson("learner-c", "same-lesson"))
            assertEquals(progress, store.getProgress("learner-a", "same-lesson"))
            assertNull(store.getProgress("learner-b", "same-lesson"))
        }
    }

    @Test
    fun cachedLessonListingReturnsOnlyTheRequestedLearnerAndSkipsCorruptEntries() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        runBlocking {
            store.saveLesson(CachedLesson("learner-a", "lesson-a", "A", "content A", "v1", 10))
            store.saveLesson(CachedLesson("learner-b", "lesson-b", "B", "content B", "v1", 20))
        }
        val recordDirectory = root.resolve("lessons")
        val corrupt = Files.createTempFile(recordDirectory, "corrupt-", ".bin")
        Files.write(corrupt, byteArrayOf(1, 2, 3))

        val learnerA = runBlocking { store.listCachedLessons("learner-a") }
        val learnerB = runBlocking { store.listCachedLessons("learner-b") }
        val learnerC = runBlocking { store.listCachedLessons("learner-c") }

        assertEquals(listOf("lesson-a"), learnerA.map { it.lessonId })
        assertEquals(listOf("lesson-b"), learnerB.map { it.lessonId })
        assertTrue(learnerC.isEmpty())
    }

    @Test
    fun replacementDoesNotLeaveTemporaryFiles() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        val original = CachedLesson("learner-a", "lesson-1", "Title", "old", "v1", 1)
        val updated = original.copy(content = "new content", contentVersion = "v2", cachedAtEpochMillis = 2)

        runBlocking {
            store.saveLesson(original)
            store.saveLesson(updated)
            assertEquals(updated, store.getLesson("learner-a", "lesson-1"))
        }

        Files.list(root.resolve("lessons")).use { files ->
            assertTrue(files.noneMatch { it.fileName.toString().endsWith(".tmp") })
        }
    }

    @Test
    fun corruptRecordFailsInsteadOfBeingReportedAsMissing() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        runBlocking {
            store.saveLesson(CachedLesson("learner-a", "lesson-1", "Title", "Text", "v1", 1))
        }
        val record = Files.list(root.resolve("lessons")).use { it.findFirst().orElseThrow() }
        Files.write(record, byteArrayOf(0, 1, 2))

        val failure = runCatching {
            runBlocking { store.getLesson("learner-a", "lesson-1") }
        }.exceptionOrNull()

        assertNotNull(failure)
        assertTrue(failure is Exception)
    }

    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-learning-store-test")
        try {
            block(root)
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
