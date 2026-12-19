package com.shadecode.student

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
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
                checkpoint = checkpoint(packKey, "Vectors", scannedRows = 1),
                lessons = listOf(firstPageLesson),
            )

            val committedCheckpoint = requireNotNull(dao.packCheckpoint(packKey))
            val committedStaging = dao.stagedPackLessons(packKey)

            val rejected = runCatching {
                dao.persistPackPage(
                    packKey = packKey,
                    checkpoint = checkpoint(packKey, "Vectors", scannedRows = 0),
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

    @Test
    fun stagedPackCheckpointAndPagesSurviveDatabaseCloseAndReopen() = runBlocking {
        val accountId = "lesson-pack-restart-${UUID.randomUUID()}"
        val databaseName = NativeDatabase.databaseName(accountId)
        context.deleteDatabase(databaseName)
        var database = NativeDatabase.get(context, accountId)
        val packKey = NativeLessonPackWorker.packStorageKey("subject-a", "Vectors")

        try {
            val dao = database.lessons()
            dao.replaceAll(listOf(lesson("previously-published", "Vectors", "Known-good offline copy.")))
            val firstPage = lesson("restart-first-page", "Vectors", "First page committed before process death.")
            dao.persistPackPage(
                packKey,
                checkpoint(packKey, "Vectors", scannedRows = 1).copy(
                    cursorUpdatedAt = "2026-12-19T00:00:00Z",
                    cursorId = "restart-first-page",
                    responseBodyBytes = 1_234L,
                ),
                listOf(firstPage),
            )
            val beforeRestart = requireNotNull(dao.packCheckpoint(packKey))
            assertEquals(1_234L, beforeRestart.responseBodyBytes)
            assertTrue(
                dao.verifyPackStagingIntegrity(
                    packKey,
                    beforeRestart.stagedLessonCount,
                    beforeRestart.stagedPageCount,
                    beforeRestart.stagingDigest,
                ),
            )

            // Evict and close the actual Room instance. Reopening uses only the
            // durable SQLite checkpoint, staged rows and page digest ledger.
            NativeDatabase.closeAccount(accountId)
            database = NativeDatabase.get(context, accountId)
            val resumedDao = database.lessons()
            val resumed = requireNotNull(resumedDao.packCheckpoint(packKey))
            assertEquals(beforeRestart.packKey, resumed.packKey)
            assertEquals(beforeRestart.scannedRows, resumed.scannedRows)
            assertEquals(beforeRestart.cursorUpdatedAt, resumed.cursorUpdatedAt)
            assertEquals(beforeRestart.cursorId, resumed.cursorId)
            assertEquals(1_234L, resumed.responseBodyBytes)
            assertEquals(beforeRestart.responseBodyBytes, resumed.responseBodyBytes)
            assertEquals(beforeRestart.stagedLessonCount, resumed.stagedLessonCount)
            assertEquals(beforeRestart.stagedPageCount, resumed.stagedPageCount)
            assertEquals(beforeRestart.stagingDigest, resumed.stagingDigest)
            assertTrue(
                resumedDao.verifyPackStagingIntegrity(
                    packKey,
                    resumed.stagedLessonCount,
                    resumed.stagedPageCount,
                    resumed.stagingDigest,
                ),
            )

            val secondPage = lesson("restart-second-page", "Vectors", "Second page fetched after restart.")
            resumedDao.persistPackPage(
                packKey,
                resumed.copy(
                    scannedRows = 2,
                    cursorUpdatedAt = "2026-12-18T23:00:00Z",
                    cursorId = "restart-second-page",
                    responseBodyBytes = 2_468L,
                ),
                listOf(secondPage),
            )
            val completed = requireNotNull(resumedDao.packCheckpoint(packKey))
            assertEquals(2_468L, completed.responseBodyBytes)
            assertEquals(2L, completed.stagedLessonCount)
            assertEquals(2, completed.stagedPageCount)
            assertTrue(
                resumedDao.verifyPackStagingIntegrity(
                    packKey,
                    completed.stagedLessonCount,
                    completed.stagedPageCount,
                    completed.stagingDigest,
                ),
            )

            resumedDao.publishStagedPack(packKey, "subject-a", "Vectors")
            assertEquals(
                listOf("restart-first-page", "restart-second-page"),
                resumedDao.forTopic("subject-a", "Vectors").map { it.id }.sorted(),
            )
            assertEquals(null, resumedDao.packCheckpoint(packKey))
            val metric = resumedDao.recentTransferMetrics().single()
            assertEquals("topic_pack", metric.transferKind)
            assertEquals("Vectors", metric.topic)
            assertEquals(2_468L, metric.responseBodyBytes)
            assertEquals(2L, metric.lessonCount)
        } finally {
            NativeDatabase.closeAccount(accountId)
            context.deleteDatabase(databaseName)
        }
    }


    @Test
    fun fullSubjectSnapshotPublishesAndRecordsItsOwnTransferMetric() = runBlocking {
        val accountId = "subject-snapshot-metric-${UUID.randomUUID()}"
        val databaseName = NativeDatabase.databaseName(accountId)
        context.deleteDatabase(databaseName)
        val database = NativeDatabase.get(context, accountId)
        val packKey = NativeLessonPackWorker.packStorageKey("subject-a", NATIVE_FULL_SUBJECT_SNAPSHOT_TOPIC)

        try {
            val dao = database.lessons()
            dao.replaceAll(listOf(lesson("old-subject-copy", "Old topic", "Keep until the replacement is ready.")))
            dao.persistPackPage(
                packKey = packKey,
                checkpoint = checkpoint(packKey, NATIVE_FULL_SUBJECT_SNAPSHOT_TOPIC, scannedRows = 2).copy(
                    revision = 77L,
                    responseBodyBytes = 8_192L,
                ),
                lessons = listOf(
                    lesson("snapshot-vector", "Vectors", "First full-subject lesson."),
                    lesson("snapshot-matrix", "Matrices", "Second full-subject lesson."),
                ),
            )

            assertEquals(listOf("old-subject-copy"), dao.forSubject("subject-a").map { it.id })
            dao.publishStagedSubject(packKey, "subject-a", 77L)

            assertEquals(
                listOf("snapshot-matrix", "snapshot-vector"),
                dao.forSubject("subject-a").map { it.id }.sorted(),
            )
            assertEquals(null, dao.packCheckpoint(packKey))
            assertEquals(77L, dao.lessonSync().state("subject-a")?.revision)
            val metric = dao.recentTransferMetrics().single()
            assertEquals("subject_snapshot", metric.transferKind)
            assertEquals("", metric.topic)
            assertEquals(8_192L, metric.responseBodyBytes)
            assertEquals(2L, metric.lessonCount)
        } finally {
            NativeDatabase.closeAccount(accountId)
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun migration17To18PreservesLegacyMetricsAndDefaultsRevisionToZero() {
        val databaseName = "lesson-transfer-migration-${UUID.randomUUID()}"
        context.deleteDatabase(databaseName)
        val helper = FrameworkSQLiteOpenHelperFactory().create(
            SupportSQLiteOpenHelper.Configuration.builder(context)
                .name(databaseName)
                .callback(object : SupportSQLiteOpenHelper.Callback(17) {
                    override fun onCreate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                        db.execSQL(
                            """
                            CREATE TABLE lesson_transfer_metrics (
                                transferId TEXT NOT NULL PRIMARY KEY,
                                subjectId TEXT NOT NULL,
                                topic TEXT NOT NULL,
                                transferKind TEXT NOT NULL,
                                responseBodyBytes INTEGER NOT NULL,
                                lessonCount INTEGER NOT NULL,
                                completedAt INTEGER NOT NULL
                            )
                            """.trimIndent(),
                        )
                        db.execSQL(
                            "CREATE INDEX index_lesson_transfer_metrics_subjectId_completedAt ON lesson_transfer_metrics(subjectId, completedAt)",
                        )
                        db.execSQL(
                            """
                            INSERT INTO lesson_transfer_metrics
                            (transferId, subjectId, topic, transferKind, responseBodyBytes, lessonCount, completedAt)
                            VALUES ('legacy-transfer', 'subject-a', 'Vectors', 'topic_pack', 4096, 12, 1766100000000)
                            """.trimIndent(),
                        )
                    }

                    override fun onUpgrade(
                        db: androidx.sqlite.db.SupportSQLiteDatabase,
                        oldVersion: Int,
                        newVersion: Int,
                    ) = Unit
                })
                .build(),
        )

        try {
            val db = helper.writableDatabase
            NativeDatabase.MIGRATION_17_18.migrate(db)

            db.query("PRAGMA table_info(lesson_transfer_metrics)").use { cursor ->
                var revisionColumnFound = false
                while (cursor.moveToNext()) {
                    if (cursor.getString(cursor.getColumnIndexOrThrow("name")) == "revision") {
                        revisionColumnFound = true
                        assertEquals("0", cursor.getString(cursor.getColumnIndexOrThrow("dflt_value")))
                    }
                }
                assertTrue(revisionColumnFound)
            }
            db.query("SELECT transferId, responseBodyBytes, lessonCount, revision FROM lesson_transfer_metrics").use { cursor ->
                assertTrue(cursor.moveToFirst())
                assertEquals("legacy-transfer", cursor.getString(0))
                assertEquals(4096L, cursor.getLong(1))
                assertEquals(12L, cursor.getLong(2))
                assertEquals(0L, cursor.getLong(3))
                assertFalse(cursor.moveToNext())
            }
        } finally {
            helper.close()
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
