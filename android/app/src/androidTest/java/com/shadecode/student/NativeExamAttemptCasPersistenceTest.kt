package com.shadecode.student

import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class NativeExamAttemptCasPersistenceTest {
    @Test
    fun versionElevenToThirteenMigrationPreservesAttemptsAndCasStateAndCreatesRecoveryArchive() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val name = "exam-cas-migration-${UUID.randomUUID()}.db"
        val configuration = SupportSQLiteOpenHelper.Configuration.builder(context)
            .name(name)
            .callback(object : SupportSQLiteOpenHelper.Callback(11) {
                override fun onCreate(db: SupportSQLiteDatabase) = Unit
                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
            })
            .build()
        val helper = FrameworkSQLiteOpenHelperFactory().create(configuration)
        try {
            val db = helper.writableDatabase
            // Recreate the version-11 active-attempt table as it existed after
            // migrations 4->5, 5->6, 7->8 and 8->9. Seed a learner's in-progress
            // work so this migration proves it adds CAS metadata without
            // disturbing the existing attempt row.
            db.execSQL(
                """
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
                    submissionPending INTEGER NOT NULL DEFAULT 0,
                    currentQuestionIndex INTEGER NOT NULL DEFAULT 0,
                    reportJson TEXT,
                    PRIMARY KEY(accountId)
                )
                """.trimIndent(),
            )
            val legacyAccount = "legacy-learner"
            val legacyAttempt = "legacy-attempt-11"
            val legacyAnswers = """{"q1":"student's saved answer","q2":"B"}"""
            val legacySavedAt = 1_798_477_200_000L
            db.execSQL(
                """
                INSERT INTO exam_attempts (
                    accountId, attemptId, subject, paperJson, questionsJson,
                    answersJson, secondsLeft, taking, savedAt, deadlineMillis,
                    submissionPending, currentQuestionIndex, reportJson
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
                arrayOf<Any?>(
                    legacyAccount,
                    legacyAttempt,
                    "Mathematics",
                    """{"title":"Paper 1"}""",
                    """[{"id":"q1"},{"id":"q2"}]""",
                    legacyAnswers,
                    845,
                    1,
                    legacySavedAt,
                    legacySavedAt + 900_000L,
                    1,
                    1,
                    null,
                ),
            )

            // Version 11 also contains completed attempts in a separate history
            // table. The CAS metadata migration must leave that archive intact.
            db.execSQL(
                """
                CREATE TABLE exam_attempt_history (
                    attemptId TEXT NOT NULL,
                    subject TEXT NOT NULL,
                    paperJson TEXT NOT NULL,
                    questionsJson TEXT NOT NULL,
                    answersJson TEXT NOT NULL,
                    reportJson TEXT NOT NULL,
                    completedAt INTEGER NOT NULL,
                    PRIMARY KEY(attemptId)
                )
                """.trimIndent(),
            )
            db.execSQL(
                """
                INSERT INTO exam_attempt_history (
                    attemptId, subject, paperJson, questionsJson,
                    answersJson, reportJson, completedAt
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
                arrayOf<Any?>(
                    "completed-history-11",
                    "Computer Science",
                    """{"title":"Theory Paper"}""",
                    """[{"id":"cs1"}]""",
                    """{"cs1":"A"}""",
                    """{"score":82,"total":100}""",
                    legacySavedAt + 86_400_000L,
                ),
            )

            NativeDatabase.MIGRATION_11_12.migrate(db)
            val localConflict = """{"attemptId":"$legacyAttempt","answersJson":"{\\"q1\\":\\"local\\"}"}"""
            val cloudConflict = """{"attemptId":"$legacyAttempt","answersJson":"{\\"q1\\":\\"cloud\\"}"}"""
            db.execSQL(
                """
                INSERT INTO exam_attempt_sync_state (
                    accountId, attemptId, serverRevision, operationId, baseServerRevision,
                    pendingStatus, pendingPayloadJson, localConflictJson, cloudConflictJson, updatedAt
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
                arrayOf<Any?>(legacyAccount, legacyAttempt, 9L, null, null, null, null, localConflict, cloudConflict, legacySavedAt),
            )
            NativeDatabase.MIGRATION_12_13.migrate(db)

            db.query(
                "SELECT attemptId, subject, paperJson, questionsJson, answersJson, secondsLeft, taking, savedAt, deadlineMillis, submissionPending, currentQuestionIndex, reportJson FROM exam_attempts WHERE accountId = ?",
                arrayOf(legacyAccount),
            ).use { cursor ->
                assertTrue("The pre-migration active attempt must remain present.", cursor.moveToFirst())
                assertEquals(legacyAttempt, cursor.getString(cursor.getColumnIndexOrThrow("attemptId")))
                assertEquals("Mathematics", cursor.getString(cursor.getColumnIndexOrThrow("subject")))
                assertEquals("""{"title":"Paper 1"}""", cursor.getString(cursor.getColumnIndexOrThrow("paperJson")))
                assertEquals("""[{"id":"q1"},{"id":"q2"}]""", cursor.getString(cursor.getColumnIndexOrThrow("questionsJson")))
                assertEquals(legacyAnswers, cursor.getString(cursor.getColumnIndexOrThrow("answersJson")))
                assertEquals(845, cursor.getInt(cursor.getColumnIndexOrThrow("secondsLeft")))
                assertEquals(1, cursor.getInt(cursor.getColumnIndexOrThrow("taking")))
                assertEquals(legacySavedAt, cursor.getLong(cursor.getColumnIndexOrThrow("savedAt")))
                assertEquals(legacySavedAt + 900_000L, cursor.getLong(cursor.getColumnIndexOrThrow("deadlineMillis")))
                assertEquals(1, cursor.getInt(cursor.getColumnIndexOrThrow("submissionPending")))
                assertEquals(1, cursor.getInt(cursor.getColumnIndexOrThrow("currentQuestionIndex")))
                assertTrue(cursor.isNull(cursor.getColumnIndexOrThrow("reportJson")))
            }
            db.query(
                "SELECT subject, paperJson, questionsJson, answersJson, reportJson, completedAt FROM exam_attempt_history WHERE attemptId = ?",
                arrayOf("completed-history-11"),
            ).use { cursor ->
                assertTrue("The pre-migration completed attempt must remain present.", cursor.moveToFirst())
                assertEquals("Computer Science", cursor.getString(cursor.getColumnIndexOrThrow("subject")))
                assertEquals("""{"title":"Theory Paper"}""", cursor.getString(cursor.getColumnIndexOrThrow("paperJson")))
                assertEquals("""[{"id":"cs1"}]""", cursor.getString(cursor.getColumnIndexOrThrow("questionsJson")))
                assertEquals("""{"cs1":"A"}""", cursor.getString(cursor.getColumnIndexOrThrow("answersJson")))
                assertEquals("""{"score":82,"total":100}""", cursor.getString(cursor.getColumnIndexOrThrow("reportJson")))
                assertEquals(legacySavedAt + 86_400_000L, cursor.getLong(cursor.getColumnIndexOrThrow("completedAt")))
            }
            db.query("PRAGMA table_info(exam_attempt_sync_state)").use { cursor ->
                val columns = buildList {
                    val index = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) add(cursor.getString(index))
                }
                assertEquals(
                    listOf(
                        "accountId", "attemptId", "serverRevision", "operationId",
                        "baseServerRevision", "pendingStatus", "pendingPayloadJson",
                        "localConflictJson", "cloudConflictJson", "updatedAt",
                    ),
                    columns,
                )
            }
            db.query("PRAGMA index_list(exam_attempt_sync_state)").use { cursor ->
                val names = buildList {
                    val index = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) add(cursor.getString(index))
                }
                assertTrue(names.contains("index_exam_attempt_sync_state_updatedAt"))
            }
            db.query(
                "SELECT serverRevision, localConflictJson, cloudConflictJson FROM exam_attempt_sync_state WHERE accountId = ? AND attemptId = ?",
                arrayOf(legacyAccount, legacyAttempt),
            ).use { cursor ->
                assertTrue("The existing CAS conflict must survive the archive migration.", cursor.moveToFirst())
                assertEquals(9L, cursor.getLong(cursor.getColumnIndexOrThrow("serverRevision")))
                assertEquals(localConflict, cursor.getString(cursor.getColumnIndexOrThrow("localConflictJson")))
                assertEquals(cloudConflict, cursor.getString(cursor.getColumnIndexOrThrow("cloudConflictJson")))
            }
            db.query("PRAGMA table_info(exam_attempt_conflict_archive)").use { cursor ->
                val columns = buildList {
                    val index = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) add(cursor.getString(index))
                }
                assertEquals(
                    listOf("archiveId", "accountId", "attemptId", "localAttemptJson", "cloudServerRevision", "archivedAt", "resolution"),
                    columns,
                )
            }
            db.query("PRAGMA index_list(exam_attempt_conflict_archive)").use { cursor ->
                val names = buildList {
                    val index = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) add(cursor.getString(index))
                }
                assertTrue(names.contains("index_exam_attempt_conflict_archive_accountId_attemptId_archivedAt"))
            }
            db.query("SELECT COUNT(*) AS count FROM exam_attempt_conflict_archive").use { cursor ->
                assertTrue(cursor.moveToFirst())
                assertEquals(0, cursor.getInt(cursor.getColumnIndexOrThrow("count")))
            }
        } finally {
            helper.close()
            context.deleteDatabase(name)
        }
    }

    @Test
    fun explicitCloudRestoreCannotReplaceAnExistingLocalAttempt() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "cas-restore-${UUID.randomUUID()}"
        val name = NativeDatabase.databaseName(account)
        fun attempt(id: String, answers: String) = NativeExamAttemptEntity(
            accountId = account,
            attemptId = id,
            subject = "Mathematics",
            paperJson = """{"title":"Algebra"}""",
            questionsJson = """[{"id":"q1"}]""",
            answersJson = answers,
            secondsLeft = 600,
            taking = true,
            savedAt = System.currentTimeMillis(),
            deadlineMillis = System.currentTimeMillis() + 600_000,
        )
        val local = attempt("local-${UUID.randomUUID()}", """{"q1":"local answer"}""")
        val cloud = attempt("cloud-${UUID.randomUUID()}", """{"q1":"cloud answer"}""")
        try {
            val db = Room.databaseBuilder(context, NativeDatabase::class.java, name).build()
            try {
                assertTrue(db.examAttempts().restoreIfAbsent(local))
                assertFalse(db.examAttempts().restoreIfAbsent(cloud))
                val stored = db.examAttempts().get(account)
                assertNotNull(stored)
                assertEquals(local.attemptId, stored?.attemptId)
                assertEquals(local.answersJson, stored?.answersJson)
            } finally {
                db.close()
            }
        } finally {
            context.deleteDatabase(name)
        }
    }

    @Test
    fun casRevisionAndImmutablePendingOperationSurviveDatabaseReopen() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "cas-state-${UUID.randomUUID()}"
        val name = NativeDatabase.databaseName(account)
        val attemptId = "attempt-${UUID.randomUUID()}"
        val operationId = UUID.randomUUID().toString()
        val payload = """{"userId":"$account","attemptId":"$attemptId","status":"active","answersJson":"{}"}"""
        val localConflict = """{"attemptId":"$attemptId","answersJson":"{\"q1\":\"local\"}"}"""
        val cloudConflict = """{"attemptId":"$attemptId","answersJson":"{\"q1\":\"cloud\"}"}"""
        try {
            val first = Room.databaseBuilder(context, NativeDatabase::class.java, name).build()
            first.examAttemptSync().save(
                NativeExamAttemptSyncStateEntity(
                    accountId = account,
                    attemptId = attemptId,
                    serverRevision = 7,
                    operationId = operationId,
                    baseServerRevision = 7,
                    pendingStatus = "active",
                    pendingPayloadJson = payload,
                    localConflictJson = localConflict,
                    cloudConflictJson = cloudConflict,
                ),
            )
            first.close()

            val reopened = Room.databaseBuilder(context, NativeDatabase::class.java, name).build()
            try {
                val saved = reopened.examAttemptSync().get(account, attemptId)
                assertNotNull(saved)
                assertEquals(7L, saved?.serverRevision)
                assertEquals(operationId, saved?.operationId)
                assertEquals(7L, saved?.baseServerRevision)
                assertEquals(payload, saved?.pendingPayloadJson)
                assertEquals(localConflict, saved?.localConflictJson)
                assertEquals(cloudConflict, saved?.cloudConflictJson)
            } finally {
                reopened.close()
            }
        } finally {
            context.deleteDatabase(name)
        }
    }
}
