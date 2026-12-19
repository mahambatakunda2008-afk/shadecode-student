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
    @androidx.room.ColumnInfo(defaultValue = "0") val teacherTutorialVersion: Int = 0,
)

@Entity(tableName = "lesson_progress", primaryKeys = ["accountId", "lessonId"])
data class NativeLessonProgressEntity(
    val accountId: String,
    val lessonId: String,
    val subjectId: String,
    val progress: Float,
    val completed: Boolean,
    val updatedAt: Long = System.currentTimeMillis(),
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
    @androidx.room.Query("SELECT * FROM lessons WHERE subjectId = :subjectId AND id NOT LIKE 'local:teacher-tutorial:%' ORDER BY updatedAt DESC")
    suspend fun forSubject(subjectId: String): List<NativeLessonEntity>
    @androidx.room.Query("SELECT * FROM lessons WHERE id NOT LIKE 'local:teacher-tutorial:%' ORDER BY updatedAt DESC")
    suspend fun all(): List<NativeLessonEntity>
    @androidx.room.Query("SELECT * FROM lessons WHERE subjectId = :subjectId AND id LIKE 'local:teacher-tutorial:%' ORDER BY updatedAt DESC")
    suspend fun teacherTutorialsForSubject(subjectId: String): List<NativeLessonEntity>
    @androidx.room.Query("SELECT * FROM lessons WHERE id = :id AND id LIKE 'local:teacher-tutorial:%' LIMIT 1")
    suspend fun teacherTutorialById(id: String): NativeLessonEntity?
    @androidx.room.Query("SELECT * FROM lessons WHERE subjectId = :subjectId AND topic = :topic AND id NOT LIKE 'local:teacher-tutorial:%' ORDER BY updatedAt DESC")
    suspend fun forTopic(subjectId: String, topic: String): List<NativeLessonEntity>
    @androidx.room.Query("DELETE FROM lessons WHERE subjectId = :subjectId AND topic = :topic AND id NOT LIKE 'local:%'")
    suspend fun clearRemoteTopic(subjectId: String, topic: String)
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun replaceAll(lessons: List<NativeLessonEntity>)
    @androidx.room.Query("DELETE FROM lessons WHERE subjectId = :subjectId AND id NOT LIKE 'local:%'")
    suspend fun clearSubject(subjectId: String)

    @androidx.room.Transaction
    suspend fun replaceRemoteSubject(subjectId: String, lessons: List<NativeLessonEntity>) {
        clearSubject(subjectId)
        if (lessons.isNotEmpty()) replaceAll(lessons)
    }

    @androidx.room.Transaction
    suspend fun replaceRemoteTopic(subjectId: String, topic: String, lessons: List<NativeLessonEntity>) {
        clearRemoteTopic(subjectId, topic)
        if (lessons.isNotEmpty()) replaceAll(lessons)
    }

    @androidx.room.Query("SELECT * FROM lesson_pack_checkpoints WHERE packKey = :packKey LIMIT 1")
    suspend fun packCheckpoint(packKey: String): NativeLessonPackCheckpointEntity?
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun saveTransferMetric(metric: NativeLessonTransferMetricEntity)
    @androidx.room.Query("SELECT * FROM lesson_transfer_metrics ORDER BY completedAt DESC LIMIT :limit")
    suspend fun recentTransferMetrics(limit: Int = 50): List<NativeLessonTransferMetricEntity>
    @androidx.room.Query("SELECT * FROM lesson_transfer_metrics WHERE subjectId = :subjectId AND revision = :revision ORDER BY completedAt DESC LIMIT :limit")
    suspend fun transferMetricsForRevision(subjectId: String, revision: Long, limit: Int = 100): List<NativeLessonTransferMetricEntity>
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun savePackCheckpoint(checkpoint: NativeLessonPackCheckpointEntity)
    @androidx.room.Query("DELETE FROM lesson_pack_checkpoints WHERE packKey = :packKey")
    suspend fun deletePackCheckpoint(packKey: String)
    @androidx.room.Query("SELECT * FROM lesson_pack_staging WHERE packKey = :packKey ORDER BY pageIndex ASC, id ASC")
    suspend fun stagedPackLessons(packKey: String): List<NativeLessonPackStagingEntity>
    @androidx.room.Query("SELECT * FROM lesson_pack_staging WHERE packKey = :packKey AND pageIndex = :pageIndex ORDER BY id ASC")
    suspend fun stagedPackLessonsForPage(packKey: String, pageIndex: Int): List<NativeLessonPackStagingEntity>
    @androidx.room.Query("SELECT * FROM lesson_pack_page_digests WHERE packKey = :packKey ORDER BY pageIndex ASC")
    suspend fun stagedPackPageDigests(packKey: String): List<NativeLessonPackPageDigestEntity>
    @androidx.room.Query("SELECT COUNT(*) FROM lesson_pack_staging WHERE packKey = :packKey")
    suspend fun stagedPackLessonCount(packKey: String): Long
    @androidx.room.Query("SELECT COUNT(*) FROM lesson_pack_staging WHERE packKey = :packKey AND (pageIndex < 0 OR pageIndex >= :pageCount)")
    suspend fun stagedPackRowsOutsidePages(packKey: String, pageCount: Int): Long
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun stagePackLessons(lessons: List<NativeLessonPackStagingEntity>)
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun savePackPageDigest(page: NativeLessonPackPageDigestEntity)

    suspend fun verifyPackStagingIntegrity(packKey: String, expectedCount: Long, expectedPageCount: Int, expectedDigest: String): Boolean {
        if (stagedPackLessonCount(packKey) != expectedCount) return false
        if (stagedPackRowsOutsidePages(packKey, expectedPageCount) != 0L) return false
        val pages = stagedPackPageDigests(packKey)
        if (pages.size != expectedPageCount) return false
        var total = 0L
        var chain = NATIVE_EMPTY_LESSON_STAGING_DIGEST
        pages.forEachIndexed { index, page ->
            if (page.pageIndex != index || page.lessonCount <= 0L) return false
            val lessons = stagedPackLessonsForPage(packKey, index).map { it.toLesson() }
            if (lessons.size.toLong() != page.lessonCount || nativeLessonStagingDigest(lessons) != page.digest) return false
            total += page.lessonCount
            chain = nativeLessonStagingPageChainDigest(chain, index, page.lessonCount, page.digest)
        }
        return total == expectedCount && chain == expectedDigest
    }

    @androidx.room.Query("DELETE FROM lesson_pack_staging WHERE packKey = :packKey")
    suspend fun clearStagedPackRows(packKey: String)
    @androidx.room.Query("DELETE FROM lesson_pack_page_digests WHERE packKey = :packKey")
    suspend fun clearStagedPackPageDigests(packKey: String)
    suspend fun clearStagedPack(packKey: String) {
        clearStagedPackRows(packKey)
        clearStagedPackPageDigests(packKey)
    }

    /** Page rows, cursor and page digest are committed together. */
    @androidx.room.Transaction
    suspend fun persistPackPage(packKey: String, checkpoint: NativeLessonPackCheckpointEntity, lessons: List<NativeLessonEntity>) {
        val previous = packCheckpoint(packKey)
        val previousScanned = previous?.scannedRows ?: 0L
        require(checkpoint.subjectId.isNotBlank() && checkpoint.topic.isNotBlank() && checkpoint.revision >= 0L) {
            "The lesson pack checkpoint metadata is invalid."
        }
        require(nativeLessonPackCursorIsValid(checkpoint.scannedRows, checkpoint.cursorUpdatedAt, checkpoint.cursorId)) {
            "The lesson pack checkpoint cursor is invalid."
        }
        require(previous == null || (
            previous.subjectId == checkpoint.subjectId && previous.topic == checkpoint.topic &&
                previous.revision == checkpoint.revision && checkpoint.scannedRows >= previous.scannedRows &&
                checkpoint.responseBodyBytes >= previous.responseBodyBytes
        )) { "The lesson pack checkpoint changed during transfer." }
        if (checkpoint.scannedRows > previousScanned) {
            require(nativeLessonPackCursorAdvances(previous?.cursorUpdatedAt, previous?.cursorId, checkpoint.cursorUpdatedAt, checkpoint.cursorId)) {
                "The lesson pack keyset cursor did not advance."
            }
        } else {
            require(checkpoint.cursorUpdatedAt == previous?.cursorUpdatedAt && checkpoint.cursorId == previous?.cursorId) {
                "The lesson pack cursor changed without a row advance."
            }
        }
        require(checkpoint.scannedRows - previousScanned == lessons.size.toLong()) {
            "The lesson page row count does not match its cursor advance."
        }
        val pageIndex = previous?.stagedPageCount ?: 0
        val previousCount = previous?.stagedLessonCount ?: 0L
        var chain = previous?.stagingDigest ?: NATIVE_EMPTY_LESSON_STAGING_DIGEST
        var pageCount = pageIndex
        if (lessons.isNotEmpty()) {
            val pageDigest = nativeLessonStagingDigest(lessons)
            stagePackLessons(lessons.map { NativeLessonPackStagingEntity.fromLesson(packKey, pageIndex, it) })
            savePackPageDigest(NativeLessonPackPageDigestEntity(packKey, pageIndex, lessons.size.toLong(), pageDigest))
            chain = nativeLessonStagingPageChainDigest(chain, pageIndex, lessons.size.toLong(), pageDigest)
            pageCount += 1
        }
        savePackCheckpoint(checkpoint.copy(
            stagedLessonCount = previousCount + lessons.size.toLong(),
            stagedPageCount = pageCount,
            stagingDigest = chain,
        ))
    }

    @androidx.room.Transaction
    suspend fun resetPackTransfer(packKey: String) {
        clearStagedPack(packKey)
        deletePackCheckpoint(packKey)
    }

    /** Verify every page, then publish bounded batches inside the same transaction. */
    @androidx.room.Transaction
    suspend fun publishStagedPack(packKey: String, subjectId: String, topic: String) {
        val checkpoint = packCheckpoint(packKey) ?: error("The staged topic pack has no checkpoint.")
        require(verifyPackStagingIntegrity(packKey, checkpoint.stagedLessonCount, checkpoint.stagedPageCount, checkpoint.stagingDigest)) {
            "The staged topic pack failed its integrity check."
        }
        require(checkpoint.stagedLessonCount > 0L) { "The staged topic pack is empty." }
        require(checkpoint.scannedRows == checkpoint.stagedLessonCount) { "The staged topic pack row count does not match its cursor." }
        clearRemoteTopic(subjectId, topic)
        for (index in 0 until checkpoint.stagedPageCount) {
            val page = stagedPackLessonsForPage(packKey, index).map { it.toLesson() }
            require(page.all { it.subjectId == subjectId && it.topic == topic && nativeLessonHasReadableContent(it.blocksJson) }) {
                "The staged topic pack failed content validation."
            }
            if (page.isNotEmpty()) replaceAll(page)
        }
        saveTransferMetric(
            NativeLessonTransferMetricEntity(
                subjectId = subjectId,
                topic = topic,
                transferKind = "topic_pack",
                revision = checkpoint.revision,
                responseBodyBytes = checkpoint.responseBodyBytes,
                lessonCount = checkpoint.stagedLessonCount,
            ),
        )
        clearStagedPack(packKey)
        deletePackCheckpoint(packKey)
    }

    @androidx.room.Query("DELETE FROM lesson_sync_state WHERE subjectId = :subjectId")
    suspend fun clearLessonSyncState(subjectId: String)
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun saveLessonSyncState(state: NativeLessonSyncStateEntity)

    @androidx.room.Transaction
    suspend fun publishStagedSubject(packKey: String, subjectId: String, revision: Long) {
        val checkpoint = packCheckpoint(packKey) ?: error("The staged subject snapshot has no checkpoint.")
        require(checkpoint.subjectId == subjectId && checkpoint.revision == revision) {
            "The staged subject snapshot checkpoint does not match the requested revision."
        }
        require(verifyPackStagingIntegrity(packKey, checkpoint.stagedLessonCount, checkpoint.stagedPageCount, checkpoint.stagingDigest)) {
            "The staged subject snapshot failed its integrity check."
        }
        require(checkpoint.scannedRows == checkpoint.stagedLessonCount) {
            "The staged subject snapshot row count does not match its cursor."
        }
        clearSubject(subjectId)
        for (index in 0 until checkpoint.stagedPageCount) {
            val page = stagedPackLessonsForPage(packKey, index).map { it.toLesson() }
            require(page.all { it.subjectId == subjectId && nativeLessonHasReadableContent(it.blocksJson) }) {
                "The staged subject snapshot failed content validation."
            }
            if (page.isNotEmpty()) replaceAll(page)
        }
        saveLessonSyncState(NativeLessonSyncStateEntity(subjectId, revision))
        saveTransferMetric(
            NativeLessonTransferMetricEntity(
                subjectId = subjectId,
                topic = "",
                transferKind = "subject_snapshot",
                revision = checkpoint.revision,
                responseBodyBytes = checkpoint.responseBodyBytes,
                lessonCount = checkpoint.stagedLessonCount,
            ),
        )
        clearStagedPack(packKey)
        deletePackCheckpoint(packKey)
    }
}

