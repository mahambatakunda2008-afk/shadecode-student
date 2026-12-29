package com.shadecode.student

import android.content.Context
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import java.util.UUID
import org.json.JSONObject

@Entity(tableName = "subjects")
data class NativeSubjectEntity(
    @PrimaryKey val id: String,
    val name: String,
    val normalizedName: String,
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "lessons")
data class NativeLessonEntity(
    @PrimaryKey val id: String,
    val subjectId: String,
    val topic: String,
    val title: String,
    val description: String,
    val difficulty: String,
    val blocksJson: String,
    val progress: Float,
    val updatedAt: Long = System.currentTimeMillis(),
    @androidx.room.ColumnInfo(defaultValue = "''") val contentVersion: String = "",
    @androidx.room.ColumnInfo(defaultValue = "0") val cachedAtEpochMillis: Long = updatedAt,
)

@Entity(tableName = "lesson_progress", primaryKeys = ["accountId", "lessonId"])
data class NativeLessonProgressEntity(
    val accountId: String,
    val lessonId: String,
    val subjectId: String,
    val progress: Float,
    val completed: Boolean,
    val updatedAt: Long = System.currentTimeMillis(),
    val lastSectionId: String? = null,
    @androidx.room.ColumnInfo(defaultValue = "0") val revision: Long = 0,
    @androidx.room.ColumnInfo(defaultValue = "0") val syncPending: Boolean = false,
)

@Entity(tableName = "exam_attempts")
data class NativeExamAttemptEntity(
    @androidx.room.PrimaryKey val accountId: String,
    val attemptId: String,
    val subject: String,
    val paperJson: String,
    val questionsJson: String,
    val answersJson: String,
    val secondsLeft: Int,
    val taking: Boolean,
    val savedAt: Long,
    val deadlineMillis: Long,
    @androidx.room.ColumnInfo(defaultValue = "0") val submissionPending: Boolean = false,
    @androidx.room.ColumnInfo(defaultValue = "0") val currentQuestionIndex: Int = 0,
    val reportJson: String? = null,
)


/**
 * Immutable recovery copy of a local attempt displaced by an explicit Keep cloud choice.
 * The full CAS payload preserves answers, timing, question position and submission data.
 */
@Entity(tableName = "exam_attempt_conflict_archive", indices = [Index(value = ["accountId", "attemptId", "archivedAt"])])
data class NativeExamAttemptConflictArchiveEntity(
    @PrimaryKey val archiveId: String,
    val accountId: String,
    val attemptId: String,
    val localAttemptJson: String,
    val cloudServerRevision: Long,
    val archivedAt: Long,
    val resolution: String,
)

/**
 * Durable CAS metadata for one learner's exam attempt. Kept separate from the
 * active-attempt row so existing recovery/history semantics remain unchanged.
 */
@Entity(tableName = "exam_attempt_sync_state", primaryKeys = ["accountId", "attemptId"], indices = [Index(value = ["updatedAt"])])
data class NativeExamAttemptSyncStateEntity(
    val accountId: String,
    val attemptId: String,
    @androidx.room.ColumnInfo(defaultValue = "0") val serverRevision: Long = 0,
    val operationId: String? = null,
    val baseServerRevision: Long? = null,
    val pendingStatus: String? = null,
    val pendingPayloadJson: String? = null,
    val localConflictJson: String? = null,
    val cloudConflictJson: String? = null,
    val updatedAt: Long = System.currentTimeMillis(),
)

/**
 * A recovered conflict snapshot kept separately from the single active exam slot.
 * It is intentionally not synced until a learner explicitly opens/restarts it.
 */
@Entity(tableName = "exam_attempt_recovery_copies", indices = [Index(value = ["accountId", "recoveredAt"])])
data class NativeExamAttemptRecoveryCopyEntity(
    @PrimaryKey val recoveryId: String,
    val accountId: String,
    val sourceArchiveId: String,
    val originalAttemptId: String,
    val recoveredAttemptId: String,
    val payloadJson: String,
    val recoveredAt: Long,
)

@Entity(tableName = "exam_attempt_history", indices = [Index(value = ["completedAt"])])
data class NativeExamHistoryEntity(
    @PrimaryKey val attemptId: String,
    val subject: String,
    val paperJson: String,
    val questionsJson: String,
    val answersJson: String,
    val reportJson: String,
    val completedAt: Long,
)

