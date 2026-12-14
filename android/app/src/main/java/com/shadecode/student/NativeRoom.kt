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

@Entity(tableName = "native_workspaces")
data class NativeWorkspaceEntity(
    @PrimaryKey val workspaceId: String,
    val label: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(
    tableName = "native_workspace_records",
    primaryKeys = ["workspaceId", "recordId"],
    indices = [
        Index(value = ["workspaceId", "entity"]),
        Index(value = ["workspaceId", "updatedAt"]),
    ],
)
data class NativeWorkspaceRecordEntity(
    val workspaceId: String,
    val recordId: String,
    val entity: String,
    val payloadJson: String,
    val updatedAt: Long = System.currentTimeMillis(),
    val schemaVersion: Int = 1,
)

@androidx.room.Dao
interface NativeWorkspaceDao {
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.IGNORE)
    suspend fun insertWorkspace(workspace: NativeWorkspaceEntity): Long

    @androidx.room.Query("SELECT * FROM native_workspaces WHERE workspaceId = :workspaceId LIMIT 1")
    suspend fun getWorkspace(workspaceId: String): NativeWorkspaceEntity?

    @androidx.room.Query("SELECT * FROM native_workspaces ORDER BY updatedAt DESC")
    suspend fun allWorkspaces(): List<NativeWorkspaceEntity>

    @androidx.room.Update
    suspend fun updateWorkspace(workspace: NativeWorkspaceEntity)

    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun putRecord(record: NativeWorkspaceRecordEntity)

    @androidx.room.Query("SELECT * FROM native_workspace_records WHERE workspaceId = :workspaceId AND recordId = :recordId LIMIT 1")
    suspend fun getRecord(workspaceId: String, recordId: String): NativeWorkspaceRecordEntity?

    @androidx.room.Query("SELECT * FROM native_workspace_records WHERE workspaceId = :workspaceId ORDER BY updatedAt DESC")
    suspend fun records(workspaceId: String): List<NativeWorkspaceRecordEntity>

    @androidx.room.Query("SELECT COUNT(*) FROM native_workspace_records WHERE workspaceId = :workspaceId")
    suspend fun recordCount(workspaceId: String): Int
}

@androidx.room.Dao
interface NativeSubjectDao {
    @androidx.room.Query("SELECT * FROM subjects ORDER BY name COLLATE NOCASE")
    suspend fun all(): List<NativeSubjectEntity>
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun replaceAll(subjects: List<NativeSubjectEntity>)
    @androidx.room.Query("DELETE FROM subjects")
    suspend fun clear()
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
}

@androidx.room.Dao
interface NativeProgressDao {
    @androidx.room.Query("SELECT * FROM lesson_progress WHERE accountId = :accountId AND lessonId = :lessonId LIMIT 1")
    suspend fun get(accountId: String, lessonId: String): NativeLessonProgressEntity?
    @androidx.room.Insert(onConflict = androidx.room.OnConflictStrategy.REPLACE)
    suspend fun save(progress: NativeLessonProgressEntity)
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
    @androidx.room.Query("DELETE FROM exam_attempts WHERE accountId = :accountId")
    suspend fun clear(accountId: String)
}

@Database(
    entities = [NativeSubjectEntity::class, NativeLessonEntity::class, NativeLessonProgressEntity::class, NativePendingSyncEntity::class, NativeExamAttemptEntity::class, NativeWorkspaceEntity::class, NativeWorkspaceRecordEntity::class],
    version = 7,
    exportSchema = false,
)
abstract class NativeDatabase : RoomDatabase() {
    abstract fun subjects(): NativeSubjectDao
    abstract fun lessons(): NativeLessonDao
    abstract fun progress(): NativeProgressDao
    abstract fun sync(): NativeSyncDao
    abstract fun examAttempts(): NativeExamAttemptDao
    abstract fun workspaces(): NativeWorkspaceDao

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
                    CREATE TABLE IF NOT EXISTS native_workspaces (
                        workspaceId TEXT NOT NULL,
                        label TEXT NOT NULL,
                        createdAt INTEGER NOT NULL,
                        updatedAt INTEGER NOT NULL,
                        PRIMARY KEY(workspaceId)
                    )
                """.trimIndent())
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS native_workspace_records (
                        workspaceId TEXT NOT NULL,
                        recordId TEXT NOT NULL,
                        entity TEXT NOT NULL,
                        payloadJson TEXT NOT NULL,
                        updatedAt INTEGER NOT NULL,
                        schemaVersion INTEGER NOT NULL,
                        PRIMARY KEY(workspaceId, recordId)
                    )
                """.trimIndent())
                db.execSQL("CREATE INDEX IF NOT EXISTS index_native_workspace_records_workspaceId_entity ON native_workspace_records(workspaceId, entity)")
                db.execSQL("CREATE INDEX IF NOT EXISTS index_native_workspace_records_workspaceId_updatedAt ON native_workspace_records(workspaceId, updatedAt)")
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

        internal fun workspaceDatabaseName(workspaceId: String): String {
            require(NativeWorkspaceIdentity.isValid(workspaceId)) { "A valid local workspace is required." }
            return "shadecode_workspace_${accountStorageKey(workspaceId)}.db"
        }

        private fun openDatabase(app: Context, name: String): NativeDatabase =
            instances.computeIfAbsent(name) {
                Room.databaseBuilder(app, NativeDatabase::class.java, name)
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6, MIGRATION_6_7)
                    .build()
            }

        fun getForWorkspace(context: Context, workspaceId: String): NativeDatabase {
            require(NativeWorkspaceIdentity.isValid(workspaceId)) { "A valid local workspace is required." }
            val app = context.applicationContext
            applicationContext = app
            return openDatabase(app, workspaceDatabaseName(workspaceId))
        }

        fun get(context: Context, accountId: String): NativeDatabase {
            require(accountId.isNotBlank()) { "A learner account is required for local storage." }
            val app = context.applicationContext
            applicationContext = app
            val name = databaseName(accountId)
            return openDatabase(app, name)
        }

        fun appContext(): Context = requireNotNull(applicationContext) { "Native database has not been initialized." }
    }
}