@Entity(tableName = "lesson_sync_state")
data class NativeLessonSyncStateEntity(
    @PrimaryKey val subjectId: String,
    val revision: Long,
)

@Entity(tableName = "lesson_pack_checkpoints")
data class NativeLessonPackCheckpointEntity(
    @PrimaryKey val packKey: String,
    val subjectId: String,
    val topic: String,
    val revision: Long,
    val scannedRows: Long,
    val cursorUpdatedAt: String?,
    val cursorId: String?,
    val updatedAt: Long = System.currentTimeMillis(),
    @androidx.room.ColumnInfo(defaultValue = "0") val stagedLessonCount: Long = 0L,
    @androidx.room.ColumnInfo(defaultValue = "''") val stagingDigest: String = NATIVE_EMPTY_LESSON_STAGING_DIGEST,
    @androidx.room.ColumnInfo(defaultValue = "0") val stagedPageCount: Int = 0,
    @androidx.room.ColumnInfo(defaultValue = "0") val responseBodyBytes: Long = 0L,
)

@Entity(tableName = "lesson_transfer_metrics", indices = [Index(value = ["subjectId", "completedAt"])])
data class NativeLessonTransferMetricEntity(
    @PrimaryKey val transferId: String = UUID.randomUUID().toString(),
    val subjectId: String,
    val topic: String,
    val transferKind: String,
    @androidx.room.ColumnInfo(defaultValue = "0") val revision: Long = 0L,
    val responseBodyBytes: Long,
    val lessonCount: Long,
    val completedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "lesson_pack_page_digests", primaryKeys = ["packKey", "pageIndex"])