@Entity(tableName = "practice_attempts", indices = [Index(value = ["subjectId", "startedAt"])])
data class NativePracticeAttemptEntity(
    @PrimaryKey val attemptId: String,
    val subjectId: String,
    val questionsJson: String,
    val answersJson: String,
    val confirmedJson: String,
    val currentIndex: Int,
    val status: String,
    val startedAt: Long,
    val updatedAt: Long,
    val completedAt: Long? = null,
)

@Entity(tableName = "pending_sync")
data class NativePendingSyncEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val operation: String,
    val payload: String,
    val createdAt: Long = System.currentTimeMillis(),
    val accountId: String? = null,
    @androidx.room.ColumnInfo(defaultValue = "''") val operationId: String = UUID.randomUUID().toString(),
)

@androidx.room.Dao
interface NativeSubjectDao {
    @androidx.room.Query("SELECT * FROM subjects ORDER BY name COLLATE NOCASE")
    suspend fun all(): List<NativeSubjectEntity>
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun replaceAll(subjects: List<NativeSubjectEntity>)
    @androidx.room.Query("DELETE FROM subjects")
    suspend fun clear()

    /** Replace the full server snapshot atomically, including an authoritative empty list. */
    @androidx.room.Transaction
    suspend fun replaceSnapshot(subjects: List<NativeSubjectEntity>) {
        clear()
        if (subjects.isNotEmpty()) replaceAll(subjects)
    }
}

@androidx.room.Dao
interface NativeLessonDao {
    @androidx.room.Query("SELECT * FROM lessons WHERE subjectId = :subjectId ORDER BY updatedAt DESC")
    suspend fun forSubject(subjectId: String): List<NativeLessonEntity>
    @androidx.room.Query("SELECT * FROM lessons ORDER BY updatedAt DESC")
    suspend fun all(): List<NativeLessonEntity>
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun replaceAll(lessons: List<NativeLessonEntity>)
    @androidx.room.Query("DELETE FROM lessons WHERE subjectId = :subjectId AND id NOT LIKE 'local:%'")
    suspend fun clearSubject(subjectId: String)

    @androidx.room.Transaction
    suspend fun replaceRemoteSubject(subjectId: String, lessons: List<NativeLessonEntity>) {
        clearSubject(subjectId)
        replaceAll(lessons)
    }
}

@androidx.room.Dao
interface NativeProgressDao {
    @androidx.room.Query("SELECT * FROM lesson_progress WHERE accountId = :accountId AND lessonId = :lessonId LIMIT 1")
    suspend fun get(accountId: String, lessonId: String): NativeLessonProgressEntity?
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun save(progress: NativeLessonProgressEntity)

    /** Clear only the exact progress revision that the server has acknowledged. */
    @androidx.room.Query("UPDATE lesson_progress SET syncPending = 0 WHERE accountId = :accountId AND lessonId = :lessonId AND revision = :revision AND syncPending = 1")
    suspend fun acknowledgeSync(accountId: String, lessonId: String, revision: Long): Int
    @androidx.room.Query("SELECT * FROM lesson_progress WHERE accountId = :accountId ORDER BY updatedAt DESC")
    suspend fun allForAccount(accountId: String): List<NativeLessonProgressEntity>
}

@androidx.room.Dao
interface NativeSyncDao {
    @androidx.room.Query("SELECT * FROM pending_sync WHERE accountId = :accountId ORDER BY createdAt ASC, id ASC")
    suspend fun pendingForAccount(accountId: String): List<NativePendingSyncEntity>
    @androidx.room.Query("SELECT EXISTS(SELECT 1 FROM pending_sync WHERE accountId = :accountId AND operationId = :operationId)")
    suspend fun containsOperation(accountId: String, operationId: String): Boolean
    @androidx.room.Insert
    suspend fun enqueue(item: NativePendingSyncEntity)

    /** Avoid accumulating duplicate durable rows when a reader is reopened or recomposed. */
    @androidx.room.Transaction
    suspend fun enqueueIfAbsent(item: NativePendingSyncEntity) {
        val account = item.accountId ?: return
        if (!containsOperation(account, item.operationId)) enqueue(item)
    }

