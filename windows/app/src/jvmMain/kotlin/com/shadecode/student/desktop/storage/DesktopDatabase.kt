package com.shadecode.student.desktop.storage

import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.sql.Connection
import java.sql.DriverManager
import java.sql.ResultSet

/**
 * Windows/JVM persistence adapter. Each learner receives a separate SQLite file
 * beneath the current Windows user's application-data directory.
 *
 * Student progress and its sync intent are committed in one SQLite transaction.
 */
class DesktopDatabase private constructor(
    private val connection: Connection,
    private val accountId: String,
) : AutoCloseable {

    @Synchronized
    fun saveSubject(subject: DesktopSubject) {
        connection.prepareStatement(
            """
            INSERT INTO subjects(id, name, normalized_name, updated_at) VALUES(?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name,
                normalized_name=excluded.normalized_name, updated_at=excluded.updated_at
            """.trimIndent(),
        ).use { s ->
            s.setString(1, subject.id); s.setString(2, subject.name)
            s.setString(3, subject.normalizedName); s.setLong(4, subject.updatedAt)
            s.executeUpdate()
        }
    }

    /** Replace the server's authoritative subject snapshot for this learner. */
    @Synchronized
    fun replaceSubjectsSnapshot(subjects: List<DesktopSubject>) {
        connection.autoCommit = false
        try {
            connection.createStatement().use { it.executeUpdate("DELETE FROM subjects") }
            subjects.forEach { saveSubject(it) }
            connection.commit()
        } catch (error: Throwable) {
            connection.rollback()
            throw error
        } finally {
            connection.autoCommit = true
        }
    }

    @Synchronized
    fun subjects(): List<DesktopSubject> =
        connection.prepareStatement("SELECT id, name, normalized_name, updated_at FROM subjects ORDER BY name COLLATE NOCASE").use { s ->
            s.executeQuery().use { r -> buildList { while (r.next()) add(r.toSubject()) } }
        }

    @Synchronized
    fun saveLesson(lesson: DesktopLesson) {
        connection.prepareStatement(
            """
            INSERT INTO lessons(id, subject_id, topic, title, description, difficulty, blocks_json, progress, updated_at)
            VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET subject_id=excluded.subject_id, topic=excluded.topic,
                title=excluded.title, description=excluded.description, difficulty=excluded.difficulty,
                blocks_json=excluded.blocks_json, progress=excluded.progress, updated_at=excluded.updated_at
            """.trimIndent(),
        ).use { s ->
            s.setString(1, lesson.id); s.setString(2, lesson.subjectId); s.setString(3, lesson.topic)
            s.setString(4, lesson.title); s.setString(5, lesson.description); s.setString(6, lesson.difficulty)
            s.setString(7, lesson.blocksJson); s.setFloat(8, lesson.progress); s.setLong(9, lesson.updatedAt)
            s.executeUpdate()
        }
    }

    /** Refresh remote lessons without touching learner progress or local-only lessons. */
    @Synchronized
    fun replaceRemoteLessonsForSubject(subjectId: String, lessons: List<DesktopLesson>) {
        connection.autoCommit = false
        try {
            connection.prepareStatement("DELETE FROM lessons WHERE subject_id=? AND id NOT LIKE 'local:%'").use { statement ->
                statement.setString(1, subjectId)
                statement.executeUpdate()
            }
            lessons.forEach { saveLesson(it) }
            connection.commit()
        } catch (error: Throwable) {
            connection.rollback()
            throw error
        } finally {
            connection.autoCommit = true
        }
    }

    @Synchronized
    fun lessonsForSubject(subjectId: String): List<DesktopLesson> =
        connection.prepareStatement(
            """
            SELECT id, subject_id, topic, title, description, difficulty, blocks_json, progress, updated_at
            FROM lessons WHERE subject_id=? ORDER BY updated_at DESC
            """.trimIndent(),
        ).use { s ->
            s.setString(1, subjectId)
            s.executeQuery().use { r -> buildList { while (r.next()) add(r.toLesson()) } }
        }

    /** A local progress write and its durable sync intent succeed or fail together. */
    @Synchronized
    fun saveProgressAndEnqueue(progress: DesktopLessonProgress, operation: PendingSyncOperation) {
        require(progress.accountId == accountId) { "Progress belongs to a different learner." }
        require(operation.accountId == accountId) { "Sync operation belongs to a different learner." }
        connection.autoCommit = false
        try {
            connection.prepareStatement(
                """
                INSERT INTO lesson_progress(account_id, lesson_id, subject_id, progress, completed, updated_at)
                VALUES(?, ?, ?, ?, ?, ?)
                ON CONFLICT(account_id, lesson_id) DO UPDATE SET subject_id=excluded.subject_id,
                    progress=excluded.progress, completed=excluded.completed, updated_at=excluded.updated_at
                """.trimIndent(),
            ).use { s ->
                s.setString(1, progress.accountId); s.setString(2, progress.lessonId)
                s.setString(3, progress.subjectId); s.setFloat(4, progress.progress)
                s.setInt(5, if (progress.completed) 1 else 0); s.setLong(6, progress.updatedAt)
                s.executeUpdate()
            }
            connection.prepareStatement(
                """
                INSERT INTO pending_sync(operation_id, account_id, operation, payload, created_at)
                VALUES(?, ?, ?, ?, ?) ON CONFLICT(operation_id) DO NOTHING
                """.trimIndent(),
            ).use { s ->
                s.setString(1, operation.operationId); s.setString(2, operation.accountId)
                s.setString(3, operation.operation); s.setString(4, operation.payload)
                s.setLong(5, operation.createdAt); s.executeUpdate()
            }
            connection.commit()
        } catch (error: Throwable) {
            connection.rollback()
            throw error
        } finally {
            connection.autoCommit = true
        }
    }

    @Synchronized
    fun progressForLesson(lessonId: String): DesktopLessonProgress? =
        connection.prepareStatement(
            """
            SELECT account_id, lesson_id, subject_id, progress, completed, updated_at
            FROM lesson_progress WHERE account_id=? AND lesson_id=? LIMIT 1
            """.trimIndent(),
        ).use { s ->
            s.setString(1, accountId); s.setString(2, lessonId)
            s.executeQuery().use { r -> if (r.next()) r.toProgress() else null }
        }

    @Synchronized
    fun pendingSync(limit: Int = 100): List<PendingSyncOperation> {
        require(limit in 1..1000) { "Sync batch size must be between 1 and 1000." }
        return connection.prepareStatement(
            """
            SELECT operation_id, account_id, operation, payload, created_at
            FROM pending_sync WHERE account_id=? ORDER BY created_at ASC, operation_id ASC LIMIT ?
            """.trimIndent(),
        ).use { s ->
            s.setString(1, accountId); s.setInt(2, limit)
            s.executeQuery().use { r -> buildList { while (r.next()) add(r.toPending()) } }
        }
    }



    /** Store native and imported calendar events in the learner's local calendar cache. */
    @Synchronized
    fun saveCalendarEvent(event: DesktopCalendarEvent) {
        require(event.id.isNotBlank() && event.title.isNotBlank()) { "A calendar event needs an ID and title." }
        require(event.endAt >= event.startAt) { "An event cannot end before it starts." }
        connection.prepareStatement(
            """
            INSERT INTO calendar_events(id, source, external_id, title, description, location,
                start_at, end_at, all_day, time_zone_id, updated_at)
            VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET source=excluded.source, external_id=excluded.external_id,
                title=excluded.title, description=excluded.description, location=excluded.location,
                start_at=excluded.start_at, end_at=excluded.end_at, all_day=excluded.all_day,
                time_zone_id=excluded.time_zone_id, updated_at=excluded.updated_at
            ON CONFLICT(source, external_id) WHERE external_id IS NOT NULL DO UPDATE SET
                title=excluded.title, description=excluded.description, location=excluded.location,
                start_at=excluded.start_at, end_at=excluded.end_at, all_day=excluded.all_day,
                time_zone_id=excluded.time_zone_id, updated_at=excluded.updated_at
            """.trimIndent(),
        ).use { s ->
            s.setString(1, event.id); s.setString(2, event.source); s.setString(3, event.externalId)
            s.setString(4, event.title); s.setString(5, event.description); s.setString(6, event.location)
            s.setLong(7, event.startAt); s.setLong(8, event.endAt)
            s.setInt(9, if (event.allDay) 1 else 0); s.setString(10, event.timeZoneId)
            s.setLong(11, event.updatedAt); s.executeUpdate()
        }
    }

    @Synchronized
    fun calendarEvents(fromInclusive: Long, toExclusive: Long): List<DesktopCalendarEvent> {
        require(toExclusive >= fromInclusive) { "Calendar range is invalid." }
        return connection.prepareStatement(
            """
            SELECT id, source, external_id, title, description, location, start_at, end_at,
                all_day, time_zone_id, updated_at
            FROM calendar_events WHERE start_at < ? AND end_at > ?
            ORDER BY start_at ASC, title COLLATE NOCASE ASC
            """.trimIndent(),
        ).use { s ->
            s.setLong(1, toExclusive); s.setLong(2, fromInclusive)
            s.executeQuery().use { r -> buildList {
                while (r.next()) add(DesktopCalendarEvent(
                    r.getString("id"), r.getString("source"), r.getString("external_id"),
                    r.getString("title"), r.getString("description"), r.getString("location"),
                    r.getLong("start_at"), r.getLong("end_at"), r.getInt("all_day") == 1,
                    r.getString("time_zone_id"), r.getLong("updated_at"),
                ))
            } }
        }
    }


    /** Atomically replace only the study-plan-owned calendar projection. */
    @Synchronized
    fun replaceStudyPlanCalendarEvents(events: List<DesktopCalendarEvent>) {
        require(events.all { it.source == "study_plan" }) { "Only study-plan events may be reconciled here." }
        connection.autoCommit = false
        try {
            connection.prepareStatement("DELETE FROM calendar_events WHERE source='study_plan'").use { it.executeUpdate() }
            events.forEach(::saveCalendarEvent)
            connection.commit()
        } catch (error: Throwable) {
            connection.rollback()
            throw error
        } finally {
            connection.autoCommit = true
        }
    }

    @Synchronized
    fun deleteCalendarEvent(eventId: String) {
        connection.prepareStatement("DELETE FROM calendar_events WHERE id=?").use { s ->
            s.setString(1, eventId); s.executeUpdate()
        }
    }

    @Synchronized
    fun studyTimerState(): DesktopStudyTimerState? =
        connection.prepareStatement(
            "SELECT session_id, state, accumulated_ms, started_monotonic_nanos, updated_at FROM study_timer_state WHERE slot=1",
        ).use { statement ->
            statement.executeQuery().use { rows ->
                if (!rows.next()) null else DesktopStudyTimerState(
                    rows.getString("session_id"),
                    rows.getString("state"),
                    rows.getLong("accumulated_ms"),
                    rows.getLong("started_monotonic_nanos"),
                    rows.getLong("updated_at"),
                )
            }
        }

    @Synchronized
    fun saveStudyTimerState(state: DesktopStudyTimerState) {
        require(state.sessionId.isNotBlank())
        require(state.state in setOf("RUNNING", "PAUSED"))
        require(state.accumulatedMillis >= 0L)
        connection.prepareStatement(
            """
            INSERT INTO study_timer_state(slot, session_id, state, accumulated_ms, started_monotonic_nanos, updated_at)
            VALUES(1, ?, ?, ?, ?, ?)
            ON CONFLICT(slot) DO UPDATE SET session_id=excluded.session_id, state=excluded.state,
                accumulated_ms=excluded.accumulated_ms,
                started_monotonic_nanos=excluded.started_monotonic_nanos, updated_at=excluded.updated_at
            """.trimIndent(),
        ).use { statement ->
            statement.setString(1, state.sessionId)
            statement.setString(2, state.state)
            statement.setLong(3, state.accumulatedMillis)
            statement.setLong(4, state.startedMonotonicNanos)
            statement.setLong(5, state.updatedAt)
            statement.executeUpdate()
        }
    }

    @Synchronized
    fun clearStudyTimerState() {
        connection.createStatement().use { it.executeUpdate("DELETE FROM study_timer_state WHERE slot=1") }
    }

    @Synchronized
    fun saveTask(task: DesktopTask) {
        require(task.id.isNotBlank() && task.title.isNotBlank()) { "A task needs an ID and title." }
        connection.prepareStatement(
            """
            INSERT INTO tasks(id, title, notes, due_at, completed, created_at, updated_at)
            VALUES(?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET title=excluded.title, notes=excluded.notes,
                due_at=excluded.due_at, completed=excluded.completed, updated_at=excluded.updated_at
            """.trimIndent(),
        ).use { s ->
            s.setString(1, task.id); s.setString(2, task.title); s.setString(3, task.notes)
            if (task.dueAt == null) s.setNull(4, java.sql.Types.BIGINT) else s.setLong(4, task.dueAt)
            s.setInt(5, if (task.completed) 1 else 0)
            s.setLong(6, task.createdAt); s.setLong(7, task.updatedAt)
            s.executeUpdate()
        }
    }

    @Synchronized
    fun tasks(includeCompleted: Boolean = true): List<DesktopTask> {
        val sql = if (includeCompleted) {
            "SELECT id, title, notes, due_at, completed, created_at, updated_at FROM tasks ORDER BY completed ASC, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, created_at DESC"
        } else {
            "SELECT id, title, notes, due_at, completed, created_at, updated_at FROM tasks WHERE completed=0 ORDER BY CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, created_at DESC"
        }
        return connection.prepareStatement(sql).use { s ->
            s.executeQuery().use { r ->
                buildList {
                    while (r.next()) {
                        val due = r.getLong("due_at")
                        val dueAt = if (r.wasNull()) null else due
                        add(DesktopTask(r.getString("id"), r.getString("title"), r.getString("notes"),
                            dueAt, r.getInt("completed") == 1,
                            r.getLong("created_at"), r.getLong("updated_at")))
                    }
                }
            }
        }
    }

    @Synchronized
    fun deleteTask(taskId: String) {
        connection.prepareStatement("DELETE FROM tasks WHERE id=?").use { s ->
            s.setString(1, taskId); s.executeUpdate()
        }
    }

    @Synchronized
    fun acknowledgeSync(operationId: String) {
        connection.prepareStatement("DELETE FROM pending_sync WHERE account_id=? AND operation_id=?").use { s ->
            s.setString(1, accountId); s.setString(2, operationId); s.executeUpdate()
        }
    }

    override fun close() = synchronized(this) { connection.close() }

    private fun ResultSet.toSubject() = DesktopSubject(getString("id"), getString("name"), getString("normalized_name"), getLong("updated_at"))
    private fun ResultSet.toLesson() = DesktopLesson(
        getString("id"), getString("subject_id"), getString("topic"), getString("title"),
        getString("description"), getString("difficulty"), getString("blocks_json"),
        getFloat("progress"), getLong("updated_at"),
    )
    private fun ResultSet.toProgress() = DesktopLessonProgress(
        getString("account_id"), getString("lesson_id"), getString("subject_id"),
        getFloat("progress"), getInt("completed") == 1, getLong("updated_at"),
    )
    private fun ResultSet.toPending() = PendingSyncOperation(
        getString("operation_id"), getString("account_id"), getString("operation"),
        getString("payload"), getLong("created_at"),
    )

    companion object {
        private const val SCHEMA_VERSION = 4

        /** The account identifier is hashed for the filename, not stored in directory names. */
        fun open(applicationDataDirectory: Path, accountId: String): DesktopDatabase {
            require(accountId.isNotBlank()) { "A learner account is required for local storage." }
            Class.forName("org.sqlite.JDBC")
            val accountDirectory = applicationDataDirectory.resolve("accounts")
            Files.createDirectories(accountDirectory)
            val databasePath = accountDirectory.resolve(sha256(accountId) + ".db")
            val connection = DriverManager.getConnection("jdbc:sqlite:$databasePath")
            try {
                connection.createStatement().use { s ->
                    s.execute("PRAGMA foreign_keys=ON")
                    s.execute("PRAGMA journal_mode=WAL")
                    s.execute("PRAGMA synchronous=FULL")
                    s.execute("PRAGMA busy_timeout=5000")
                }
                migrate(connection)
                return DesktopDatabase(connection, accountId)
            } catch (error: Throwable) {
                connection.close()
                throw error
            }
        }

        /** Uses Windows LocalAppData, with a portable JVM fallback for development. */
        fun defaultDataDirectory(): Path {
            val localAppData = System.getenv("LOCALAPPDATA")
            return if (!localAppData.isNullOrBlank()) Path.of(localAppData, "Shadecode", "Student")
            else Path.of(System.getProperty("user.home"), ".local", "share", "shadecode-student")
        }

        private fun migrate(connection: Connection) {
            val version = connection.createStatement().use { s ->
                s.executeQuery("PRAGMA user_version").use { r -> r.next(); r.getInt(1) }
            }
            require(version <= SCHEMA_VERSION) {
                "Database schema $version is newer than this application supports ($SCHEMA_VERSION)."
            }
            if (version == 0) {
                connection.autoCommit = false
                try {
                    connection.createStatement().use { s ->
                        s.execute("""CREATE TABLE subjects (
                            id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL,
                            normalized_name TEXT NOT NULL, updated_at INTEGER NOT NULL)""")
                        s.execute("""CREATE TABLE lessons (
                            id TEXT PRIMARY KEY NOT NULL, subject_id TEXT NOT NULL, topic TEXT NOT NULL,
                            title TEXT NOT NULL, description TEXT NOT NULL, difficulty TEXT NOT NULL,
                            blocks_json TEXT NOT NULL, progress REAL NOT NULL, updated_at INTEGER NOT NULL)""")
                        s.execute("""CREATE TABLE lesson_progress (
                            account_id TEXT NOT NULL, lesson_id TEXT NOT NULL, subject_id TEXT NOT NULL,
                            progress REAL NOT NULL, completed INTEGER NOT NULL, updated_at INTEGER NOT NULL,
                            PRIMARY KEY(account_id, lesson_id))""")
                        s.execute("""CREATE TABLE pending_sync (
                            operation_id TEXT PRIMARY KEY NOT NULL, account_id TEXT NOT NULL,
                            operation TEXT NOT NULL, payload TEXT NOT NULL, created_at INTEGER NOT NULL)""")
                        s.execute("CREATE INDEX idx_lessons_subject_updated ON lessons(subject_id, updated_at DESC)")
                        s.execute("CREATE INDEX idx_pending_sync_account_created ON pending_sync(account_id, created_at, operation_id)")
                        s.execute("""CREATE TABLE tasks (
                            id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
                            due_at INTEGER NULL, completed INTEGER NOT NULL DEFAULT 0,
                            created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)""")
                        s.execute("CREATE INDEX idx_tasks_completed_due ON tasks(completed, due_at, created_at)")
                        s.execute("""CREATE TABLE calendar_events (
                            id TEXT PRIMARY KEY NOT NULL, source TEXT NOT NULL DEFAULT 'shadecode',
                            external_id TEXT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
                            location TEXT NOT NULL DEFAULT '', start_at INTEGER NOT NULL, end_at INTEGER NOT NULL,
                            all_day INTEGER NOT NULL DEFAULT 0, time_zone_id TEXT NOT NULL,
                            updated_at INTEGER NOT NULL, CHECK(end_at >= start_at))""")
                        s.execute("CREATE INDEX idx_calendar_events_start_end ON calendar_events(start_at, end_at)")
                        s.execute("CREATE UNIQUE INDEX idx_calendar_events_source_external ON calendar_events(source, external_id) WHERE external_id IS NOT NULL")
                        s.execute("PRAGMA user_version=3")
                    }
                    connection.commit()
                } catch (error: Throwable) {
                    connection.rollback()
                    throw error
                } finally {
                    connection.autoCommit = true
                }
            }

            if (version == 2) {
                connection.autoCommit = false
                try {
                    connection.createStatement().use { s ->
                        s.execute("""CREATE TABLE calendar_events (
                            id TEXT PRIMARY KEY NOT NULL, source TEXT NOT NULL DEFAULT 'shadecode',
                            external_id TEXT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
                            location TEXT NOT NULL DEFAULT '', start_at INTEGER NOT NULL, end_at INTEGER NOT NULL,
                            all_day INTEGER NOT NULL DEFAULT 0, time_zone_id TEXT NOT NULL,
                            updated_at INTEGER NOT NULL, CHECK(end_at >= start_at))""")
                        s.execute("CREATE INDEX idx_calendar_events_start_end ON calendar_events(start_at, end_at)")
                        s.execute("CREATE UNIQUE INDEX idx_calendar_events_source_external ON calendar_events(source, external_id) WHERE external_id IS NOT NULL")
                        s.execute("PRAGMA user_version=3")
                    }
                    connection.commit()
                } catch (error: Throwable) {
                    connection.rollback()
                    throw error
                } finally {
                    connection.autoCommit = true
                }
            }


            if (version == 1) {
                connection.autoCommit = false
                try {
                    connection.createStatement().use { s ->
                        s.execute("""CREATE TABLE tasks (
                            id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
                            due_at INTEGER NULL, completed INTEGER NOT NULL DEFAULT 0,
                            created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)""")
                        s.execute("CREATE INDEX idx_tasks_completed_due ON tasks(completed, due_at, created_at)")
                        s.execute("""CREATE TABLE calendar_events (
                            id TEXT PRIMARY KEY NOT NULL, source TEXT NOT NULL DEFAULT 'shadecode',
                            external_id TEXT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
                            location TEXT NOT NULL DEFAULT '', start_at INTEGER NOT NULL, end_at INTEGER NOT NULL,
                            all_day INTEGER NOT NULL DEFAULT 0, time_zone_id TEXT NOT NULL,
                            updated_at INTEGER NOT NULL, CHECK(end_at >= start_at))""")
                        s.execute("CREATE INDEX idx_calendar_events_start_end ON calendar_events(start_at, end_at)")
                        s.execute("CREATE UNIQUE INDEX idx_calendar_events_source_external ON calendar_events(source, external_id) WHERE external_id IS NOT NULL")
                        s.execute("PRAGMA user_version=3")
                    }
                    connection.commit()
                } catch (error: Throwable) {
                    connection.rollback()
                    throw error
                } finally {
                    connection.autoCommit = true
                }
            }
            if (version < 4) {
                connection.autoCommit = false
                try {
                    connection.createStatement().use { statement ->
                        statement.execute("""CREATE TABLE study_timer_state (
                            slot INTEGER PRIMARY KEY CHECK(slot=1),
                            session_id TEXT NOT NULL,
                            state TEXT NOT NULL CHECK(state IN ('RUNNING', 'PAUSED')),
                            accumulated_ms INTEGER NOT NULL CHECK(accumulated_ms >= 0),
                            started_monotonic_nanos INTEGER NOT NULL,
                            updated_at INTEGER NOT NULL)""")
                        statement.execute("PRAGMA user_version=4")
                    }
                    connection.commit()
                } catch (error: Throwable) {
                    connection.rollback()
                    throw error
                } finally {
                    connection.autoCommit = true
                }
            }

        }

        private fun sha256(value: String): String =
            MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
                .joinToString("") { byte -> "%02x".format(byte) }
    }
}