data class NativeLessonPackPageDigestEntity(
    val packKey: String,
    val pageIndex: Int,
    val lessonCount: Long,
    val digest: String,
)

@Entity(
    tableName = "lesson_pack_staging",
    primaryKeys = ["packKey", "id"],
    indices = [Index(value = ["packKey", "pageIndex"])],
)
data class NativeLessonPackStagingEntity(
    val packKey: String,
    @androidx.room.ColumnInfo(defaultValue = "-1") val pageIndex: Int,
    val id: String,
    val subjectId: String,
    val topic: String,
    val title: String,
    val description: String,
    val difficulty: String,
    val blocksJson: String,
    val progress: Float,
    val updatedAt: Long,
    @androidx.room.ColumnInfo(defaultValue = "0") val teacherTutorialVersion: Int = 0,
) {
    fun toLesson() = NativeLessonEntity(
        id = id, subjectId = subjectId, topic = topic, title = title,
        description = description, difficulty = difficulty, blocksJson = blocksJson,
        progress = progress, updatedAt = updatedAt, teacherTutorialVersion = teacherTutorialVersion,
    )

    companion object {
        fun fromLesson(packKey: String, pageIndex: Int, lesson: NativeLessonEntity) = NativeLessonPackStagingEntity(
            packKey = packKey, pageIndex = pageIndex, id = lesson.id, subjectId = lesson.subjectId,
            topic = lesson.topic,
            title = lesson.title, description = lesson.description, difficulty = lesson.difficulty,
            blocksJson = lesson.blocksJson, progress = lesson.progress, updatedAt = lesson.updatedAt,
            teacherTutorialVersion = lesson.teacherTutorialVersion,
        )
    }
}

