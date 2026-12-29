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
            val localConflict = """{"attemptId":"$legacyAttempt","answersJson":"{\"q1\":\"local\"}"}"""
            val cloudConflict = """{"attemptId":"$legacyAttempt","answersJson":"{\"q1\":\"cloud\"}"}"""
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
            NativeDatabase.MIGRATION_13_14.migrate(db)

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

            db.query("PRAGMA table_info(exam_attempt_recovery_copies)").use { cursor ->
                val columns = buildList {
                    val index = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) add(cursor.getString(index))
                }
                assertEquals(
                    listOf("recoveryId", "accountId", "sourceArchiveId", "originalAttemptId", "recoveredAttemptId", "payloadJson", "recoveredAt"),
                    columns,
                )
            }
            db.query("PRAGMA index_list(exam_attempt_recovery_copies)").use { cursor ->
                val names = buildList {
                    val index = cursor.getColumnIndex("name")
                    while (cursor.moveToNext()) add(cursor.getString(index))
                }
                assertTrue(names.contains("index_exam_attempt_recovery_copies_accountId_recoveredAt"))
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
    @Test
    fun keepCloudArchivesLocalWorkAndReplacesAttemptAtomically() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "keep-cloud-${UUID.randomUUID()}"
        val attemptId = "attempt-${UUID.randomUUID()}"
        val name = NativeDatabase.databaseName(account)
        val localPayload = """{"userId":"$account","attemptId":"$attemptId","status":"active","subject":"Mathematics","paperJson":"paper","questionsJson":"questions","answersJson":"{\"q1\":\"local answer\"}","secondsLeft":420,"taking":true,"savedAt":1000,"deadlineMillis":2000,"submissionPending":false,"currentQuestionIndex":1,"reportJson":null}"""
        val cloudPayload = """{"userId":"$account","attemptId":"$attemptId","status":"active","subject":"Mathematics","paperJson":"paper","questionsJson":"questions","answersJson":"{\"q1\":\"cloud answer\"}","secondsLeft":600,"taking":true,"savedAt":1100,"deadlineMillis":2100,"submissionPending":false,"currentQuestionIndex":0,"reportJson":null}"""
        val local = NativeExamAttemptEntity(account, attemptId, "Mathematics", "paper", "questions", """{"q1":"local answer"}""", 420, true, 1000, 2000, false, 1, null)
        val cloud = NativeExamAttemptEntity(account, attemptId, "Mathematics", "paper", "questions", """{"q1":"cloud answer"}""", 600, true, 1100, 2100, false, 0, null)
        val revision = 12L
        try {
            val db = Room.databaseBuilder(context, NativeDatabase::class.java, name).build()
            try {
                db.examAttempts().save(local)
                db.examAttemptSync().save(
                    NativeExamAttemptSyncStateEntity(
                        accountId = account,
                        attemptId = attemptId,
                        serverRevision = revision,
                        localConflictJson = localPayload,
                        cloudConflictJson = cloudPayload,
                    ),
                )
                fun archive() = NativeExamAttemptConflictArchiveEntity(
                    archiveId = UUID.randomUUID().toString(),
                    accountId = account,
                    attemptId = attemptId,
                    localAttemptJson = localPayload,
                    cloudServerRevision = revision,
                    archivedAt = 3000,
                    resolution = "keep-cloud",
                )

                // A stale cloud snapshot must not archive or replace anything.
                assertFalse(
                    db.examAttemptResolution().keepCloud(
                        account, attemptId, revision, localPayload, """{"stale":true}""",
                        archive(), cloud, 3000,
                    ),
                )
                assertEquals("local answer", JSONObject(db.examAttempts().get(account)!!.answersJson).getString("q1"))
                assertTrue(db.examAttemptConflictArchive().forAccount(account).isEmpty())

                // A concurrent learner save after the coordinator captured its
                // archive snapshot must win. Keep-cloud must refuse to discard it.
                db.examAttempts().save(local.copy(answersJson = """{"q1":"newer local answer"}""", savedAt = 3500))
                assertFalse(
                    db.examAttemptResolution().keepCloud(
                        account, attemptId, revision, localPayload, cloudPayload,
                        archive(), cloud, 3600,
                    ),
                )
                assertEquals(
                    "newer local answer",
                    JSONObject(db.examAttempts().get(account)!!.answersJson).getString("q1"),
                )
                assertTrue(db.examAttemptConflictArchive().forAccount(account).isEmpty())

                // With the original captured local version restored, the exact
                // cloud conflict can be resolved and the displaced work archived.
                db.examAttempts().save(local)
                assertTrue(
                    db.examAttemptResolution().keepCloud(
                        account, attemptId, revision, localPayload, cloudPayload,
                        archive(), cloud, 4000,
                    ),
                )
                val active = db.examAttempts().get(account)
                assertNotNull(active)
                assertEquals("cloud answer", JSONObject(active!!.answersJson).getString("q1"))
                val archived = db.examAttemptConflictArchive().forAccount(account)
                assertEquals(1, archived.size)
                assertEquals("keep-cloud", archived.single().resolution)
                assertEquals(revision, archived.single().cloudServerRevision)
                assertEquals(
                    "local answer",
                    JSONObject(JSONObject(archived.single().localAttemptJson).getString("answersJson")).getString("q1"),
                )
                val resolved = db.examAttemptSync().get(account, attemptId)
                assertNotNull(resolved)
                assertEquals(revision, resolved!!.serverRevision)
                assertEquals(null, resolved.localConflictJson)
                assertEquals(null, resolved.cloudConflictJson)
                assertEquals(null, resolved.operationId)
            } finally {
                db.close()
            }
        } finally {
            context.deleteDatabase(name)
        }
    }


    @Test
    fun recoveryCopyIsStoredSeparatelyWithoutReplacingActiveCloudAttempt() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "recovery-copy-${UUID.randomUUID()}"
        val name = NativeDatabase.databaseName(account)
        val active = NativeExamAttemptEntity(
            accountId = account,
            attemptId = "cloud-active-${UUID.randomUUID()}",
            subject = "Mathematics",
            paperJson = """{"title":"Current cloud paper"}""",
            questionsJson = """[{"id":"cloud-q1"}]""",
            answersJson = """{"cloud-q1":"cloud answer"}""",
            secondsLeft = 300,
            taking = true,
            savedAt = 5000,
            deadlineMillis = 6000,
        )
        val recovery = NativeExamAttemptRecoveryCopyEntity(
            recoveryId = UUID.randomUUID().toString(),
            accountId = account,
            sourceArchiveId = UUID.randomUUID().toString(),
            originalAttemptId = "displaced-local-attempt",
            recoveredAttemptId = UUID.randomUUID().toString(),
            payloadJson = """{"userId":"$account","attemptId":"recovered-copy","subject":"Mathematics","answersJson":"{\"q1\":\"local answer\"}"}""",
            recoveredAt = 7000,
        )
        try {
            val db = Room.databaseBuilder(context, NativeDatabase::class.java, name).build()
            try {
                db.examAttempts().save(active)
                db.examAttemptRecoveryCopies().insert(recovery)

                val stillActive = db.examAttempts().get(account)
                assertNotNull(stillActive)
                assertEquals(active.attemptId, stillActive?.attemptId)
                assertEquals(active.answersJson, stillActive?.answersJson)

                val copies = db.examAttemptRecoveryCopies().forAccount(account)
                assertEquals(1, copies.size)
                assertEquals(recovery.recoveryId, copies.single().recoveryId)
                assertEquals(recovery.recoveredAttemptId, copies.single().recoveredAttemptId)
                assertTrue(copies.single().payloadJson.contains("local answer"))
            } finally {
                db.close()
            }
        } finally {
            context.deleteDatabase(name)
        }
    }


    @Test
    fun recoveredCopyActivationOnlyUsesAnEmptyActiveSlot() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "recovery-activation-${UUID.randomUUID()}"
        val name = NativeDatabase.databaseName(account)
        val existing = NativeExamAttemptEntity(
            accountId = account,
            attemptId = "current-cloud-${UUID.randomUUID()}",
            subject = "Physics",
            paperJson = """{"title":"Current paper"}""",
            questionsJson = """[{"id":"current-q1"}]""",
            answersJson = """{"current-q1":"keep this answer"}""",
            secondsLeft = 240,
            taking = true,
            savedAt = 9000,
            deadlineMillis = 10000,
        )
        val recovered = NativeExamAttemptEntity(
            accountId = account,
            attemptId = "recovered-${UUID.randomUUID()}",
            subject = "Mathematics",
            paperJson = """{"title":"Recovered paper"}""",
            questionsJson = """[{"id":"recovered-q1"}]""",
            answersJson = """{"recovered-q1":"preserved local answer"}""",
            secondsLeft = 480,
            taking = true,
            savedAt = 8000,
            deadlineMillis = 9000,
        )
        try {
            val db = Room.databaseBuilder(context, NativeDatabase::class.java, name).build()
            try {
                db.examAttempts().save(existing)
                assertFalse(
                    "A recovery copy must never replace an already active cloud or local attempt.",
                    db.examAttempts().restoreIfAbsent(recovered),
                )
                val unchanged = db.examAttempts().get(account)
                assertNotNull(unchanged)
                assertEquals(existing.attemptId, unchanged?.attemptId)
                assertEquals(existing.answersJson, unchanged?.answersJson)

                db.examAttempts().clearUnfinished(account)
                assertTrue(
                    "A recovery copy can be opened after the active slot is empty.",
                    db.examAttempts().restoreIfAbsent(recovered),
                )
                val opened = db.examAttempts().get(account)
                assertNotNull(opened)
                assertEquals(recovered.attemptId, opened?.attemptId)
                assertEquals(recovered.answersJson, opened?.answersJson)
            } finally {
                db.close()
            }
        } finally {
            context.deleteDatabase(name)
        }
    }



    @Test
    fun coordinatorActivatesOwnedRecoveryCopyWithoutOverwritingActiveAttempt() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "coordinator-recovery-${UUID.randomUUID()}"
        val session = NativeSession(
            accessToken = "test-access-token",
            refreshToken = "",
            userId = account,
            email = "learner@example.test",
        )
        val db = NativeDatabase.get(context, account)
        val active = NativeExamAttemptEntity(
            accountId = account,
            attemptId = "active-${UUID.randomUUID()}",
            subject = "Physics",
            paperJson = """{"title":"Active paper"}""",
            questionsJson = """[{"id":"active-q1"}]""",
            answersJson = """{"active-q1":"keep"}""",
            secondsLeft = 300,
            taking = true,
            savedAt = 1000,
            deadlineMillis = 2000,
        )
        val recoveryId = UUID.randomUUID().toString()
        val recoveredAttemptId = UUID.randomUUID().toString()
        val payload = JSONObject().apply {
            put("userId", account)
            put("attemptId", recoveredAttemptId)
            put("status", "active")
            put("subject", "Mathematics")
            put("paperJson", """{"title":"Recovered paper"}""")
            put("questionsJson", """[{"id":"q1"},{"id":"q2"}]""")
            put("answersJson", """{"q1":"recovered answer"}""")
            put("secondsLeft", 480)
            put("taking", true)
            put("savedAt", 900)
            put("deadlineMillis", 1800)
            put("currentQuestionIndex", 1)
        }.toString()
        val copy = NativeExamAttemptRecoveryCopyEntity(
            recoveryId = recoveryId,
            accountId = account,
            sourceArchiveId = UUID.randomUUID().toString(),
            originalAttemptId = "displaced-${UUID.randomUUID()}",
            recoveredAttemptId = recoveredAttemptId,
            payloadJson = payload,
            recoveredAt = 900,
        )
        try {
            db.examAttempts().save(active)
            db.examAttemptRecoveryCopies().insert(copy)

            assertFalse(
                NativeExamAttemptCasCoordinator.activateRecoveryCopyIfAbsent(context, session, recoveryId),
            )
            val unchanged = db.examAttempts().get(account)
            assertNotNull(unchanged)
            assertEquals(active.attemptId, unchanged?.attemptId)
            assertEquals(active.answersJson, unchanged?.answersJson)

            db.examAttempts().clearUnfinished(account)
            assertTrue(
                NativeExamAttemptCasCoordinator.activateRecoveryCopyIfAbsent(context, session, recoveryId),
            )
            val opened = db.examAttempts().get(account)
            assertNotNull(opened)
            assertEquals(recoveredAttemptId, opened?.attemptId)
            assertEquals("""{"q1":"recovered answer"}""", opened?.answersJson)
            assertEquals(1, opened?.currentQuestionIndex)
            assertEquals(1, db.examAttemptRecoveryCopies().forAccount(account).size)
        } finally {
            db.close()
            context.deleteDatabase(NativeDatabase.databaseName(account))
        }
    }

    @Test
    fun coordinatorRejectsRecoveryCopyFromAnotherAccount() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val owner = "recovery-owner-${UUID.randomUUID()}"
        val other = "recovery-other-${UUID.randomUUID()}"
        val ownerDb = NativeDatabase.get(context, owner)
        val otherSession = NativeSession("test-token", "", other, "other@example.test")
        val recoveryId = UUID.randomUUID().toString()
        val attemptId = UUID.randomUUID().toString()
        val copy = NativeExamAttemptRecoveryCopyEntity(
            recoveryId = recoveryId,
            accountId = owner,
            sourceArchiveId = UUID.randomUUID().toString(),
            originalAttemptId = "original-attempt",
            recoveredAttemptId = attemptId,
            payloadJson = JSONObject().apply {
                put("userId", owner)
                put("attemptId", attemptId)
                put("status", "active")
                put("subject", "Mathematics")
                put("paperJson", """{"title":"Paper"}""")
                put("questionsJson", """[{"id":"q1"}]""")
                put("answersJson", "{}")
            }.toString(),
            recoveredAt = System.currentTimeMillis(),
        )
        val otherDb = NativeDatabase.get(context, other)
        try {
            ownerDb.examAttemptRecoveryCopies().insert(copy)
            assertFalse(
                NativeExamAttemptCasCoordinator.activateRecoveryCopyIfAbsent(
                    context,
                    otherSession,
                    recoveryId,
                ),
            )
            assertEquals(null, otherDb.examAttempts().get(other))
            assertEquals(1, ownerDb.examAttemptRecoveryCopies().forAccount(owner).size)
        } finally {
            ownerDb.close()
            otherDb.close()
            context.deleteDatabase(NativeDatabase.databaseName(owner))
            context.deleteDatabase(NativeDatabase.databaseName(other))
        }
    }


    @Test
    fun keepCloudRejectsSubmittedSnapshotWithUnreadableReportWithoutArchivingLocalWork() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "keep-cloud-bad-report-${UUID.randomUUID()}"
        val attemptId = "attempt-${UUID.randomUUID()}"
        val session = NativeSession("test-token", "", account, "learner@example.test")
        val db = NativeDatabase.get(context, account)
        val local = NativeExamAttemptEntity(
            accountId = account,
            attemptId = attemptId,
            subject = "Mathematics",
            paperJson = """{"title":"Local paper"}""",
            questionsJson = """[{"id":"q1","question":"Solve this","marks":2}]""",
            answersJson = """{"q1":"local answer"}""",
            secondsLeft = 120,
            taking = false,
            savedAt = 1000,
            deadlineMillis = 0,
        )
        val localPayload = JSONObject().apply {
            put("userId", account)
            put("attemptId", attemptId)
            put("status", "active")
            put("subject", local.subject)
            put("paperJson", local.paperJson)
            put("questionsJson", local.questionsJson)
            put("answersJson", local.answersJson)
            put("secondsLeft", local.secondsLeft)
            put("taking", local.taking)
            put("savedAt", local.savedAt)
            put("deadlineMillis", local.deadlineMillis)
            put("submissionPending", local.submissionPending)
            put("currentQuestionIndex", local.currentQuestionIndex)
            put("reportJson", JSONObject.NULL)
        }.toString()
        val cloudPayload = JSONObject().apply {
            put("userId", account)
            put("attemptId", attemptId)
            put("status", "submitted")
            put("subject", "Mathematics")
            put("paperJson", """{"title":"Cloud paper"}""")
            put("questionsJson", """[{"id":"q1","question":"Solve this","marks":2}]""")
            put("answersJson", """{"q1":"cloud answer"}""")
            put("reportJson", "not-json")
        }.toString()
        try {
            db.examAttempts().save(local)
            db.examAttemptSync().save(
                NativeExamAttemptSyncStateEntity(
                    accountId = account,
                    attemptId = attemptId,
                    serverRevision = 9,
                    localConflictJson = localPayload,
                    cloudConflictJson = cloudPayload,
                ),
            )
            val result = runCatching {
                NativeExamAttemptCasCoordinator.keepCloudAfterConflict(context, session, attemptId)
            }
            assertTrue("A submitted cloud snapshot with an unreadable report must be rejected.", result.isFailure)
            assertEquals(local.answersJson, db.examAttempts().get(account)?.answersJson)
            assertTrue(db.examAttemptConflictArchive().forAccount(account).isEmpty())
        } finally {
            db.close()
            context.deleteDatabase(NativeDatabase.databaseName(account))
        }
    }

    @Test
    fun coordinatorRejectsSubmittedRecoveryCopyWithUnreadableReportBeforeOccupyingActiveSlot() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "malformed-report-${UUID.randomUUID()}"
        val session = NativeSession("test-token", "", account, "learner@example.test")
        val db = NativeDatabase.get(context, account)
        val recoveryId = UUID.randomUUID().toString()
        val attemptId = UUID.randomUUID().toString()
        val copy = NativeExamAttemptRecoveryCopyEntity(
            recoveryId = recoveryId,
            accountId = account,
            sourceArchiveId = UUID.randomUUID().toString(),
            originalAttemptId = "original-attempt",
            recoveredAttemptId = attemptId,
            payloadJson = JSONObject().apply {
                put("userId", account)
                put("attemptId", attemptId)
                put("status", "submitted")
                put("subject", "Mathematics")
                put("paperJson", """{"title":"Submitted paper"}""")
                put("questionsJson", """[{"id":"q1","question":"Solve this","marks":2}]""")
                put("answersJson", """{"q1":"answer"}""")
                put("reportJson", "not-json")
            }.toString(),
            recoveredAt = System.currentTimeMillis(),
        )
        try {
            db.examAttemptRecoveryCopies().insert(copy)
            val result = runCatching {
                NativeExamAttemptCasCoordinator.activateRecoveryCopyIfAbsent(context, session, recoveryId)
            }
            assertTrue("A submitted copy with an unreadable report must be rejected.", result.isFailure)
            assertEquals(null, db.examAttempts().get(account))
            assertEquals(1, db.examAttemptRecoveryCopies().forAccount(account).size)
        } finally {
            db.close()
            context.deleteDatabase(NativeDatabase.databaseName(account))
        }
    }

    @Test
    fun coordinatorRejectsRecoveryCopyWithNoReadableQuestionsBeforeOccupyingActiveSlot() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "malformed-recovery-${UUID.randomUUID()}"
        val session = NativeSession("test-token", "", account, "learner@example.test")
        val db = NativeDatabase.get(context, account)
        val recoveryId = UUID.randomUUID().toString()
        val attemptId = UUID.randomUUID().toString()
        val copy = NativeExamAttemptRecoveryCopyEntity(
            recoveryId = recoveryId,
            accountId = account,
            sourceArchiveId = UUID.randomUUID().toString(),
            originalAttemptId = "original-attempt",
            recoveredAttemptId = attemptId,
            payloadJson = JSONObject().apply {
                put("userId", account)
                put("attemptId", attemptId)
                put("status", "active")
                put("subject", "Mathematics")
                put("paperJson", """{"title":"Malformed paper"}""")
                put("questionsJson", """[{"id":"","question":"","marks":0}]""")
                put("answersJson", "{}")
            }.toString(),
            recoveredAt = System.currentTimeMillis(),
        )
        try {
            db.examAttemptRecoveryCopies().insert(copy)
            val result = runCatching {
                NativeExamAttemptCasCoordinator.activateRecoveryCopyIfAbsent(context, session, recoveryId)
            }
            assertTrue("A recovery copy with no readable questions must be rejected.", result.isFailure)
            assertEquals(null, db.examAttempts().get(account))
            assertEquals(1, db.examAttemptRecoveryCopies().forAccount(account).size)
        } finally {
            db.close()
            context.deleteDatabase(NativeDatabase.databaseName(account))
        }
    }

    @Test
    fun cloudRestoreRejectsUnreadableQuestionsBeforeOccupyingActiveSlot() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "cloud-bad-questions-${UUID.randomUUID()}"
        val attemptId = "cloud-attempt-${UUID.randomUUID()}"
        val session = NativeSession("test-token", "", account, "learner@example.test")
        val cloudRow = JSONObject().apply {
            put("user_id", account)
            put("attempt_id", attemptId)
            put("server_revision", 4)
            put("status", "active")
            put("payload", JSONObject().apply {
                put("userId", account)
                put("attemptId", attemptId)
                put("status", "active")
                put("subject", "Mathematics")
                put("paperJson", """{"title":"Cloud paper"}""")
                put("questionsJson", """[{"id":"","question":"","marks":0}]""")
                put("answersJson", "{}")
                put("secondsLeft", 300)
            })
        }
        val result = runCatching {
            NativeExamAttemptCasCoordinator.restoreCloudSnapshot(context, session, cloudRow)
        }
        try {
            assertTrue("Unreadable cloud questions must be rejected before restore.", result.isFailure)
            assertEquals(null, NativeDatabase.get(context, account).examAttempts().get(account))
        } finally {
            NativeDatabase.get(context, account).close()
            context.deleteDatabase(NativeDatabase.databaseName(account))
        }
    }

    @Test
    fun cloudRestorePersistsAttemptAndServerRevisionTogether() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "cloud-restore-atomic-${UUID.randomUUID()}"
        val attemptId = "cloud-attempt-${UUID.randomUUID()}"
        val session = NativeSession("test-token", "", account, "learner@example.test")
        val cloudRow = JSONObject().apply {
            put("user_id", account)
            put("attempt_id", attemptId)
            put("server_revision", 12)
            put("status", "active")
            put("payload", JSONObject().apply {
                put("userId", account)
                put("attemptId", attemptId)
                put("status", "active")
                put("subject", "Mathematics")
                put("paperJson", """{"title":"Cloud paper"}""")
                put("questionsJson", """[{"id":"q1","question":"Solve this","marks":2}]""")
                put("answersJson", """{"q1":"saved answer"}""")
                put("secondsLeft", 300)
            })
        }
        val db = NativeDatabase.get(context, account)
        try {
            assertTrue(NativeExamAttemptCasCoordinator.restoreCloudSnapshot(context, session, cloudRow))
            assertEquals(attemptId, db.examAttempts().get(account)?.attemptId)
            val state = db.examAttemptSync().get(account, attemptId)
            assertNotNull(state)
            assertEquals(12L, state?.serverRevision)
            assertEquals(null, state?.operationId)
        } finally {
            db.close()
            context.deleteDatabase(NativeDatabase.databaseName(account))
        }
    }

    @Test
    fun keepCloudRejectsUnreadableQuestionsWithoutReplacingLocalAnswers() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val account = "keep-cloud-bad-questions-${UUID.randomUUID()}"
        val attemptId = "attempt-${UUID.randomUUID()}"
        val session = NativeSession("test-token", "", account, "learner@example.test")
        val db = NativeDatabase.get(context, account)
        val local = NativeExamAttemptEntity(
            accountId = account,
            attemptId = attemptId,
            subject = "Mathematics",
            paperJson = """{"title":"Local paper"}""",
            questionsJson = """[{"id":"q1","question":"Solve this","marks":2}]""",
            answersJson = """{"q1":"local answer"}""",
            secondsLeft = 120,
            taking = false,
            savedAt = 1000,
            deadlineMillis = 0,
        )
        val localPayload = JSONObject().apply {
            put("userId", account)
            put("attemptId", attemptId)
            put("status", "active")
            put("subject", local.subject)
            put("paperJson", local.paperJson)
            put("questionsJson", local.questionsJson)
            put("answersJson", local.answersJson)
            put("secondsLeft", local.secondsLeft)
            put("taking", local.taking)
            put("savedAt", local.savedAt)
            put("deadlineMillis", local.deadlineMillis)
            put("submissionPending", local.submissionPending)
            put("currentQuestionIndex", local.currentQuestionIndex)
            put("reportJson", JSONObject.NULL)
        }.toString()
        val cloudPayload = JSONObject().apply {
            put("userId", account)
            put("attemptId", attemptId)
            put("status", "active")
            put("subject", "Mathematics")
            put("paperJson", """{"title":"Cloud paper"}""")
            put("questionsJson", """[{"id":"","question":"","marks":0}]""")
            put("answersJson", """{"q1":"cloud answer"}""")
        }.toString()
        try {
            db.examAttempts().save(local)
            db.examAttemptSync().save(
                NativeExamAttemptSyncStateEntity(
                    accountId = account,
                    attemptId = attemptId,
                    serverRevision = 9,
                    localConflictJson = localPayload,
                    cloudConflictJson = cloudPayload,
                ),
            )
            val result = runCatching {
                NativeExamAttemptCasCoordinator.keepCloudAfterConflict(context, session, attemptId)
            }
            assertTrue("Unreadable cloud questions must be rejected.", result.isFailure)
            assertEquals(local.answersJson, db.examAttempts().get(account)?.answersJson)
            assertTrue(db.examAttemptConflictArchive().forAccount(account).isEmpty())
        } finally {
            db.close()
            context.deleteDatabase(NativeDatabase.databaseName(account))
        }
    }
\n}\n