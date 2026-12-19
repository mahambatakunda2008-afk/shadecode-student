package com.shadecode.student

import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class NativePracticePersistenceTest {
    @Test
    fun refreshedCredentialsOnlyReplaceTheExactSessionThatRequestedRefresh() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = NativeStore(context)
        val account = "session-refresh-" + UUID.randomUUID()
        val original = NativeSession("access-old", "refresh-old", account, "old@example.test")
        val refreshed = NativeSession("access-new", "refresh-new", account, "new@example.test")
        val replacement = NativeSession("access-other", "refresh-other", "other-" + UUID.randomUUID(), "other@example.test")
        try {
            store.saveSession(original)
            assertTrue(store.saveSessionIfUnchanged(account, "refresh-old", refreshed))
            assertEquals("access-new", store.readSession()?.accessToken)
            assertEquals(false, store.saveSessionIfUnchanged(account, "refresh-old", original))
            store.saveSession(replacement)
            assertEquals(false, store.saveSessionIfUnchanged(account, "refresh-new", original))
            assertEquals(replacement, store.readSession())
        } finally {
            store.clearSession()
        }
    }
    @Test
    fun examSimulationRestoresQuestionPositionAfterDatabaseReopen() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val accountId = "exam-position-${UUID.randomUUID()}"
        val databaseName = NativeDatabase.databaseName(accountId)
        val attempt = NativeExamAttemptEntity(
            accountId = accountId,
            attemptId = UUID.randomUUID().toString(),
            subject = "Mathematics",
            paperJson = """{"title":"Algebra paper"}""",
            questionsJson = """[{"id":"q1","question":"First"},{"id":"q2","question":"Second"},{"id":"q3","question":"Third"}]""",
            answersJson = """{"q1":"A","q2":"B"}""",
            secondsLeft = 900,
            taking = true,
            savedAt = System.currentTimeMillis(),
            deadlineMillis = System.currentTimeMillis() + 900_000,
            currentQuestionIndex = 2,
            reportJson = """{"percentage":85,"overallFeedback":"Strong work."}""",
        )
        try {
            val firstOpen = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            firstOpen.examAttempts().save(attempt)
            firstOpen.close()

            val reopened = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                val restored = reopened.examAttempts().get(accountId)
                assertNotNull(restored)
                assertEquals(attempt.attemptId, restored?.attemptId)
                assertEquals(2, restored?.currentQuestionIndex)
                assertEquals(attempt.answersJson, restored?.answersJson)
                assertEquals(attempt.reportJson, restored?.reportJson)
            } finally {
                reopened.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun examHistoryVersionNineToTenMigrationCreatesExpectedTableAndIndex() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "exam-migration-${UUID.randomUUID()}.db"
        val configuration = SupportSQLiteOpenHelper.Configuration.builder(context)
            .name(databaseName)
            .callback(object : SupportSQLiteOpenHelper.Callback(9) {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL("""
                        CREATE TABLE exam_attempts (
                            accountId TEXT NOT NULL,
                            attemptId TEXT NOT NULL,
                            subject TEXT NOT NULL,
                            paperJson TEXT NOT NULL,
                            questionsJson TEXT NOT NULL,
                            answersJson TEXT NOT NULL,
                            secondsLeft INTEGER NOT NULL,
                            taking INTEGER NOT NULL,
                            savedAt INTEGER NOT NULL,
                            deadlineMillis INTEGER NOT NULL,
                            currentQuestionIndex INTEGER NOT NULL,
                            reportJson TEXT,
                            PRIMARY KEY(accountId)
                        )
                    """.trimIndent())
                }
                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
            })
            .build()
        val helper = FrameworkSQLiteOpenHelperFactory().create(configuration)
        try {
            val db = helper.writableDatabase
            NativeDatabase.MIGRATION_9_10.migrate(db)
            db.query("PRAGMA table_info(exam_attempt_history)").use { cursor ->
                val columns = buildList {
                    val nameIndex = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) add(cursor.getString(nameIndex))
                }
                assertEquals(
                    listOf("attemptId", "subject", "paperJson", "questionsJson", "answersJson", "reportJson", "completedAt"),
                    columns,
                )
            }
            db.query("PRAGMA index_list(exam_attempt_history)").use { cursor ->
                val names = buildList {
                    val nameIndex = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) add(cursor.getString(nameIndex))
                }
                assertTrue(names.contains("index_exam_attempt_history_completedAt"))
            }
        } finally {
            helper.close()
            context.deleteDatabase(databaseName)
        }
    }


    @Test
    fun lessonPackCheckpointVersionThirteenToFourteenMigrationPreservesRowsAndAddsSafeDefaults() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "lesson-pack-v13-migration-${UUID.randomUUID()}.db"
        val configuration = SupportSQLiteOpenHelper.Configuration.builder(context)
            .name(databaseName)
            .callback(object : SupportSQLiteOpenHelper.Callback(13) {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL("""
                        CREATE TABLE lesson_pack_checkpoints (
                            packKey TEXT NOT NULL PRIMARY KEY,
                            subjectId TEXT NOT NULL,
                            topic TEXT NOT NULL,
                            revision INTEGER NOT NULL,
                            scannedRows INTEGER NOT NULL,
                            cursorUpdatedAt TEXT,
                            cursorId TEXT,
                            updatedAt INTEGER NOT NULL
                        )
                    """.trimIndent())
                    db.execSQL("""
                        INSERT INTO lesson_pack_checkpoints (
                            packKey, subjectId, topic, revision, scannedRows,
                            cursorUpdatedAt, cursorId, updatedAt
                        ) VALUES (
                            'pack-v13', 'subject-a', 'Vectors', 42, 3,
                            '2026-12-19T00:00:00Z', 'lesson-3', 1766102400000
                        )
                    """.trimIndent())
                }
                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
            })
            .build()
        val helper = FrameworkSQLiteOpenHelperFactory().create(configuration)
        try {
            val db = helper.writableDatabase
            NativeDatabase.MIGRATION_13_14.migrate(db)

            db.query("""
                SELECT packKey, subjectId, topic, revision, scannedRows,
                       stagedLessonCount, stagingDigest
                FROM lesson_pack_checkpoints
                WHERE packKey = 'pack-v13'
            """.trimIndent()).use { cursor ->
                assertTrue(cursor.moveToFirst())
                assertEquals("pack-v13", cursor.getString(0))
                assertEquals("subject-a", cursor.getString(1))
                assertEquals("Vectors", cursor.getString(2))
                assertEquals(42L, cursor.getLong(3))
                assertEquals(3, cursor.getInt(4))
                assertEquals(0, cursor.getInt(5))
                assertEquals("", cursor.getString(6))
            }
        } finally {
            helper.close()
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun lessonPackPageLedgerMigrationMarksLegacyStagingForSafeRestart() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "lesson-pack-v14-migration-${UUID.randomUUID()}.db"
        val configuration = SupportSQLiteOpenHelper.Configuration.builder(context)
            .name(databaseName)
            .callback(object : SupportSQLiteOpenHelper.Callback(14) {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL("""CREATE TABLE lesson_pack_checkpoints (
                        packKey TEXT NOT NULL PRIMARY KEY, subjectId TEXT NOT NULL, topic TEXT NOT NULL,
                        revision INTEGER NOT NULL, scannedRows INTEGER NOT NULL, cursorUpdatedAt TEXT,
                        cursorId TEXT, updatedAt INTEGER NOT NULL, stagedLessonCount INTEGER NOT NULL DEFAULT 0,
                        stagingDigest TEXT NOT NULL DEFAULT ''
                    )""")
                    db.execSQL("""CREATE TABLE lesson_pack_staging (
                        packKey TEXT NOT NULL, id TEXT NOT NULL, subjectId TEXT NOT NULL, topic TEXT NOT NULL,
                        title TEXT NOT NULL, description TEXT NOT NULL, difficulty TEXT NOT NULL,
                        blocksJson TEXT NOT NULL, progress REAL NOT NULL, updatedAt INTEGER NOT NULL,
                        teacherTutorialVersion INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(packKey, id)
                    )""")
                    db.execSQL("""INSERT INTO lesson_pack_checkpoints (
                        packKey, subjectId, topic, revision, scannedRows, cursorUpdatedAt, cursorId,
                        updatedAt, stagedLessonCount, stagingDigest
                    ) VALUES ('legacy-pack','subject-a','Vectors',7,1,'2026-12-19T00:00:00Z',
                        'lesson-1',1766102400000,1,'legacy-digest')""")
                    db.execSQL("""INSERT INTO lesson_pack_staging (
                        packKey,id,subjectId,topic,title,description,difficulty,blocksJson,progress,
                        updatedAt,teacherTutorialVersion
                    ) VALUES ('legacy-pack','lesson-1','subject-a','Vectors','Vectors','Legacy staged content',
                        'medium','[{"content":"Legacy lesson content"}]',0,1766102400000,0)""")
                }
                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
            }).build()
        val helper = FrameworkSQLiteOpenHelperFactory().create(configuration)
        try {
            val db = helper.writableDatabase
            NativeDatabase.MIGRATION_14_15.migrate(db)
            db.query("SELECT stagedPageCount FROM lesson_pack_checkpoints WHERE packKey='legacy-pack'").use { c ->
                assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0))
            }
            db.query("SELECT pageIndex FROM lesson_pack_staging WHERE packKey='legacy-pack'").use { c ->
                assertTrue(c.moveToFirst()); assertEquals(-1, c.getInt(0))
            }
            db.query("SELECT COUNT(*) FROM lesson_pack_page_digests").use { c ->
                assertTrue(c.moveToFirst()); assertEquals(0, c.getInt(0))
            }
            db.query("PRAGMA index_list('lesson_pack_staging')").use { c ->
                var found = false
                while (c.moveToNext()) if (c.getString(1) == "index_lesson_pack_staging_packKey_pageIndex") found = true
                assertTrue(found)
            }
        } finally {
            helper.close(); context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun lessonPackPagesAreVerifiedIndividuallyAndPublicationStagingIsTamperEvident() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "lesson-pack-pages-${UUID.randomUUID()}.db"
        val packKey = "page-ledger-test"
        fun lesson(id: String, title: String) = NativeLessonEntity(
            id=id, subjectId="subject-a", topic="Vectors", title=title, description="A complete lesson",
            difficulty="medium", blocksJson="""[{"type":"concept","content":"A readable explanation."}]""",
            progress=0f, updatedAt=1_766_102_400_000L,
        )
        try {
            val db = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                val initial = NativeLessonPackCheckpointEntity(
                    packKey=packKey, subjectId="subject-a", topic="Vectors", revision=9L, scannedRows=0L,
                    cursorUpdatedAt=null, cursorId=null,
                )
                db.lessons().savePackCheckpoint(initial)
                db.lessons().persistPackPage(packKey, initial.copy(
                    scannedRows=2L, cursorUpdatedAt="2026-12-19T00:00:02Z", cursorId="lesson-b",
                ), listOf(lesson("lesson-a","Vectors A"), lesson("lesson-b","Vectors B")))
                val first = db.lessons().packCheckpoint(packKey)!!
                db.lessons().persistPackPage(packKey, first.copy(
                    scannedRows=3L, cursorUpdatedAt="2026-12-19T00:00:03Z", cursorId="lesson-c",
                ), listOf(lesson("lesson-c","Vectors C")))
                val checkpoint = db.lessons().packCheckpoint(packKey)!!
                assertEquals(3L, checkpoint.stagedLessonCount)
                assertEquals(2, checkpoint.stagedPageCount)
                assertTrue(db.lessons().verifyPackStagingIntegrity(
                    packKey, checkpoint.stagedLessonCount, checkpoint.stagedPageCount, checkpoint.stagingDigest,
                ))
                val previouslyPublished = lesson("previously-published", "Saved offline copy")
                db.lessons().replaceAll(listOf(previouslyPublished))
                val tampered = db.lessons().stagedPackLessonsForPage(packKey,0).first().copy(title="Tampered lesson")
                db.lessons().stagePackLessons(listOf(tampered))
                assertFalse(db.lessons().verifyPackStagingIntegrity(
                    packKey, checkpoint.stagedLessonCount, checkpoint.stagedPageCount, checkpoint.stagingDigest,
                ))
                assertFalse(runCatching {
                    db.lessons().publishStagedPack(packKey, "subject-a", "Vectors")
                }.isSuccess)
                assertEquals(
                    listOf("previously-published"),
                    db.lessons().forTopic("subject-a", "Vectors").map { it.id },
                )
            } finally { db.close() }
        } finally { context.deleteDatabase(databaseName) }
    }

    @Test
    fun completedExamIsArchivedWhenRetakeStartsAndSurvivesRestart() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val accountId = "exam-history-${UUID.randomUUID()}"
        val databaseName = NativeDatabase.databaseName(accountId)
        val completed = NativeExamAttemptEntity(
            accountId = accountId,
            attemptId = "completed-${UUID.randomUUID()}",
            subject = "Physics",
            paperJson = """{"title":"Forces"}""",
            questionsJson = """[{"id":"q1","question":"Define force."}]""",
            answersJson = """{"q1":"A push or pull"}""",
            secondsLeft = 0,
            taking = false,
            savedAt = System.currentTimeMillis(),
            deadlineMillis = 0L,
            reportJson = """{"percentage":82,"totalScore":41,"totalMaxMarks":50}""",
        )
        val retake = completed.copy(
            attemptId = "retake-${UUID.randomUUID()}",
            answersJson = "{}",
            secondsLeft = 1200,
            taking = true,
            savedAt = System.currentTimeMillis() + 1,
            reportJson = null,
        )
        try {
            val firstOpen = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            firstOpen.examAttempts().save(completed)
            firstOpen.examAttempts().clearUnfinished(accountId)
            firstOpen.examAttempts().savePreservingCompletedHistory(retake)
            firstOpen.close()

            val reopened = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                val active = reopened.examAttempts().get(accountId)
                val history = reopened.examHistory().recent()
                assertEquals(retake.attemptId, active?.attemptId)
                assertEquals(1, history.size)
                assertEquals(completed.attemptId, history.single().attemptId)
                assertEquals(completed.reportJson, history.single().reportJson)
                assertEquals(completed.answersJson, history.single().answersJson)
            } finally {
                reopened.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun savingSameCompletedExamDoesNotDuplicateItsHistoryEntry() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val accountId = "exam-history-idempotent-${UUID.randomUUID()}"
        val databaseName = NativeDatabase.databaseName(accountId)
        val completed = NativeExamAttemptEntity(
            accountId = accountId,
            attemptId = "same-${UUID.randomUUID()}",
            subject = "Mathematics",
            paperJson = """{"title":"Algebra"}""",
            questionsJson = "[]",
            answersJson = "{}",
            secondsLeft = 0,
            taking = false,
            savedAt = System.currentTimeMillis(),
            deadlineMillis = 0L,
            reportJson = """{"percentage":90}""",
        )
        try {
            val database = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                database.examAttempts().savePreservingCompletedHistory(completed)
                database.examAttempts().savePreservingCompletedHistory(completed.copy(savedAt = completed.savedAt + 1))
                assertEquals(1, database.examHistory().recent().size)
                assertEquals(completed.attemptId, database.examHistory().recent().single().attemptId)
                assertEquals(completed.attemptId, database.examAttempts().get(accountId)?.attemptId)
            } finally {
                database.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun examHistoryRemainsIsolatedBetweenLearnerDatabases() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val accountA = "exam-history-a-${UUID.randomUUID()}"
        val accountB = "exam-history-b-${UUID.randomUUID()}"
        val nameA = NativeDatabase.databaseName(accountA)
        val nameB = NativeDatabase.databaseName(accountB)
        fun completed(accountId: String, id: String, percentage: Int) = NativeExamAttemptEntity(
            accountId = accountId,
            attemptId = id,
            subject = "Physics",
            paperJson = """{"title":"Forces"}""",
            questionsJson = "[]",
            answersJson = "{}",
            secondsLeft = 0,
            taking = false,
            savedAt = System.currentTimeMillis(),
            deadlineMillis = 0L,
            reportJson = """{"percentage":$percentage}""",
        )
        try {
            val dbA = Room.databaseBuilder(context, NativeDatabase::class.java, nameA).build()
            val dbB = Room.databaseBuilder(context, NativeDatabase::class.java, nameB).build()
            try {
                dbA.examAttempts().savePreservingCompletedHistory(completed(accountA, "result-a", 91))
                dbB.examAttempts().savePreservingCompletedHistory(completed(accountB, "result-b", 64))
                assertEquals(listOf("result-a"), dbA.examHistory().recent().map { it.attemptId })
                assertEquals(listOf("result-b"), dbB.examHistory().recent().map { it.attemptId })
            } finally {
                dbA.close()
                dbB.close()
            }
        } finally {
            context.deleteDatabase(nameA)
            context.deleteDatabase(nameB)
        }
    }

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

    @Test
    fun remoteLessonRefreshReplacesCloudRowsButPreservesLocalLessons() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "lesson-refresh-" + UUID.randomUUID() + ".db"
        val subjectId = "subject-offline-refresh"
        fun lesson(id: String, title: String) = NativeLessonEntity(
            id = id,
            subjectId = subjectId,
            topic = title,
            title = title,
            description = "Saved lesson content",
            difficulty = "medium",
            blocksJson = """[{"type":"concept","content":"Saved explanation."}]""",
            progress = 0f,
        )

        try {
            val database = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                val local = lesson("local:generated:1", "Locally generated")
                val staleRemote = lesson("remote:old", "Old cloud lesson")
                val refreshedRemote = lesson("remote:new", "Refreshed cloud lesson")
                database.lessons().replaceAll(listOf(local, staleRemote))

                database.lessons().replaceRemoteSubject(subjectId, listOf(refreshedRemote))

                val rows = database.lessons().forSubject(subjectId)
                assertEquals(setOf(local.id, refreshedRemote.id), rows.map { it.id }.toSet())
                assertTrue(rows.none { it.id == staleRemote.id })
                assertTrue(rows.first { it.id == local.id }.blocksJson.contains("Saved explanation."))

                // A successful empty server snapshot removes old cloud lessons,
                // but locally generated lessons remain available offline.
                database.lessons().replaceRemoteSubject(subjectId, emptyList())
                val afterEmptyRefresh = database.lessons().forSubject(subjectId)
                assertEquals(listOf(local.id), afterEmptyRefresh.map { it.id })
                assertTrue(afterEmptyRefresh.single().blocksJson.contains("Saved explanation."))
            } finally {
                database.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun subjectSnapshotReplacementIsAtomicAndAcceptsEmptySnapshots() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "subject-snapshot-" + UUID.randomUUID() + ".db"
        val first = NativeSubjectEntity("subject-first", "Mathematics", "mathematics")
        val second = NativeSubjectEntity("subject-second", "Physics", "physics")
        try {
            val database = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                database.subjects().replaceSnapshot(listOf(first, second))
                assertEquals(setOf(first.id, second.id), database.subjects().all().map { it.id }.toSet())
                database.subjects().replaceSnapshot(listOf(second))
                assertEquals(listOf(second), database.subjects().all())
                // An empty successful snapshot is authoritative and clears stale subjects.
                database.subjects().replaceSnapshot(emptyList())
                assertTrue(database.subjects().all().isEmpty())
            } finally {
                database.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun cachedLessonAndAccountScopedProgressRemainAvailableAfterOfflineRestart() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "offline-lesson-restart-${UUID.randomUUID()}.db"
        val accountA = "offline-account-a-${UUID.randomUUID()}"
        val accountB = "offline-account-b-${UUID.randomUUID()}"
        val lesson = NativeLessonEntity(
            id = "local:offline:algebra-1",
            subjectId = "subject-algebra",
            topic = "Algebra",
            title = "Linear equations",
            description = "Solve one-step and two-step equations.",
            difficulty = "easy",
            blocksJson = """[{"type":"concept","content":"Keep both sides balanced."}]""",
            progress = 0f,
        )
        val progress = NativeLessonProgressEntity(
            accountId = accountA,
            lessonId = lesson.id,
            subjectId = lesson.subjectId,
            progress = 0.75f,
            completed = false,
        )

        try {
            val firstOpen = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            firstOpen.lessons().replaceAll(listOf(lesson))
            firstOpen.progress().save(progress)
            firstOpen.close()

            // Reopening this local database does not require a network connection.
            val offlineRestart = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                val cached = offlineRestart.lessons().forSubject("subject-algebra")
                assertEquals(1, cached.size)
                assertEquals(lesson.id, cached.single().id)
                assertTrue(cached.single().blocksJson.contains("Keep both sides balanced."))

                assertEquals(progress, offlineRestart.progress().get(accountA, lesson.id))
                assertEquals(null, offlineRestart.progress().get(accountB, lesson.id))
            } finally {
                offlineRestart.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }


    @Test
    fun practiceAttemptsRemainIsolatedBetweenLearnerDatabasesAfterRestart() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val accountA = "practice-account-a-${UUID.randomUUID()}"
        val accountB = "practice-account-b-${UUID.randomUUID()}"
        val databaseAName = NativeDatabase.databaseName(accountA)
        val databaseBName = NativeDatabase.databaseName(accountB)
        val subjectId = "shared-subject-id"
        val now = System.currentTimeMillis()

        fun attempt(answer: Int, startedAt: Long) = NativePracticeAttemptEntity(
            attemptId = UUID.randomUUID().toString(),
            subjectId = subjectId,
            questionsJson = """[{"id":"lesson:1","lessonTitle":"Algebra","prompt":"Solve x + 2 = 5","options":["2","3"],"answer":"3","explanation":"Subtract two."}]""",
            answersJson = "[$answer]",
            confirmedJson = "[false]",
            currentIndex = 0,
            status = "in_progress",
            startedAt = startedAt,
            updatedAt = startedAt,
        )

        val attemptA = attempt(1, now)
        val attemptB = attempt(0, now + 1)

        try {
            val firstA = Room.databaseBuilder(context, NativeDatabase::class.java, databaseAName).build()
            val firstB = Room.databaseBuilder(context, NativeDatabase::class.java, databaseBName).build()
            firstA.practiceAttempts().save(attemptA)
            firstB.practiceAttempts().save(attemptB)
            firstA.close()
            firstB.close()

            val reopenedA = Room.databaseBuilder(context, NativeDatabase::class.java, databaseAName).build()
            val reopenedB = Room.databaseBuilder(context, NativeDatabase::class.java, databaseBName).build()
            try {
                assertEquals(attemptA, reopenedA.practiceAttempts().latest(subjectId))
                assertEquals(attemptB, reopenedB.practiceAttempts().latest(subjectId))
                assertEquals(listOf(attemptA), reopenedA.practiceAttempts().history(subjectId))
                assertEquals(listOf(attemptB), reopenedB.practiceAttempts().history(subjectId))
            } finally {
                reopenedA.close()
                reopenedB.close()
            }
        } finally {
            context.deleteDatabase(databaseAName)
            context.deleteDatabase(databaseBName)
        }
    }


    @Test
    fun latestAttemptUsesMostRecentlyUpdatedWhenStartTimesMatch() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "practice-tied-start-test.db"
        val subjectId = "subject-tied-start"
        val startedAt = System.currentTimeMillis()
        fun attempt(id: String, updatedAt: Long) = NativePracticeAttemptEntity(
            attemptId = id,
            subjectId = subjectId,
            questionsJson = "[]",
            answersJson = "[]",
            confirmedJson = "[]",
            currentIndex = 0,
            status = "in_progress",
            startedAt = startedAt,
            updatedAt = updatedAt,
        )

        try {
            val database = Room.databaseBuilder(context, NativeDatabase::class.java, databaseName).build()
            try {
                val older = attempt("attempt-older", startedAt + 1)
                val newer = attempt("attempt-newer", startedAt + 2)
                database.practiceAttempts().save(newer)
                database.practiceAttempts().save(older)

                assertEquals(newer, database.practiceAttempts().latest(subjectId))
                assertEquals(listOf(newer, older), database.practiceAttempts().history(subjectId))
            } finally {
                database.close()
            }
        } finally {
            context.deleteDatabase(databaseName)
        }
    }

}