@androidx.room.Dao
interface NativeLessonSyncDao {
    @androidx.room.Query("SELECT * FROM lesson_sync_state WHERE subjectId = :subjectId LIMIT 1")
    suspend fun state(subjectId: String): NativeLessonSyncStateEntity?

    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun saveState(state: NativeLessonSyncStateEntity)

    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun upsertLessons(lessons: List<NativeLessonEntity>)

    @androidx.room.Query("DELETE FROM lessons WHERE subjectId = :subjectId AND id IN (:lessonIds) AND id NOT LIKE 'local:%'")
    suspend fun deleteRemoteIds(subjectId: String, lessonIds: List<String>)

    @androidx.room.Query("DELETE FROM lessons WHERE subjectId = :subjectId AND id NOT LIKE 'local:%'")
    suspend fun clearRemoteSubject(subjectId: String)

    @androidx.room.Transaction
    suspend fun replaceSnapshot(subjectId: String, lessons: List<NativeLessonEntity>, revision: Long) {
        clearRemoteSubject(subjectId)
        if (lessons.isNotEmpty()) upsertLessons(lessons)
        saveState(NativeLessonSyncStateEntity(subjectId, revision))
    }

    @androidx.room.Transaction
    suspend fun applyDelta(subjectId: String, lessons: List<NativeLessonEntity>, deletedIds: List<String>, revision: Long) {
        if (lessons.isNotEmpty()) upsertLessons(lessons)
        if (deletedIds.isNotEmpty()) deleteRemoteIds(subjectId, deletedIds)
        saveState(NativeLessonSyncStateEntity(subjectId, revision))
    }
}

