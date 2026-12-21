package com.shadecode.student

import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.shadecode.student.core.CachedLesson
import com.shadecode.student.core.LearningProgress
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AndroidLocalLearningStoreTest {
    private val context: Context
        get() = ApplicationProvider.getApplicationContext()

    private fun database() = Room.inMemoryDatabaseBuilder(context, NativeDatabase::class.java)
        .allowMainThreadQueries()
        .build()

    @Test
    fun roomVersionTenMigrationPreservesLessonAndProgressRows() {
        val databaseName = "shared-learning-migration-${java.util.UUID.randomUUID()}.db"
        val configuration = SupportSQLiteOpenHelper.Configuration.builder(context)
            .name(databaseName)
            .callback(object : SupportSQLiteOpenHelper.Callback(10) {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL("""
                        CREATE TABLE lessons (
                            id TEXT NOT NULL,
                            subjectId TEXT NOT NULL,
                            topic TEXT NOT NULL,
                            title TEXT NOT NULL,
                            description TEXT NOT NULL,
                            difficulty TEXT NOT NULL,
                            blocksJson TEXT NOT NULL,
                            progress REAL NOT NULL,
                            updatedAt INTEGER NOT NULL,
                            PRIMARY KEY(id)
                        )
                    """.trimIndent())
                    db.execSQL("""
                        CREATE TABLE lesson_progress (
                            accountId TEXT NOT NULL,
                            lessonId TEXT NOT NULL,
                            subjectId TEXT NOT NULL,
                            progress REAL NOT NULL,
                            completed INTEGER NOT NULL,
                            updatedAt INTEGER NOT NULL,
                            PRIMARY KEY(accountId, lessonId)
                        )
                    """.trimIndent())
                }

                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
            })
            .build()
        val helper = FrameworkSQLiteOpenHelperFactory().create(configuration)
        try {
            val db = helper.writableDatabase
            db.execSQL("""
                INSERT INTO lessons
                (id, subjectId, topic, title, description, difficulty, blocksJson, progress, updatedAt)
                VALUES ('lesson-1', 'maths', 'Algebra', 'Algebra', '', 'medium', '[]', 0.5, 1234)
            """.trimIndent())
            db.execSQL("""
                INSERT INTO lesson_progress
                (accountId, lessonId, subjectId, progress, completed, updatedAt)
                VALUES ('learner-a', 'lesson-1', 'maths', 0.5, 0, 2345)
            """.trimIndent())

            NativeDatabase.MIGRATION_10_11.migrate(db)

            db.query("SELECT contentVersion, cachedAtEpochMillis FROM lessons WHERE id = 'lesson-1'").use { cursor ->
                assertTrue(cursor.moveToFirst())
                assertEquals("", cursor.getString(0))
                assertEquals(1234L, cursor.getLong(1))
            }
            db.query("""
                SELECT accountId, progress, lastSectionId, revision, syncPending
                FROM lesson_progress WHERE accountId = 'learner-a' AND lessonId = 'lesson-1'
            """.trimIndent()).use { cursor ->
                assertTrue(cursor.moveToFirst())
                assertEquals("learner-a", cursor.getString(0))
                assertEquals(0.5f, cursor.getFloat(1), 0.0001f)
                assertTrue(cursor.isNull(2))
                assertEquals(0L, cursor.getLong(3))
                assertEquals(0, cursor.getInt(4))
            }
        } finally {
            helper.close()
            context.deleteDatabase(databaseName)
        }
    }

    @Test
    fun learnerCannotReadOrWriteAnotherLearnersProgress() = runBlocking {
        val dbA = database()
        val dbB = database()
        try {
            val learnerA = AndroidLocalLearningStore(dbA, "learner-a", inMemoryTestDatabase = true)
            val learnerB = AndroidLocalLearningStore(dbB, "learner-b", inMemoryTestDatabase = true)
            learnerA.saveProgress(
                LearningProgress(
                    learnerId = "learner-a",
                    lessonId = "lesson-1",
                    completed = false,
                    lastSectionId = "section-2",
                    updatedAtEpochMillis = 1L,
                    revision = 0L,
                    progress = 0.5f,
                ),
            )

            assertNotNull(learnerA.getProgress("learner-a", "lesson-1"))
            assertNull(learnerB.getProgress("learner-b", "lesson-1"))
            assertThrows(IllegalArgumentException::class.java) {
                runBlocking { learnerA.getProgress("learner-b", "lesson-1") }
            }
            assertThrows(IllegalArgumentException::class.java) {
                runBlocking {
                    learnerA.saveProgress(
                        LearningProgress(
                            learnerId = "learner-b",
                            lessonId = "lesson-1",
                            completed = true,
                            lastSectionId = null,
                            updatedAtEpochMillis = 2L,
                            revision = 1L,
                        ),
                    )
                }
            }
            Unit // JUnit 4 test methods must return void, not the exception from assertThrows.
        } finally {
            dbA.close()
            dbB.close()
        }
    }

    @Test
    fun progressIsMonotonicAndAcknowledgementRequiresExactRevision() = runBlocking {
        val db = database()
        try {
            val store = AndroidLocalLearningStore(db, "learner-a", inMemoryTestDatabase = true)
            store.saveProgress(
                LearningProgress(
                    learnerId = "learner-a",
                    lessonId = "lesson-1",
                    completed = false,
                    lastSectionId = "section-4",
                    updatedAtEpochMillis = 10L,
                    revision = 1L,
                    progress = 0.8f,
                ),
            )
            val first = requireNotNull(store.getProgress("learner-a", "lesson-1"))
            assertEquals(0.8f, first.progress, 0.0001f)
            assertEquals("section-4", first.lastSectionId)
            assertTrue(first.syncPending)
            assertEquals(2L, first.revision)

            store.saveProgress(
                LearningProgress(
                    learnerId = "learner-a",
                    lessonId = "lesson-1",
                    completed = false,
                    lastSectionId = "section-1",
                    updatedAtEpochMillis = 11L,
                    revision = 0L,
                    progress = 0.2f,
                ),
            )
            val latest = requireNotNull(store.getProgress("learner-a", "lesson-1"))
            assertEquals(0.8f, latest.progress, 0.0001f)
            assertEquals("section-1", latest.lastSectionId)
            assertEquals(3L, latest.revision)
            assertFalse(store.acknowledgeProgressSync("learner-a", "lesson-1", 2L))
            assertTrue(requireNotNull(store.getProgress("learner-a", "lesson-1")).syncPending)
            assertEquals(1, db.sync().pendingForAccount("learner-a").size)
            assertTrue(store.acknowledgeProgressSync("learner-a", "lesson-1", 3L))
            assertFalse(requireNotNull(store.getProgress("learner-a", "lesson-1")).syncPending)
            assertTrue(db.sync().pendingForAccount("learner-a").isEmpty())
            assertFalse(store.acknowledgeProgressSync("learner-a", "lesson-1", 3L))
        } finally {
            db.close()
        }
    }

    @Test
    fun progressListingIncludesAcknowledgedRecordsAndEnforcesLearnerScope() = runBlocking {
        val db = database()
        try {
            val store = AndroidLocalLearningStore(db, "learner-a", inMemoryTestDatabase = true)
            store.saveProgress(LearningProgress("learner-a", "lesson-a", false, "block:1", 10, 0, 0.25f))
            val saved = store.listProgress("learner-a").single()
            assertTrue(saved.syncPending)
            assertTrue(store.acknowledgeProgressSync("learner-a", "lesson-a", saved.revision))
            val acknowledged = store.listProgress("learner-a").single()
            assertFalse(acknowledged.syncPending)
            assertEquals("lesson-a", acknowledged.lessonId)
            assertThrows(IllegalArgumentException::class.java) {
                runBlocking { store.listProgress("learner-b") }
            }
            Unit // JUnit 4 test methods must return void, not the exception from assertThrows.
        } finally {
            db.close()
        }
    }

    @Test
    fun pendingProgressListsOnlyTheLatestUnacknowledgedSnapshot() = runBlocking {
        val db = database()
        try {
            val store = AndroidLocalLearningStore(db, "learner-a", inMemoryTestDatabase = true)
            for (value in listOf(0.2f, 0.4f, 0.6f)) {
                store.saveProgress(
                    LearningProgress(
                        learnerId = "learner-a",
                        lessonId = "lesson-1",
                        completed = false,
                        lastSectionId = null,
                        updatedAtEpochMillis = 10L,
                        revision = 0L,
                        progress = value,
                    ),
                )
            }
            val pending = store.listPendingProgress("learner-a")
            assertEquals(1, pending.size)
            assertEquals(0.6f, pending.single().progress, 0.0001f)
            assertEquals(3L, pending.single().revision)

            // The upload queue is coalesced to the same latest revision.
            val queued = db.sync().pendingForAccount("learner-a")
            assertEquals(1, queued.size)
            val queuedPayload = org.json.JSONObject(queued.single().payload)
            assertEquals("lesson-1", queuedPayload.getString("lessonId"))
            assertEquals(3L, queuedPayload.getLong("revision"))
            assertEquals(0, db.progress().acknowledgeSync("learner-a", "lesson-1", 2L))
            assertTrue(requireNotNull(store.getProgress("learner-a", "lesson-1")).syncPending)
            assertEquals(1, db.progress().acknowledgeSync("learner-a", "lesson-1", 3L))
            assertFalse(requireNotNull(store.getProgress("learner-a", "lesson-1")).syncPending)
        } finally {
            db.close()
        }
    }

    @Test
    fun cachedLessonRoundTripsContentVersionAndSubject() = runBlocking {
        val db = database()
        try {
            val store = AndroidLocalLearningStore(db, "learner-a", inMemoryTestDatabase = true)
            val lesson = CachedLesson(
                learnerId = "learner-a",
                lessonId = "lesson-1",
                title = "Quadratic equations",
                content = """[{"type":"concept","content":"A quadratic has degree two."}]""",
                contentVersion = "content-v7",
                cachedAtEpochMillis = 1234L,
                subjectId = "mathematics",
            )
            store.saveLesson(lesson)
            assertEquals(lesson, store.getLesson("learner-a", "lesson-1"))
            assertEquals(listOf(lesson), store.listCachedLessons("learner-a"))

            val plainTextLesson = lesson.copy(
                lessonId = "lesson-2",
                title = "Plain-text lesson",
                content = "A plain-text explanation that must remain readable offline.",
                contentVersion = "content-v1",
            )
            store.saveLesson(plainTextLesson)
            assertEquals(plainTextLesson, store.getLesson("learner-a", "lesson-2"))
            val nativeBlocks = parseNativeLessonBlocks(
                requireNotNull(db.lessons().all().first { it.id == "lesson-2" }.blocksJson),
            )
            assertEquals("A plain-text explanation that must remain readable offline.", nativeBlocks.single().content)
            assertThrows(IllegalArgumentException::class.java) {
                runBlocking { store.listCachedLessons("learner-b") }
            }
            Unit // Keep the @Test method's JVM return type void.
        } finally {
            db.close()
        }
    }

    @Test
    fun cachedLessonRefreshPreservesNativeMetadataProgressAndOtherLessons() = runBlocking {
        val db = database()
        try {
            db.lessons().replaceAll(
                listOf(
                    NativeLessonEntity(
                        id = "lesson-1",
                        subjectId = "mathematics",
                        topic = "Algebra",
                        title = "Algebra",
                        description = "Existing lesson description",
                        difficulty = "hard",
                        blocksJson = """[{"type":"concept","content":"Old content"}]""",
                        progress = 0.7f,
                        updatedAt = 100L,
                    ),
                    NativeLessonEntity(
                        id = "lesson-2",
                        subjectId = "mathematics",
                        topic = "Geometry",
                        title = "Geometry",
                        description = "Keep this lesson",
                        difficulty = "easy",
                        blocksJson = """[{"type":"concept","content":"Keep me"}]""",
                        progress = 0.3f,
                        updatedAt = 90L,
                    ),
                ),
            )
            val store = AndroidLocalLearningStore(db, "learner-a", inMemoryTestDatabase = true)
            store.saveLesson(
                CachedLesson(
                    learnerId = "learner-a",
                    lessonId = "lesson-1",
                    title = "Algebra refreshed",
                    content = """[{"type":"concept","content":"New content"}]""",
                    contentVersion = "v2",
                    cachedAtEpochMillis = 200L,
                    subjectId = "mathematics",
                ),
            )

            val refreshed = requireNotNull(db.lessons().all().firstOrNull { it.id == "lesson-1" })
            assertEquals("Existing lesson description", refreshed.description)
            assertEquals("hard", refreshed.difficulty)
            assertEquals(0.7f, refreshed.progress, 0.0001f)
            assertEquals("v2", refreshed.contentVersion)
            assertEquals(200L, refreshed.cachedAtEpochMillis)
            assertNotNull(db.lessons().all().firstOrNull { it.id == "lesson-2" })
        } finally {
            db.close()
        }
    }

    @Test
    fun missingLearnerFailsClosedAndRecreatedAdapterKeepsLocalProgress() = runBlocking {
        val unusedDb = database()
        try {
            assertThrows(IllegalArgumentException::class.java) {
                AndroidLocalLearningStore(unusedDb, " ", inMemoryTestDatabase = true)
            }
        } finally {
            unusedDb.close()
        }
        val db = database()
        try {
            val firstAdapter = AndroidLocalLearningStore(db, "learner-a", inMemoryTestDatabase = true)
            firstAdapter.saveProgress(
                LearningProgress(
                    learnerId = "learner-a",
                    lessonId = "lesson-1",
                    completed = false,
                    lastSectionId = "section-1",
                    updatedAtEpochMillis = 1L,
                    revision = 0L,
                    progress = 0.25f,
                ),
            )
            val recreatedAdapter = AndroidLocalLearningStore(db, "learner-a", inMemoryTestDatabase = true)
            assertEquals(0.25f, requireNotNull(recreatedAdapter.getProgress("learner-a", "lesson-1")).progress, 0.0001f)
        } finally {
            db.close()
        }
    }
}
