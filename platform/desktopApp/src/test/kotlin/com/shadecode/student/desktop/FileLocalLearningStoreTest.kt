package com.shadecode.student.desktop

import com.shadecode.student.core.CachedLesson
import com.shadecode.student.core.LearningProgress
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import java.io.BufferedOutputStream
import java.io.DataOutputStream
import java.nio.file.Files
import java.security.MessageDigest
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
    fun cachedLessonSubjectOwnershipSurvivesStoreRecreationAndListing() = withTempDirectory { root ->
        val lesson = CachedLesson(
            learnerId = "learner-a",
            lessonId = "physics-lesson",
            title = "Forces",
            content = "lesson blocks",
            contentVersion = "v7",
            cachedAtEpochMillis = 77,
            subjectId = "physics",
        )
        runBlocking { FileLocalLearningStore(root).saveLesson(lesson) }

        val reopened = FileLocalLearningStore(root)
        runBlocking {
            assertEquals("physics", reopened.getLesson("learner-a", "physics-lesson")?.subjectId)
            assertEquals("physics", reopened.listCachedLessons("learner-a").single().subjectId)
        }
    }

    @Test
    fun legacyVersionOneAndTwoLessonsRemainReadable() = withTempDirectory { root ->
        for (version in 1..2) {
            writeLegacyLessonRecord(
                root = root,
                version = version,
                learnerId = "learner-a",
                lessonId = "legacy-$version",
                title = "Legacy lesson $version",
                content = "legacy content",
                contentVersion = "v$version",
                cachedAtEpochMillis = version.toLong(),
            )
        }

        val store = FileLocalLearningStore(root)
        runBlocking {
            for (version in 1..2) {
                val lesson = store.getLesson("learner-a", "legacy-$version")
                assertNotNull(lesson)
                assertEquals("legacy content", lesson.content)
                assertEquals("uncategorized", lesson.subjectId)
            }
            assertEquals(2, store.listCachedLessons("learner-a").size)
        }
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
            val savedProgress = store.getProgress("learner-a", "same-lesson")
            assertNotNull(savedProgress)
            assertEquals(progress.copy(syncPending = true), savedProgress)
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
    fun progressListingIncludesAcknowledgedRecordsAndOnlyTheRequestedLearner() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        runBlocking {
            store.saveProgress(LearningProgress("learner-a", "lesson-a", false, "block:1", 100, 1, 0.25f))
            store.saveProgress(LearningProgress("learner-b", "lesson-b", true, "block:3", 200, 1, 1f))
            val learnerA = store.listProgress("learner-a")
            assertEquals(listOf("lesson-a"), learnerA.map { it.lessonId })
            assertTrue(learnerA.single().syncPending)
            assertTrue(store.acknowledgeProgressSync("learner-a", "lesson-a", learnerA.single().revision))
            val afterAck = store.listProgress("learner-a")
            assertEquals(1, afterAck.size)
            assertTrue(!afterAck.single().syncPending)
            assertTrue(store.listProgress("learner-c").isEmpty())
        }
    }

    @Test
    fun pendingProgressSurvivesStoreRecreationAndCoalescesToTheNewestMonotonicValue() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        runBlocking {
            store.saveProgress(LearningProgress("learner-a", "lesson-1", false, "block:1", 100, 10, 0.25f))
            store.saveProgress(LearningProgress("learner-a", "lesson-1", false, "block:3", 200, 11, 0.60f))
            // A stale local snapshot must not lower progress or move the revision backwards.
            store.saveProgress(LearningProgress("learner-a", "lesson-1", false, "block:2", 150, 9, 0.40f))
        }

        val reopened = FileLocalLearningStore(root)
        runBlocking {
            val pending = reopened.listPendingProgress("learner-a")
            assertEquals(1, pending.size)
            assertEquals(0.60f, pending.single().progress)
            assertEquals(12L, pending.single().revision)
            assertEquals("block:3", pending.single().lastSectionId)
            assertTrue(pending.single().syncPending)
        }
    }

    @Test
    fun newerTimestampKeepsSectionEvenWhenCallerRevisionIsLower() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        runBlocking {
            store.saveProgress(LearningProgress("learner-a", "lesson-time", false, "block:2", 200, 20, 0.4f))
            store.saveProgress(LearningProgress("learner-a", "lesson-time", false, "block:3", 300, 1, 0.6f))

            val saved = store.getProgress("learner-a", "lesson-time")!!
            assertEquals("block:3", saved.lastSectionId)
            assertEquals(0.6f, saved.progress)
            assertEquals(21L, saved.revision)
        }
    }

    @Test
    fun concurrentProgressWritesDoNotLoseMonotonicUpdatesOrRevisions() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        runBlocking {
            coroutineScope {
                (1..24).map { revision ->
                    async {
                        store.saveProgress(
                            LearningProgress(
                                learnerId = "learner-a",
                                lessonId = "lesson-concurrent",
                                completed = false,
                                lastSectionId = "block:$revision",
                                updatedAtEpochMillis = revision.toLong(),
                                revision = revision.toLong(),
                                progress = revision / 24f,
                            ),
                        )
                    }
                }.awaitAll()
            }
            val saved = store.getProgress("learner-a", "lesson-concurrent")!!
            assertEquals(1f, saved.progress)
            assertTrue(saved.revision >= 24L)
            assertTrue(saved.syncPending)
            assertEquals("block:24", saved.lastSectionId)
        }
    }

    @Test
    fun separateStoreInstancesShareProgressWriteCoordination() = withTempDirectory { root ->
        runBlocking {
            coroutineScope {
                (1..24).map { revision ->
                    async {
                        FileLocalLearningStore(root).saveProgress(
                            LearningProgress(
                                learnerId = "learner-a",
                                lessonId = "lesson-multi-store",
                                completed = false,
                                lastSectionId = "block:$revision",
                                updatedAtEpochMillis = revision.toLong(),
                                revision = revision.toLong(),
                                progress = revision / 24f,
                            ),
                        )
                    }
                }.awaitAll()
            }
            val saved = FileLocalLearningStore(root).getProgress("learner-a", "lesson-multi-store")!!
            assertEquals(1f, saved.progress)
            assertTrue(saved.revision >= 24L)
            assertTrue(saved.syncPending)
            assertEquals("block:24", saved.lastSectionId)
        }
    }

    @Test
    fun concurrentAcknowledgementCannotClearANewerProgressSnapshot() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        runBlocking {
            store.saveProgress(LearningProgress("learner-a", "lesson-race", false, "block:1", 100, 1, 0.25f))
            val uploaded = store.getProgress("learner-a", "lesson-race")!!
            coroutineScope {
                listOf(
                    async { store.acknowledgeProgressSync("learner-a", "lesson-race", uploaded.revision) },
                    async {
                        store.saveProgress(
                            LearningProgress("learner-a", "lesson-race", false, "block:4", 200, 2, 0.75f),
                        )
                    },
                ).awaitAll()
            }
            val latest = store.getProgress("learner-a", "lesson-race")!!
            assertEquals(0.75f, latest.progress)
            assertEquals("block:4", latest.lastSectionId)
            assertTrue(latest.syncPending)
        }
    }

    @Test
    fun acknowledgementOnlyClearsTheExactUploadedRevision() = withTempDirectory { root ->
        val store = FileLocalLearningStore(root)
        runBlocking {
            store.saveProgress(LearningProgress("learner-a", "lesson-1", false, "block:1", 100, 10, 0.25f))
            val uploaded = store.getProgress("learner-a", "lesson-1")!!
            store.saveProgress(LearningProgress("learner-a", "lesson-1", false, "block:2", 200, 11, 0.50f))

            assertTrue(!store.acknowledgeProgressSync("learner-a", "lesson-1", uploaded.revision))
            val stillPending = store.listPendingProgress("learner-a").single()
            assertEquals(0.50f, stillPending.progress)
            assertTrue(stillPending.syncPending)

            assertTrue(store.acknowledgeProgressSync("learner-a", "lesson-1", stillPending.revision))
            assertTrue(store.listPendingProgress("learner-a").isEmpty())
            assertEquals(stillPending.revision, store.getProgress("learner-a", "lesson-1")?.revision)
        }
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

    private fun writeLegacyLessonRecord(
        root: java.nio.file.Path,
        version: Int,
        learnerId: String,
        lessonId: String,
        title: String,
        content: String,
        contentVersion: String,
        cachedAtEpochMillis: Long,
    ) {
        val key = MessageDigest.getInstance("SHA-256")
            .digest("$learnerId\u0000$lessonId".toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val directory = root.resolve("lessons")
        Files.createDirectories(directory)
        DataOutputStream(BufferedOutputStream(Files.newOutputStream(directory.resolve("$key.bin")))).use { output ->
            output.write(byteArrayOf(0x53, 0x43, 0x4c, 0x53))
            output.writeInt(version)
            listOf(learnerId, lessonId, title, content, contentVersion).forEach { value ->
                val bytes = value.toByteArray(Charsets.UTF_8)
                output.writeInt(bytes.size)
                output.write(bytes)
            }
            output.writeLong(cachedAtEpochMillis)
        }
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