    /** Keep only the newest queued snapshot for one learner/lesson pair. */
    @androidx.room.Transaction
    suspend fun enqueueLatestLessonProgress(item: NativePendingSyncEntity) {
        val account = item.accountId ?: return
        val lessonId = JSONObject(item.payload).getString("lessonId")
        pendingForAccount(account)
            .filter { queued ->
                queued.operation == "lesson_progress" &&
                    runCatching { JSONObject(queued.payload).optString("lessonId") == lessonId }
                        .getOrDefault(false)
            }
            .forEach { delete(it) }
        enqueue(item)
    }

    @androidx.room.Query(
        "DELETE FROM pending_sync WHERE accountId = :accountId AND operation = 'lesson_progress' AND operationId = :operationId",
    )
    suspend fun deleteLessonProgressRevision(accountId: String, operationId: String)

    @androidx.room.Delete
    suspend fun delete(item: NativePendingSyncEntity)
}

@androidx.room.Dao
interface NativeExamAttemptDao {
    @androidx.room.Query("SELECT * FROM exam_attempts WHERE accountId = :accountId LIMIT 1")
    suspend fun get(accountId: String): NativeExamAttemptEntity?
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun save(attempt: NativeExamAttemptEntity)

    /** Restore a cloud attempt only when no local active attempt exists. */
    @androidx.room.Transaction
    suspend fun restoreIfAbsent(attempt: NativeExamAttemptEntity): Boolean {
        if (get(attempt.accountId) != null) return false
        save(attempt)
        return true
    }
    @androidx.room.Query("DELETE FROM exam_attempts WHERE accountId = :accountId AND reportJson IS NULL")
    suspend fun clearUnfinished(accountId: String)

    @androidx.room.Transaction
    suspend fun savePreservingCompletedHistory(attempt: NativeExamAttemptEntity) {
        val previous = get(attempt.accountId)
        if (previous != null && previous.attemptId != attempt.attemptId && !previous.reportJson.isNullOrBlank()) {
            archive(
                NativeExamHistoryEntity(
                    attemptId = previous.attemptId,
                    subject = previous.subject,
                    paperJson = previous.paperJson,
                    questionsJson = previous.questionsJson,
                    answersJson = previous.answersJson,
                    reportJson = previous.reportJson,
                    completedAt = previous.savedAt,
                ),
            )
        }
        if (!attempt.reportJson.isNullOrBlank()) {
            archive(
                NativeExamHistoryEntity(
                    attemptId = attempt.attemptId,
                    subject = attempt.subject,
                    paperJson = attempt.paperJson,
                    questionsJson = attempt.questionsJson,
                    answersJson = attempt.answersJson,
                    reportJson = attempt.reportJson,
                    completedAt = attempt.savedAt,
                ),
            )
        }
        save(attempt)
    }

    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.IGNORE)
    suspend fun archive(attempt: NativeExamHistoryEntity)
}


@androidx.room.Dao
interface NativeExamAttemptSyncDao {
    @androidx.room.Query("SELECT * FROM exam_attempt_sync_state WHERE accountId = :accountId AND attemptId = :attemptId LIMIT 1")
    suspend fun get(accountId: String, attemptId: String): NativeExamAttemptSyncStateEntity?

    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun save(state: NativeExamAttemptSyncStateEntity)

    /** Acknowledge only the exact durable operation that was sent. */
    @androidx.room.Query("""
        UPDATE exam_attempt_sync_state
        SET serverRevision = :acceptedRevision,
            operationId = NULL,
            baseServerRevision = NULL,
            pendingStatus = NULL,
            pendingPayloadJson = NULL,
            updatedAt = :updatedAt
        WHERE accountId = :accountId AND attemptId = :attemptId AND operationId = :operationId
    """)
    suspend fun acknowledge(accountId: String, attemptId: String, operationId: String, acceptedRevision: Long, updatedAt: Long): Int

    @androidx.room.Query("""
        UPDATE exam_attempt_sync_state
        SET localConflictJson = :localSnapshot,
            cloudConflictJson = :cloudSnapshot,
            updatedAt = :updatedAt
        WHERE accountId = :accountId AND attemptId = :attemptId
    """)
    suspend fun saveConflict(accountId: String, attemptId: String, localSnapshot: String, cloudSnapshot: String?, updatedAt: Long): Int

