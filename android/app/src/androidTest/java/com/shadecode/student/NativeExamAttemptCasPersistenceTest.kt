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
    fun versionElevenToTwelveMigrationCreatesIsolatedCasStateTableAndIndex() {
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
            NativeDatabase.MIGRATION_11_12.migrate(db)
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
