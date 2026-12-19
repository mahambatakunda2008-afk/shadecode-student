package com.shadecode.student

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class NativeLessonPackRoomTest {
    private val context: Context
        get() = ApplicationProvider.getApplicationContext()

    @Test
    fun stagedPackPublishesAtomicallyAndRejectedPackKeepsKnownGoodCopy() = runBlocking {
        val accountId = "lesson-pack-test-${UUID.randomUUID()}"
        val databaseName = NativeDatabase.databaseName(accountId)
        context.deleteDatabase(databaseName)
        val database = NativeDatabase.get(context, accountId)

        try {
            val dao = database.lessons()
            val existing = lesson(
                id = "existing-vector-lesson",
                topic = "Vectors",
                content = "Previously published offline lesson.",
            )
            dao.replaceAll(listOf(existing))

            val packKey = NativeLessonPackWorker.packStorageKey("subject-a", "Vectors")
            dao.persistPackPage(
                packKey = packKey,
                checkpoint = checkpoint(packKey, "Vectors", scannedRows = 1),
                lessons = listOf(
                    lesson(
                        id = "replacement-vector-lesson",
                        topic = "Vectors",
                        content = "New complete offline lesson.",
                    ),
                ),
            )

            val savedCheckpoint = requireNotNull(dao.packCheckpoint(packKey))
            assertEquals(1, savedCheckpoint.stagedLessonCount)
            assertTrue(
                dao.verifyPackStagingIntegrity(
                    packKey,
                    savedCheckpoint.stagedLessonCount,
                    savedCheckpoint.stagedPageCount,
                    savedCheckpoint.stagingDigest,
                ),
            )

            dao.publishStagedPack(packKey, "subject-a", "Vectors")
            val published = dao.forTopic("subject-a", "Vectors")
            assertEquals(listOf("replacement-vector-lesson"), published.map { it.id })
            assertEquals(null, dao.packCheckpoint(packKey))
            assertTrue(dao.stagedPackLessons(packKey).isEmpty())

            // A corrupt/unreadable staged payload must fail before the old
            // published topic is deleted.
            val invalidPackKey = NativeLessonPackWorker.packStorageKey("subject-a", "Matrices")
            val knownGoodMatrix = lesson(
                id = "known-good-matrix",
                topic = "Matrices",
                content = "Existing matrix lesson remains available.",
            )
            dao.replaceAll(listOf(knownGoodMatrix))
            dao.persistPackPage(
                packKey = invalidPackKey,
                checkpoint = checkpoint(invalidPackKey, "Matrices", scannedRows = 1),
                lessons = listOf(
                    lesson(
                        id = "invalid-matrix",
                        topic = "Matrices",
                        content = "",
                    ),
                ),
            )

            val rejected = runCatching {
                dao.publishStagedPack(invalidPackKey, "subject-a", "Matrices")
            }
            assertFalse(rejected.isSuccess)
            assertEquals(
                listOf("known-good-matrix"),
                dao.forTopic("subject-a", "Matrices").map { it.id },
            )
        } finally {
            database.close()
            context.deleteDatabase(databaseName)
        }
    }


    @Test
    fun rejectedCheckpointAdvancePreservesCommittedPageAndCursor() = runBlocking {
        val accountId = "lesson-pack-checkpoint-${UUID.randomUUID()}"
        val databaseName = NativeDatabase.databaseName(accountId)
        context.deleteDatabase(databaseName)
        val database = NativeDatabase.get(context, accountId)

        try {
            val dao = database.lessons()
            val packKey = NativeLessonPackWorker.packStorageKey("subject-a", "Vectors")
            val firstPageLesson = lesson(
                id = "first-page-vector",
                topic = "Vectors",
                content = "First committed page remains recoverable.",
            )
            dao.persistPackPage(
                packKey = packKey,
                checkpoint = checkpoint(packKey, "Vectors", scannedRows = 10),
                lessons = listOf(firstPageLesson),
            )

            val committedCheckpoint = requireNotNull(dao.packCheckpoint(packKey))
            val committedStaging = dao.stagedPackLessons(packKey)

            val rejected = runCatching {
                dao.persistPackPage(
                    packKey = packKey,
                    checkpoint = checkpoint(packKey, "Vectors", scannedRows = 9),
                    lessons = listOf(
                        lesson(
                            id = "must-not-be-staged",
                            topic = "Vectors",
                            content = "This page must roll back with its invalid cursor.",
                        ),
                    ),
                )
            }
            assertFalse(rejected.isSuccess)
            assertEquals(committedCheckpoint, dao.packCheckpoint(packKey))
            assertEquals(committedStaging, dao.stagedPackLessons(packKey))
            assertTrue(
                dao.verifyPackStagingIntegrity(
                    packKey,
                    committedCheckpoint.stagedLessonCount,
                    committedCheckpoint.stagedPageCount,
                    committedCheckpoint.stagingDigest,
                ),
            )
        } finally {
            database.close()
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun rejectedKeysetCursorRegressionPreservesCommittedPageAndCursor() = runBlocking {
        val accountId = "lesson-pack-cursor-${UUID.randomUUID()}"
        val databaseName = NativeDatabase.databaseName(accountId)
        context.deleteDatabase(databaseName)
        val database = NativeDatabase.get(context, accountId)
        try {
            val dao = database.lessons()
            val packKey = NativeLessonPackWorker.packStorageKey("subject-a", "Vectors")
            dao.persistPackPage(packKey, checkpoint(packKey, "Vectors", scannedRows = 1), listOf(lesson("cursor-first", "Vectors", "First valid lesson.")))
            val committed = requireNotNull(dao.packCheckpoint(packKey))
            val staged = dao.stagedPackLessons(packKey)
            val regression = committed.copy(scannedRows = 2, cursorUpdatedAt = "2026-12-20T00:00:00Z", cursorId = "cursor-later")
            val rejected = runCatching { dao.persistPackPage(packKey, regression, listOf(lesson("cursor-regression", "Vectors", "Must not be staged."))) }
            assertFalse(rejected.isSuccess)
            assertEquals(committed, dao.packCheckpoint(packKey))
            assertEquals(staged, dao.stagedPackLessons(packKey))
        } finally {
            database.close()
            context.deleteDatabase(databaseName)
        }
    }

    private fun checkpoint(
        packKey: String,
        topic: String,
        scannedRows: Long,
    ) = NativeLessonPackCheckpointEntity(
        packKey = packKey,
        subjectId = "subject-a",
        topic = topic,
        revision = 42L,
        scannedRows = scannedRows,
        cursorUpdatedAt = "2026-12-19T00:00:00Z",
        cursorId = "lesson-cursor",
    )

    private fun lesson(id: String, topic: String, content: String) = NativeLessonEntity(
        id = id,
        subjectId = "subject-a",
        topic = topic,
        title = topic,
        description = "Room publication test",
        difficulty = "medium",
        blocksJson = org.json.JSONArray()
            .put(org.json.JSONObject().put("type", "concept").put("content", content))
            .toString(),
        progress = 0f,
        updatedAt = 1_766_112_000_000L,
    )
}