    @androidx.room.Query("DELETE FROM exam_attempt_sync_state WHERE accountId = :accountId AND attemptId = :attemptId")
    suspend fun delete(accountId: String, attemptId: String)
}

@androidx.room.Dao
interface NativeExamAttemptResolutionDao {
    @androidx.room.Query("SELECT * FROM exam_attempts WHERE accountId = :accountId LIMIT 1")
    suspend fun activeAttempt(accountId: String): NativeExamAttemptEntity?

    @androidx.room.Query("SELECT * FROM exam_attempt_sync_state WHERE accountId = :accountId AND attemptId = :attemptId LIMIT 1")
    suspend fun syncState(accountId: String, attemptId: String): NativeExamAttemptSyncStateEntity?

    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.ABORT)
    suspend fun archiveLocalAttempt(archive: NativeExamAttemptConflictArchiveEntity)

    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun activateCloudAttempt(attempt: NativeExamAttemptEntity)

    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun saveRestoredSyncState(state: NativeExamAttemptSyncStateEntity)

    /** Restore the active row and its cloud revision together, or change neither. */
    @androidx.room.Transaction
    suspend fun restoreCloudIfAbsent(
        attempt: NativeExamAttemptEntity,
        state: NativeExamAttemptSyncStateEntity,
    ): Boolean {
        require(attempt.accountId == state.accountId && attempt.attemptId == state.attemptId)
        if (activeAttempt(attempt.accountId) != null) return false
        activateCloudAttempt(attempt)
        saveRestoredSyncState(state)
        return true
    }

    @androidx.room.Query("""
        UPDATE exam_attempt_sync_state
        SET serverRevision = :cloudRevision,
            operationId = NULL,
            baseServerRevision = NULL,
            pendingStatus = NULL,
            pendingPayloadJson = NULL,
            localConflictJson = NULL,
            cloudConflictJson = NULL,
            updatedAt = :updatedAt
        WHERE accountId = :accountId AND attemptId = :attemptId
          AND serverRevision = :cloudRevision
          AND localConflictJson = :expectedLocalConflict
          AND cloudConflictJson = :expectedCloudConflict
    """)
    suspend fun clearResolvedConflict(
        accountId: String,
        attemptId: String,
        cloudRevision: Long,
        expectedLocalConflict: String,
        expectedCloudConflict: String,
        updatedAt: Long,
    ): Int

    /** Archive the displaced local work, activate the validated cloud snapshot, and clear CAS conflict state atomically. */
    @androidx.room.Transaction
    suspend fun keepCloud(
        accountId: String,
        attemptId: String,
        cloudRevision: Long,
        expectedLocalConflict: String,
        expectedCloudConflict: String,
        archive: NativeExamAttemptConflictArchiveEntity,
        cloudAttempt: NativeExamAttemptEntity,
        updatedAt: Long,
    ): Boolean {
        require(archive.accountId == accountId && archive.attemptId == attemptId)
        require(cloudAttempt.accountId == accountId && cloudAttempt.attemptId == attemptId)
        require(archive.cloudServerRevision == cloudRevision)
        val local = activeAttempt(accountId) ?: return false
        if (local.attemptId != attemptId) return false
        // The coordinator captured the archive before entering this transaction.
        // Compare every persisted attempt field here so a concurrent answer/timer
        // save cannot be silently overwritten by the older archive snapshot.
        val archivedLocal = org.json.JSONObject(archive.localAttemptJson)
        if (archivedLocal.optString("userId") != accountId ||
            archivedLocal.optString("attemptId") != attemptId ||
            archivedLocal.optString("subject") != local.subject ||
            archivedLocal.optString("paperJson") != local.paperJson ||
            archivedLocal.optString("questionsJson") != local.questionsJson ||
            archivedLocal.optString("answersJson") != local.answersJson ||
            archivedLocal.optInt("secondsLeft") != local.secondsLeft ||
            archivedLocal.optBoolean("taking") != local.taking ||
            archivedLocal.optLong("savedAt") != local.savedAt ||
            archivedLocal.optLong("deadlineMillis") != local.deadlineMillis ||
            archivedLocal.optBoolean("submissionPending") != local.submissionPending ||
            archivedLocal.optInt("currentQuestionIndex") != local.currentQuestionIndex ||
            (if (archivedLocal.isNull("reportJson")) null else archivedLocal.optString("reportJson")) != local.reportJson
        ) return false
        val state = syncState(accountId, attemptId) ?: return false
        if (state.serverRevision != cloudRevision ||
            state.localConflictJson != expectedLocalConflict ||
            state.cloudConflictJson != expectedCloudConflict
        ) return false
        archiveLocalAttempt(archive)
        activateCloudAttempt(cloudAttempt)
        check(clearResolvedConflict(accountId, attemptId, cloudRevision, expectedLocalConflict, expectedCloudConflict, updatedAt) == 1) {
            "The exam conflict changed during resolution; no local work was discarded."
        }
        return true
    }
}

