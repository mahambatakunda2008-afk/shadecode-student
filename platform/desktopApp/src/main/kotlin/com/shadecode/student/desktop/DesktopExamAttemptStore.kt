package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest

private const val MAX_DESKTOP_EXAM_ATTEMPT_BYTES = 900_000

/**
 * Durable, learner-scoped Windows recovery for an in-progress exam.
 *
 * The store persists the exact paper/question/answer snapshot before a UI
 * transition can be considered saved. It is local persistence, not cloud sync.
 * The caller must supply a private per-user application-data directory.
 */
data class DesktopExamAttempt(
    val learnerId: String,
    val attemptId: String,
    val subject: String,
    val paperJson: String,
    val questionsJson: String,
    val answersJson: String,
    val remainingSeconds: Int,
    val taking: Boolean,
    val startedAtEpochMillis: Long,
    val deadlineEpochMillis: Long,
    val currentQuestionIndex: Int,
    val status: Status,
    val reportJson: String? = null,
    val updatedAtEpochMillis: Long = System.currentTimeMillis(),
    val revision: Long = 0L,
) {
    enum class Status { ACTIVE, SUBMITTED }

    init {
        require(learnerId.isNotBlank() && attemptId.isNotBlank()) { "Attempt identity is required." }
        require(subject.isNotBlank()) { "Attempt subject is required." }
        require(remainingSeconds >= 0 && currentQuestionIndex >= 0) { "Attempt counters cannot be negative." }
        require(startedAtEpochMillis >= 0 && deadlineEpochMillis >= 0 && updatedAtEpochMillis >= 0) {
            "Attempt timestamps cannot be negative."
        }
        require(revision >= 0) { "Attempt revision cannot be negative." }
        require(runCatching { JSONObject(paperJson) }.isSuccess) { "Paper snapshot must be a JSON object." }
        require(runCatching { JSONArray(questionsJson) }.isSuccess) { "Question snapshot must be a JSON array." }
        require(runCatching { JSONObject(answersJson) }.isSuccess) { "Answer snapshot must be a JSON object." }
        require(reportJson == null || runCatching { JSONObject(reportJson) }.isSuccess) {
            "Submitted report must be a JSON object."
        }
        require(status != Status.SUBMITTED || !taking) { "A submitted attempt cannot still be running." }
        require(status != Status.SUBMITTED || reportJson != null) { "A submitted attempt requires its final report." }
        require(!taking || (deadlineEpochMillis > 0L && remainingSeconds > 0)) {
            "A running attempt requires a future deadline and remaining time."
        }
        require(serializedSize() <= MAX_DESKTOP_EXAM_ATTEMPT_BYTES) { "Exam attempt exceeds the 900 KB local snapshot limit." }
    }

    fun serializedSize(): Int = listOf(paperJson, questionsJson, answersJson, reportJson.orEmpty())
        .sumOf { it.toByteArray(Charsets.UTF_8).size }
}