@androidx.room.Dao
interface NativeProgressDao {
    @androidx.room.Query("SELECT * FROM lesson_progress WHERE accountId = :accountId AND lessonId = :lessonId LIMIT 1")
    suspend fun get(accountId: String, lessonId: String): NativeLessonProgressEntity?
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun save(progress: NativeLessonProgressEntity)
    @androidx.room.Query("SELECT * FROM lesson_progress WHERE accountId = :accountId ORDER BY updatedAt DESC")
    suspend fun allForAccount(accountId: String): List<NativeLessonProgressEntity>
}

@androidx.room.Dao
interface NativeSyncDao {
    @androidx.room.Query("SELECT * FROM pending_sync WHERE accountId = :accountId ORDER BY createdAt ASC, id ASC")
    suspend fun pendingForAccount(accountId: String): List<NativePendingSyncEntity>
    @androidx.room.Insert
    suspend fun enqueue(item: NativePendingSyncEntity)
    @androidx.room.Delete
    suspend fun delete(item: NativePendingSyncEntity)
}

@androidx.room.Dao
interface NativeExamAttemptDao {
    @androidx.room.Query("SELECT * FROM exam_attempts WHERE accountId = :accountId LIMIT 1")
    suspend fun get(accountId: String): NativeExamAttemptEntity?
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun save(attempt: NativeExamAttemptEntity)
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
    entities = [NativeSubjectEntity::class, NativeLessonEntity::class, NativeLessonSyncStateEntity::class, NativeLessonPackCheckpointEntity::class, NativeLessonPackStagingEntity::class, NativeLessonPackPageDigestEntity::class, NativeLessonTransferMetricEntity::class, NativeLessonProgressEntity::class, NativePendingSyncEntity::class, NativeExamAttemptEntity::class, NativeExamHistoryEntity::class, NativePracticeAttemptEntity::class],
    version = 18,
    exportSchema = false,
)
abstract class NativeDatabase : RoomDatabase() {
    abstract fun subjects(): NativeSubjectDao
    abstract fun lessons(): NativeLessonDao
    abstract fun lessonSync(): NativeLessonSyncDao
    abstract fun progress(): NativeProgressDao
    abstract fun sync(): NativeSyncDao
    abstract fun examAttempts(): NativeExamAttemptDao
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