@androidx.room.Dao
interface NativeExamAttemptConflictArchiveDao {
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.ABORT)
    suspend fun insert(archive: NativeExamAttemptConflictArchiveEntity)

    @androidx.room.Query("SELECT * FROM exam_attempt_conflict_archive WHERE accountId = :accountId ORDER BY archivedAt DESC")
    suspend fun forAccount(accountId: String): List<NativeExamAttemptConflictArchiveEntity>

    @androidx.room.Query("SELECT * FROM exam_attempt_conflict_archive WHERE archiveId = :archiveId AND accountId = :accountId LIMIT 1")
    suspend fun get(accountId: String, archiveId: String): NativeExamAttemptConflictArchiveEntity?
}

@androidx.room.Dao
interface NativeExamAttemptRecoveryCopyDao {
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.ABORT)
    suspend fun insert(copy: NativeExamAttemptRecoveryCopyEntity)

    @androidx.room.Query("SELECT * FROM exam_attempt_recovery_copies WHERE accountId = :accountId ORDER BY recoveredAt DESC")
    suspend fun forAccount(accountId: String): List<NativeExamAttemptRecoveryCopyEntity>
}

@androidx.room.Dao
interface NativeExamHistoryDao {
    @androidx.room.Query("SELECT * FROM exam_attempt_history ORDER BY completedAt DESC LIMIT 30")
    suspend fun recent(): List<NativeExamHistoryEntity>
}

@androidx.room.Dao
interface NativePracticeAttemptDao {
    @androidx.room.Query("SELECT * FROM practice_attempts WHERE subjectId = :subjectId ORDER BY startedAt DESC, updatedAt DESC, attemptId DESC LIMIT 1")
    suspend fun latest(subjectId: String): NativePracticeAttemptEntity?
    @androidx.room.Query("SELECT * FROM practice_attempts WHERE subjectId = :subjectId ORDER BY startedAt DESC, updatedAt DESC, attemptId DESC LIMIT 20")
    suspend fun history(subjectId: String): List<NativePracticeAttemptEntity>
    @androidx.room.Query("SELECT * FROM practice_attempts ORDER BY updatedAt DESC LIMIT 40")
    suspend fun recentActivity(): List<NativePracticeAttemptEntity>
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun save(attempt: NativePracticeAttemptEntity)
}

@Database(
    entities = [NativeSubjectEntity::class, NativeLessonEntity::class, NativeLessonProgressEntity::class, NativePendingSyncEntity::class, NativeExamAttemptEntity::class, NativeExamAttemptSyncStateEntity::class, NativeExamAttemptConflictArchiveEntity::class, NativeExamAttemptRecoveryCopyEntity::class, NativeExamHistoryEntity::class, NativePracticeAttemptEntity::class],
    version = 14,
    exportSchema = false,
)
abstract class NativeDatabase : RoomDatabase() {
    abstract fun subjects(): NativeSubjectDao
    abstract fun lessons(): NativeLessonDao
    abstract fun progress(): NativeProgressDao
    abstract fun sync(): NativeSyncDao
    abstract fun examAttempts(): NativeExamAttemptDao
    abstract fun examAttemptSync(): NativeExamAttemptSyncDao
    abstract fun examAttemptConflictArchive(): NativeExamAttemptConflictArchiveDao
    abstract fun examAttemptRecoveryCopies(): NativeExamAttemptRecoveryCopyDao
    abstract fun examAttemptResolution(): NativeExamAttemptResolutionDao
    abstract fun examHistory(): NativeExamHistoryDao
    abstract fun practiceAttempts(): NativePracticeAttemptDao