data class DesktopSubject(val id: String, val name: String, val normalizedName: String, val updatedAt: Long)
data class DesktopLesson(
    val id: String, val subjectId: String, val topic: String, val title: String,
    val description: String, val difficulty: String, val blocksJson: String,
    val progress: Float = 0f, val updatedAt: Long,
)
data class DesktopLessonProgress(
    val accountId: String, val lessonId: String, val subjectId: String,
    val progress: Float, val completed: Boolean, val updatedAt: Long,
)
data class PendingSyncOperation(
    val operationId: String, val accountId: String, val operation: String,
    val payload: String, val createdAt: Long,
)

data class DesktopCalendarEvent(
    val id: String,
    val source: String = "shadecode",
    val externalId: String? = null,
    val title: String,
    val description: String = "",
    val location: String = "",
    val startAt: Long,
    val endAt: Long,
    val allDay: Boolean = false,
    val timeZoneId: String,
    val updatedAt: Long,
)

data class DesktopTask(
    val id: String,
    val title: String,
    val notes: String = "",
    val dueAt: Long? = null,
    val completed: Boolean = false,
    val createdAt: Long,
    val updatedAt: Long,
)

data class DesktopStudyTimerState(
    val sessionId: String,
    val state: String,
    val accumulatedMillis: Long,
    val startedMonotonicNanos: Long,
    val updatedAt: Long,
)