        internal val MIGRATION_10_11 = object : Migration(10, 11) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS lesson_sync_state (
                        subjectId TEXT NOT NULL,
                        revision INTEGER NOT NULL,
                        PRIMARY KEY(subjectId)
                    )
                """.trimIndent())
            }
        }

        internal val MIGRATION_11_12 = object : Migration(11, 12) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE lessons ADD COLUMN teacherTutorialVersion INTEGER NOT NULL DEFAULT 0")
            }
        }

        internal val MIGRATION_13_14 = object : Migration(13, 14) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE lesson_pack_checkpoints ADD COLUMN stagedLessonCount INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE lesson_pack_checkpoints ADD COLUMN stagingDigest TEXT NOT NULL DEFAULT ''")
            }
        }

        internal val MIGRATION_17_18 = object : Migration(17, 18) {
            override fun migrate(db: SupportSQLiteDatabase) {
                // Legacy observations have no revision pairing and stay non-comparable.
                db.execSQL("ALTER TABLE lesson_transfer_metrics ADD COLUMN revision INTEGER NOT NULL DEFAULT 0")
            }
        }

        internal val MIGRATION_16_17 = object : Migration(16, 17) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS lesson_transfer_metrics (
                        transferId TEXT NOT NULL PRIMARY KEY,
                        subjectId TEXT NOT NULL,
                        topic TEXT NOT NULL,
                        transferKind TEXT NOT NULL,
                        responseBodyBytes INTEGER NOT NULL,
                        lessonCount INTEGER NOT NULL,
                        completedAt INTEGER NOT NULL
                    )
                """.trimIndent())
                db.execSQL("CREATE INDEX IF NOT EXISTS index_lesson_transfer_metrics_subjectId_completedAt ON lesson_transfer_metrics(subjectId, completedAt)")
            }
        }

        internal val MIGRATION_15_16 = object : Migration(15, 16) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE lesson_pack_checkpoints ADD COLUMN responseBodyBytes INTEGER NOT NULL DEFAULT 0")
            }
        }

        internal val MIGRATION_14_15 = object : Migration(14, 15) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE lesson_pack_checkpoints ADD COLUMN stagedPageCount INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE lesson_pack_staging ADD COLUMN pageIndex INTEGER NOT NULL DEFAULT -1")
                db.execSQL("CREATE INDEX IF NOT EXISTS index_lesson_pack_staging_packKey_pageIndex ON lesson_pack_staging(packKey, pageIndex)")
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS lesson_pack_page_digests (
                        packKey TEXT NOT NULL,
                        pageIndex INTEGER NOT NULL,
                        lessonCount INTEGER NOT NULL,
                        digest TEXT NOT NULL,
                        PRIMARY KEY(packKey, pageIndex)
                    )
                """.trimIndent())
            }
        }

        internal val MIGRATION_12_13 = object : Migration(12, 13) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS lesson_pack_checkpoints (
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
                    CREATE TABLE IF NOT EXISTS lesson_pack_staging (
                        packKey TEXT NOT NULL,
                        id TEXT NOT NULL,
                        subjectId TEXT NOT NULL,
                        topic TEXT NOT NULL,
                        title TEXT NOT NULL,
                        description TEXT NOT NULL,
                        difficulty TEXT NOT NULL,
                        blocksJson TEXT NOT NULL,
                        progress REAL NOT NULL,
                        updatedAt INTEGER NOT NULL,
                        teacherTutorialVersion INTEGER NOT NULL DEFAULT 0,
                        PRIMARY KEY(packKey, id)
                    )
                """.trimIndent())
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

        /** Close and evict one account database so a later worker/process lifecycle can reopen it cleanly. */
        internal fun closeAccount(accountId: String) {
            require(accountId.isNotBlank()) { "A learner account is required for local storage." }
            instances.remove(databaseName(accountId))?.close()
        }

        fun get(context: Context, accountId: String): NativeDatabase {
            require(accountId.isNotBlank()) { "A learner account is required for local storage." }
            val app = context.applicationContext
            applicationContext = app
            val name = databaseName(accountId)
            return instances.computeIfAbsent(name) {
                Room.databaseBuilder(app, NativeDatabase::class.java, name)
                    // Version 1 already contains subjects, lesson_progress and pending_sync.
                    // Add the lesson cache without wiping offline progress or queued work.
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6, MIGRATION_6_7, MIGRATION_7_8, MIGRATION_8_9, MIGRATION_9_10, MIGRATION_10_11, MIGRATION_11_12, MIGRATION_12_13, MIGRATION_13_14, MIGRATION_14_15, MIGRATION_15_16, MIGRATION_16_17, MIGRATION_17_18)
                    .build()
            }
        }

        fun appContext(): Context = requireNotNull(applicationContext) { "Native database has not been initialized." }
    }
}