    companion object {
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `lessons` (
                        `id` TEXT NOT NULL,
                        `subjectId` TEXT NOT NULL,
                        `topic` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `description` TEXT NOT NULL,
                        `difficulty` TEXT NOT NULL,
                        `blocksJson` TEXT NOT NULL,
                        `progress` REAL NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
            }
        }

        private val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE pending_sync ADD COLUMN accountId TEXT")
                db.execSQL("ALTER TABLE pending_sync ADD COLUMN operationId TEXT NOT NULL DEFAULT ''")
                db.execSQL("UPDATE pending_sync SET operationId = 'legacy-' || id WHERE operationId = ''")
            }
        }

        private val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS lesson_progress_new (
                        accountId TEXT NOT NULL,
                        lessonId TEXT NOT NULL,
                        subjectId TEXT NOT NULL,
                        progress REAL NOT NULL,
                        completed INTEGER NOT NULL,
                        updatedAt INTEGER NOT NULL,
                        PRIMARY KEY(accountId, lessonId)
                    )
                """.trimIndent())
                // Old progress has no recorded owner. Keep it isolated under an
                // explicit unassigned namespace rather than exposing it to any login.
                db.execSQL("""
                    INSERT INTO lesson_progress_new
                    (accountId, lessonId, subjectId, progress, completed, updatedAt)
                    SELECT '', lessonId, subjectId, progress, completed, updatedAt
                    FROM lesson_progress
                """.trimIndent())
                db.execSQL("DROP TABLE lesson_progress")
                db.execSQL("ALTER TABLE lesson_progress_new RENAME TO lesson_progress")
            }
        }

        private val MIGRATION_4_5 = object : Migration(4, 5) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS exam_attempts (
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
                        PRIMARY KEY(accountId)
                    )
                """.trimIndent())
            }
        }

        private val MIGRATION_5_6 = object : Migration(5, 6) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE exam_attempts ADD COLUMN submissionPending INTEGER NOT NULL DEFAULT 0")
            }
        }

        private val MIGRATION_6_7 = object : Migration(6, 7) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS practice_attempts (
                        attemptId TEXT NOT NULL,
                        subjectId TEXT NOT NULL,
                        questionsJson TEXT NOT NULL,
                        answersJson TEXT NOT NULL,
                        confirmedJson TEXT NOT NULL,
                        currentIndex INTEGER NOT NULL,
                        status TEXT NOT NULL,
                        startedAt INTEGER NOT NULL,
                        updatedAt INTEGER NOT NULL,
                        completedAt INTEGER,
                        PRIMARY KEY(attemptId)
                    )
                """.trimIndent())
                db.execSQL("CREATE INDEX IF NOT EXISTS index_practice_attempts_subjectId_startedAt ON practice_attempts(subjectId, startedAt)")
            }
        }

        private val MIGRATION_7_8 = object : Migration(7, 8) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE exam_attempts ADD COLUMN currentQuestionIndex INTEGER NOT NULL DEFAULT 0")
            }
        }

        private val MIGRATION_8_9 = object : Migration(8, 9) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE exam_attempts ADD COLUMN reportJson TEXT")
            }
        }

        internal val MIGRATION_10_11 = object : Migration(10, 11) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE lessons ADD COLUMN contentVersion TEXT NOT NULL DEFAULT ''")
                db.execSQL("ALTER TABLE lessons ADD COLUMN cachedAtEpochMillis INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE lesson_progress ADD COLUMN lastSectionId TEXT")
                db.execSQL("ALTER TABLE lesson_progress ADD COLUMN revision INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE lesson_progress ADD COLUMN syncPending INTEGER NOT NULL DEFAULT 0")
                db.execSQL("UPDATE lessons SET cachedAtEpochMillis = updatedAt WHERE cachedAtEpochMillis = 0")
            }
        }

        internal val MIGRATION_9_10 = object : Migration(9, 10) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS exam_attempt_history (
                        attemptId TEXT NOT NULL,
                        subject TEXT NOT NULL,
                        paperJson TEXT NOT NULL,
                        questionsJson TEXT NOT NULL,
                        answersJson TEXT NOT NULL,
                        reportJson TEXT NOT NULL,
                        completedAt INTEGER NOT NULL,
                        PRIMARY KEY(attemptId)
                    )
                """.trimIndent())
                db.execSQL("CREATE INDEX IF NOT EXISTS index_exam_attempt_history_completedAt ON exam_attempt_history(completedAt)")
            }
        }


        internal val MIGRATION_11_12 = object : Migration(11, 12) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS exam_attempt_sync_state (
                        accountId TEXT NOT NULL,
                        attemptId TEXT NOT NULL,
                        serverRevision INTEGER NOT NULL DEFAULT 0,
                        operationId TEXT,
                        baseServerRevision INTEGER,
                        pendingStatus TEXT,
                        pendingPayloadJson TEXT,
                        localConflictJson TEXT,
                        cloudConflictJson TEXT,
                        updatedAt INTEGER NOT NULL,
                        PRIMARY KEY(accountId, attemptId)
                    )
                """.trimIndent())
                db.execSQL("CREATE INDEX IF NOT EXISTS index_exam_attempt_sync_state_updatedAt ON exam_attempt_sync_state(updatedAt)")
            }
        }

        internal val MIGRATION_12_13 = object : Migration(12, 13) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS exam_attempt_conflict_archive (
                        archiveId TEXT NOT NULL,
                        accountId TEXT NOT NULL,
                        attemptId TEXT NOT NULL,
                        localAttemptJson TEXT NOT NULL,
                        cloudServerRevision INTEGER NOT NULL,
                        archivedAt INTEGER NOT NULL,
                        resolution TEXT NOT NULL,
                        PRIMARY KEY(archiveId)
                    )
                """.trimIndent())
                db.execSQL("CREATE INDEX IF NOT EXISTS index_exam_attempt_conflict_archive_accountId_attemptId_archivedAt ON exam_attempt_conflict_archive(accountId, attemptId, archivedAt)")
            }
        }

        internal val MIGRATION_13_14 = object : Migration(13, 14) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS exam_attempt_recovery_copies (
                        recoveryId TEXT NOT NULL,
                        accountId TEXT NOT NULL,
                        sourceArchiveId TEXT NOT NULL,
                        originalAttemptId TEXT NOT NULL,
                        recoveredAttemptId TEXT NOT NULL,
                        payloadJson TEXT NOT NULL,
                        recoveredAt INTEGER NOT NULL,
                        PRIMARY KEY(recoveryId)
                    )
                """.trimIndent())
                db.execSQL("CREATE INDEX IF NOT EXISTS index_exam_attempt_recovery_copies_accountId_recoveredAt ON exam_attempt_recovery_copies(accountId, recoveredAt)")
            }
        }

        private val instances = java.util.concurrent.ConcurrentHashMap<String, NativeDatabase>()
        @Volatile private var applicationContext: Context? = null

        /**
         * Subjects and lessons are stored in tables without an account column.
         * A database file per authenticated learner therefore provides the
         * isolation boundary without risking cross-account cache disclosure.
         * The legacy shared database is left untouched rather than guessing
         * which learner owns its historical rows.
         */
        internal fun accountStorageKey(accountId: String): String {
            require(accountId.isNotBlank()) { "A learner account is required for local storage." }
            val digest = java.security.MessageDigest.getInstance("SHA-256")
                .digest(accountId.toByteArray(Charsets.UTF_8))
            return digest.joinToString("") { byte ->
                (byte.toInt() and 0xff).toString(16).padStart(2, '0')
            }
        }

        internal fun databaseName(accountId: String): String =
            "shadecode_student_${accountStorageKey(accountId)}.db"

        fun get(context: Context, accountId: String): NativeDatabase {
            require(accountId.isNotBlank()) { "A learner account is required for local storage." }
            val app = context.applicationContext
            applicationContext = app
            val name = databaseName(accountId)
            return instances.computeIfAbsent(name) {
                Room.databaseBuilder(app, NativeDatabase::class.java, name)
                    // Version 1 already contains subjects, lesson_progress and pending_sync.
                    // Add the lesson cache without wiping offline progress or queued work.
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6, MIGRATION_6_7, MIGRATION_7_8, MIGRATION_8_9, MIGRATION_9_10, MIGRATION_10_11, MIGRATION_11_12, MIGRATION_12_13, MIGRATION_13_14)
                    .build()
            }
        }

        fun appContext(): Context = requireNotNull(applicationContext) { "Native database has not been initialized." }
    }
}