class DesktopExamAttemptStore internal constructor(
    private val root: Path,
    private val protector: CredentialProtector? = null,
) {
    suspend fun save(attempt: DesktopExamAttempt): DesktopExamAttempt = withContext(Dispatchers.IO) {
        val path = pathFor(attempt.learnerId, attempt.attemptId)
        lockFor(path).withLock {
            val previous = if (Files.isRegularFile(path)) readRecord(path) else null
            require(previous == null || previous.learnerId == attempt.learnerId) {
                "Saved attempt belongs to a different learner."
            }
            require(previous == null || previous.attemptId == attempt.attemptId) {
                "Saved attempt identity does not match."
            }
            require(previous?.status != DesktopExamAttempt.Status.SUBMITTED ||
                attempt.status == DesktopExamAttempt.Status.SUBMITTED) {
                "A submitted attempt is terminal and cannot be reopened."
            }
            val saved = attempt.copy(revision = maxOf(attempt.revision, (previous?.revision ?: 0L) + 1L))
            writeRecord(path, encode(saved))
            saved
        }
    }

    suspend fun get(learnerId: String, attemptId: String): DesktopExamAttempt? = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank() && attemptId.isNotBlank())
        val path = pathFor(learnerId, attemptId)
        if (!Files.isRegularFile(path)) return@withContext null
        lockFor(path).withLock {
            readRecord(path).also {
                require(it.learnerId == learnerId && it.attemptId == attemptId) {
                    "Saved attempt identity does not match the requested learner."
                }
            }
        }
    }

    suspend fun list(learnerId: String): List<DesktopExamAttempt> = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank())
        val directory = root.resolve("attempts")
        if (!Files.isDirectory(directory)) return@withContext emptyList()
        val attempts = mutableListOf<DesktopExamAttempt>()
        Files.list(directory).use { files ->
            val iterator = files.iterator()
            while (iterator.hasNext()) {
                val path = iterator.next()
                if (!Files.isRegularFile(path) || !path.fileName.toString().endsWith(".attempt")) continue
                runCatching { readRecord(path) }.getOrNull()
                    ?.takeIf { it.learnerId == learnerId }
                    ?.let(attempts::add)
            }
        }
        attempts.sortedByDescending { it.updatedAtEpochMillis }
    }

    suspend fun deleteUnsubmitted(learnerId: String, attemptId: String): Boolean = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank() && attemptId.isNotBlank())
        val path = pathFor(learnerId, attemptId)
        lockFor(path).withLock {
            val existing = if (Files.isRegularFile(path)) readRecord(path) else return@withLock false
            require(existing.learnerId == learnerId) { "Attempt belongs to a different learner." }
            require(existing.status != DesktopExamAttempt.Status.SUBMITTED) {
                "Submitted exam history cannot be deleted through the active-attempt store."
            }
            Files.deleteIfExists(path)
        }
    }

    private fun pathFor(learnerId: String, attemptId: String): Path {
        require(learnerId.isNotBlank() && attemptId.isNotBlank())
        val key = sha256("$learnerId\u0000$attemptId")
        return root.resolve("attempts").resolve("$key.attempt")
    }

    private fun encode(attempt: DesktopExamAttempt) = JSONObject()
        .put("formatVersion", FORMAT_VERSION)
        .put("learnerId", attempt.learnerId)
        .put("attemptId", attempt.attemptId)
        .put("subject", attempt.subject)
        .put("paperJson", attempt.paperJson)
        .put("questionsJson", attempt.questionsJson)
        .put("answersJson", attempt.answersJson)
        .put("remainingSeconds", attempt.remainingSeconds)
        .put("taking", attempt.taking)
        .put("startedAtEpochMillis", attempt.startedAtEpochMillis)
        .put("deadlineEpochMillis", attempt.deadlineEpochMillis)
        .put("currentQuestionIndex", attempt.currentQuestionIndex)
        .put("status", attempt.status.name)
        .put("reportJson", attempt.reportJson)
        .put("updatedAtEpochMillis", attempt.updatedAtEpochMillis)
        .put("revision", attempt.revision)
        .toString()

    private fun readRecord(path: Path): DesktopExamAttempt {
        val stored = Files.readAllBytes(path)
        val plaintext = try {
            protector?.unprotect(stored) ?: stored.copyOf()
        } finally {
            stored.fill(0)
        }
        val jsonText = try {
            require(plaintext.size <= MAX_DESKTOP_EXAM_ATTEMPT_BYTES) {
                "Saved exam attempt exceeds the 900 KB snapshot limit."
            }
            plaintext.toString(Charsets.UTF_8)
        } finally {
            plaintext.fill(0)
        }
        val json = JSONObject(jsonText)
        require(json.optInt("formatVersion") == FORMAT_VERSION) { "Unsupported exam attempt format." }
        return DesktopExamAttempt(
            learnerId = json.getString("learnerId"),
            attemptId = json.getString("attemptId"),
            subject = json.getString("subject"),
            paperJson = json.getString("paperJson"),
            questionsJson = json.getString("questionsJson"),
            answersJson = json.getString("answersJson"),
            remainingSeconds = json.getInt("remainingSeconds"),
            taking = json.getBoolean("taking"),
            startedAtEpochMillis = json.getLong("startedAtEpochMillis"),
            deadlineEpochMillis = json.getLong("deadlineEpochMillis"),
            currentQuestionIndex = json.getInt("currentQuestionIndex"),
            status = DesktopExamAttempt.Status.valueOf(json.getString("status")),
            reportJson = if (json.isNull("reportJson")) null else json.getString("reportJson"),
            updatedAtEpochMillis = json.getLong("updatedAtEpochMillis"),
            revision = json.getLong("revision"),
        )
    }

    private fun writeRecord(target: Path, value: String) {
        Files.createDirectories(target.parent)
        val plaintext = value.toByteArray(Charsets.UTF_8)
        val stored = try {
            protector?.protect(plaintext) ?: plaintext.copyOf()
        } finally {
            plaintext.fill(0)
        }
        try {
            require(stored.isNotEmpty()) { "Exam snapshot protection returned empty data." }
            val temporary = Files.createTempFile(target.parent, ".shadecode-exam-", ".tmp")
            try {
                Files.write(temporary, stored)
                try {
                    Files.move(temporary, target, ATOMIC_MOVE, REPLACE_EXISTING)
                } catch (_: AtomicMoveNotSupportedException) {
                    Files.move(temporary, target, REPLACE_EXISTING)
                }
            } finally {
                Files.deleteIfExists(temporary)
            }
        } finally {
            stored.fill(0)
        }
    }

    private fun sha256(value: String) = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    companion object {
        private const val FORMAT_VERSION = 1
        private val locks = Array(64) { Mutex() }
        private fun lockFor(path: Path): Mutex {
            val index = (path.toAbsolutePath().normalize().hashCode() and Int.MAX_VALUE) % locks.size
            return locks[index]
        }
    }
}
