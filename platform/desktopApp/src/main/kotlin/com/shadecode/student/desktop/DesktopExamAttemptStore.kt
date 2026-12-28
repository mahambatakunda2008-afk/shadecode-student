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
import java.util.UUID

private const val MAX_DESKTOP_EXAM_ATTEMPT_FILE_BYTES = 2_000_000
private const val MAX_DESKTOP_EXAM_CAS_PAYLOAD_BYTES = 900_000

/**
 * Durable, learner-scoped Windows recovery for an in-progress exam.
 *
 * The store persists the exact paper/question/answer snapshot before a UI
 * transition can be considered saved. It is local persistence, not cloud sync.
 * The caller must supply a private per-user application-data directory.
 */
data class DesktopExamAttemptArchive(
    val archiveId: String,
    val learnerId: String,
    val attemptId: String,
    val localAttemptJson: String,
    val cloudServerRevision: Long,
    val archivedAtEpochMillis: Long,
    val reason: String,
) {
    init {
        require(archiveId.isNotBlank() && learnerId.isNotBlank() && attemptId.isNotBlank())
        require(cloudServerRevision > 0L && archivedAtEpochMillis >= 0L)
        require(reason == "keep-cloud")
        require(runCatching { JSONObject(localAttemptJson) }.isSuccess)
    }
}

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
    val serverRevision: Long = 0L,
    val pendingOperationId: String? = null,
    val pendingBaseServerRevision: Long? = null,
    val pendingStatus: String? = null,
    val pendingPayloadJson: String? = null,
    val localConflictJson: String? = null,
    val cloudConflictJson: String? = null,
    val conflictArchives: List<DesktopExamAttemptArchive> = emptyList(),
) {
    enum class Status { ACTIVE, SUBMITTED }

    init {
        require(learnerId.isNotBlank() && attemptId.isNotBlank()) { "Attempt identity is required." }
        require(subject.isNotBlank()) { "Attempt subject is required." }
        require(remainingSeconds >= 0 && currentQuestionIndex >= 0) { "Attempt counters cannot be negative." }
        require(startedAtEpochMillis >= 0 && deadlineEpochMillis >= 0 && updatedAtEpochMillis >= 0) {
            "Attempt timestamps cannot be negative."
        }
        require(revision >= 0 && serverRevision >= 0) { "Attempt revisions cannot be negative." }
        val pendingFields = listOf(pendingOperationId, pendingBaseServerRevision?.toString(), pendingStatus, pendingPayloadJson)
        require(pendingFields.all { it == null } || pendingFields.all { it != null }) {
            "Pending sync operation metadata must be complete."
        }
        if (pendingOperationId != null) {
            require(runCatching { UUID.fromString(pendingOperationId).toString().equals(pendingOperationId, true) }.getOrDefault(false))
            require(pendingBaseServerRevision!! in 0..serverRevision)
            require(pendingStatus == "active" || pendingStatus == "submitted")
            val pending = JSONObject(pendingPayloadJson!!)
            require(pending.optString("attemptId") == attemptId && pending.optString("userId") == learnerId)
            require(pending.optString("status") == pendingStatus)
        }
        require(localConflictJson == null || runCatching { JSONObject(localConflictJson) }.isSuccess)
        require(cloudConflictJson == null || runCatching { JSONObject(cloudConflictJson) }.isSuccess)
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
        require(serializedSize() <= MAX_DESKTOP_EXAM_ATTEMPT_FILE_BYTES) { "Exam attempt file exceeds the 2 MB local limit." }
    }

    fun serializedSize(): Int = listOf(
        paperJson, questionsJson, answersJson, reportJson.orEmpty(),
        pendingPayloadJson.orEmpty(), localConflictJson.orEmpty(), cloudConflictJson.orEmpty(),
    ).sumOf { it.toByteArray(Charsets.UTF_8).size }
}

internal data class DesktopExamAttemptPendingSync(
    val attemptId: String,
    val operationId: String,
    val baseServerRevision: Long,
    val status: String,
    val payload: JSONObject,
)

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
            val saved = attempt.copy(
                revision = maxOf(attempt.revision, (previous?.revision ?: 0L) + 1L),
                serverRevision = previous?.serverRevision ?: attempt.serverRevision,
                pendingOperationId = if (previous == null) attempt.pendingOperationId else previous.pendingOperationId,
                pendingBaseServerRevision = if (previous == null) attempt.pendingBaseServerRevision else previous.pendingBaseServerRevision,
                pendingStatus = if (previous == null) attempt.pendingStatus else previous.pendingStatus,
                pendingPayloadJson = if (previous == null) attempt.pendingPayloadJson else previous.pendingPayloadJson,
                localConflictJson = if (previous == null) attempt.localConflictJson else previous.localConflictJson,
                cloudConflictJson = if (previous == null) attempt.cloudConflictJson else previous.cloudConflictJson,
                conflictArchives = previous?.conflictArchives ?: attempt.conflictArchives,
            )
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

    /** Atomically restore a validated cloud snapshot only when this learner has no local copy. */
    suspend fun restoreIfAbsent(attempt: DesktopExamAttempt): Boolean = withContext(Dispatchers.IO) {
        val path = pathFor(attempt.learnerId, attempt.attemptId)
        lockFor(path).withLock {
            if (Files.exists(path)) return@withLock false
            writeRecord(path, encode(attempt.copy(
                revision = 1L,
                serverRevision = attempt.serverRevision,
                pendingOperationId = null,
                pendingBaseServerRevision = null,
                pendingStatus = null,
                pendingPayloadJson = null,
                localConflictJson = null,
                cloudConflictJson = null,
            )))
            true
        }
    }

    /** Persist an immutable CAS request before network I/O. Retries reuse the exact operation. */
    internal suspend fun stageSync(
        learnerId: String,
        attemptId: String,
        status: String,
        payload: JSONObject,
    ): DesktopExamAttemptPendingSync = withContext(Dispatchers.IO) {
        require(status == "active" || status == "submitted")
        require(payload.optString("userId") == learnerId)
        require(payload.optString("attemptId") == attemptId && payload.optString("status") == status)
        require(payload.toString().toByteArray(Charsets.UTF_8).size <= MAX_DESKTOP_EXAM_CAS_PAYLOAD_BYTES)
        val path = pathFor(learnerId, attemptId)
        lockFor(path).withLock {
            val current = readRecord(path)
            require(current.learnerId == learnerId && current.attemptId == attemptId)
            if (current.pendingOperationId != null) {
                return@withLock DesktopExamAttemptPendingSync(
                    attemptId, current.pendingOperationId, current.pendingBaseServerRevision!!,
                    current.pendingStatus!!, JSONObject(current.pendingPayloadJson!!),
                )
            }
            require(current.localConflictJson == null && current.cloudConflictJson == null) {
                "Resolve the saved exam conflict before starting another sync operation."
            }
            val operationId = UUID.randomUUID().toString()
            val staged = current.copy(
                pendingOperationId = operationId,
                pendingBaseServerRevision = current.serverRevision,
                pendingStatus = status,
                pendingPayloadJson = payload.toString(),
            )
            writeRecord(path, encode(staged))
            DesktopExamAttemptPendingSync(attemptId, operationId, current.serverRevision, status, JSONObject(payload.toString()))
        }
    }

    /** Only the exact operation sent may be acknowledged. */
    suspend fun acknowledgeSync(
        learnerId: String,
        attemptId: String,
        operationId: String,
        acceptedServerRevision: Long,
    ): Boolean = withContext(Dispatchers.IO) {
        val path = pathFor(learnerId, attemptId)
        lockFor(path).withLock {
            if (!Files.isRegularFile(path)) return@withLock false
            val current = readRecord(path)
            if (current.pendingOperationId != operationId) return@withLock false
            val base = current.pendingBaseServerRevision ?: return@withLock false
            require(acceptedServerRevision > base)
            val acknowledged = current.copy(
                serverRevision = acceptedServerRevision,
                pendingOperationId = null,
                pendingBaseServerRevision = null,
                pendingStatus = null,
                pendingPayloadJson = null,
                localConflictJson = null,
                cloudConflictJson = null,
            )
            writeRecord(path, encode(acknowledged))
            true
        }
    }

    /** Preserve both sides of a CAS conflict without replacing the learner's working attempt. */
    suspend fun recordSyncConflict(
        learnerId: String,
        attemptId: String,
        cloudSnapshot: JSONObject?,
        serverRevision: Long,
    ) = withContext(Dispatchers.IO) {
        require(serverRevision >= 0)
        val path = pathFor(learnerId, attemptId)
        lockFor(path).withLock {
            val current = readRecord(path)
            val localSnapshot = JSONObject()
                .put("attemptId", current.attemptId)
                .put("localRevision", current.revision)
                .put("operationId", current.pendingOperationId)
                .put("updatedAtEpochMillis", current.updatedAtEpochMillis)
            val conflicted = current.copy(
                serverRevision = serverRevision,
                pendingOperationId = null,
                pendingBaseServerRevision = null,
                pendingStatus = null,
                pendingPayloadJson = null,
                localConflictJson = localSnapshot.toString(),
                cloudConflictJson = cloudSnapshot?.toString(),
            )
            writeRecord(path, encode(conflicted))
        }
    }

    /**
     * Atomically archive the unchanged local attempt and activate the validated cloud
     * snapshot. Both changes live in one encrypted, atomically replaced record.
     */
    suspend fun keepCloudAfterConflict(
        learnerId: String,
        attemptId: String,
        expectedLocal: DesktopExamAttempt,
        expectedCloudSnapshotJson: String,
        cloudServerRevision: Long,
        cloudAttempt: DesktopExamAttempt,
    ): Boolean = withContext(Dispatchers.IO) {
        val path = pathFor(learnerId, attemptId)
        lockFor(path).withLock {
            if (!Files.isRegularFile(path)) return@withLock false
            val current = readRecord(path)
            if (current.learnerId != learnerId || current.attemptId != attemptId ||
                current != expectedLocal ||
                current.localConflictJson == null ||
                current.cloudConflictJson != expectedCloudSnapshotJson ||
                current.serverRevision != cloudServerRevision ||
                cloudAttempt.learnerId != learnerId || cloudAttempt.attemptId != attemptId ||
                cloudAttempt.serverRevision != cloudServerRevision
            ) return@withLock false
            val archive = DesktopExamAttemptArchive(
                archiveId = UUID.randomUUID().toString(),
                learnerId = learnerId,
                attemptId = attemptId,
                localAttemptJson = encode(current.copy(conflictArchives = emptyList())),
                cloudServerRevision = cloudServerRevision,
                archivedAtEpochMillis = System.currentTimeMillis(),
                reason = "keep-cloud",
            )
            val activated = cloudAttempt.copy(
                revision = current.revision + 1L,
                serverRevision = cloudServerRevision,
                pendingOperationId = null,
                pendingBaseServerRevision = null,
                pendingStatus = null,
                pendingPayloadJson = null,
                localConflictJson = null,
                cloudConflictJson = null,
                conflictArchives = current.conflictArchives + archive,
            )
            writeRecord(path, encode(activated))
            true
        }
    }

    suspend fun listConflictArchives(learnerId: String, attemptId: String): List<DesktopExamAttemptArchive> =
        get(learnerId, attemptId)?.conflictArchives.orEmpty()

    /** Recover an archived local snapshot as a new independent attempt. */
    suspend fun restoreArchiveAsCopy(learnerId: String, attemptId: String, archiveId: String): DesktopExamAttempt? = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank() && attemptId.isNotBlank() && archiveId.isNotBlank())
        val sourcePath = pathFor(learnerId, attemptId)
        if (!Files.isRegularFile(sourcePath)) return@withContext null
        lockFor(sourcePath).withLock {
            val current = readRecord(sourcePath)
            if (current.learnerId != learnerId || current.attemptId != attemptId) return@withLock null
            val archive = current.conflictArchives.singleOrNull { it.archiveId == archiveId } ?: return@withLock null
            if (archive.learnerId != learnerId || archive.attemptId != attemptId) return@withLock null
            val temporary = Files.createTempFile(root, ".shadecode-archive-", ".attempt")
            try {
                writeRecord(temporary, archive.localAttemptJson)
                val archived = readRecord(temporary)
                require(archived.learnerId == learnerId && archived.attemptId == attemptId) { "Archived exam identity does not match." }
                val copyId = UUID.randomUUID().toString()
                val copyPath = pathFor(learnerId, copyId)
                lockFor(copyPath).withLock {
                    if (Files.exists(copyPath)) return@withLock null
                    val recovered = archived.copy(
                        attemptId = copyId, updatedAtEpochMillis = System.currentTimeMillis(), revision = 1L, serverRevision = 0L,
                        pendingOperationId = null, pendingBaseServerRevision = null, pendingStatus = null, pendingPayloadJson = null,
                        localConflictJson = null, cloudConflictJson = null, conflictArchives = emptyList(),
                    )
                    writeRecord(copyPath, encode(recovered))
                    recovered
                }
            } finally { Files.deleteIfExists(temporary) }
        }
    }
    /** Explicit keep-local choice: stage a new UUID at the observed cloud revision. */
    internal suspend fun rebaseLocalAfterConflict(
        learnerId: String,
        attemptId: String,
        status: String,
        latestLocalPayload: JSONObject,
    ): DesktopExamAttemptPendingSync = withContext(Dispatchers.IO) {
        require(status == "active" || status == "submitted")
        require(latestLocalPayload.optString("userId") == learnerId)
        require(latestLocalPayload.optString("attemptId") == attemptId)
        require(latestLocalPayload.optString("status") == status)
        val path = pathFor(learnerId, attemptId)
        lockFor(path).withLock {
            val current = readRecord(path)
            require(current.localConflictJson != null) { "There is no saved local conflict to resolve." }
            val cloudStatus = current.cloudConflictJson?.let { JSONObject(it).optString("status") }
            require(cloudStatus != "submitted" || status == "submitted") {
                "A submitted cloud attempt cannot be replaced by an active local attempt."
            }
            require(latestLocalPayload.toString().toByteArray(Charsets.UTF_8).size <= MAX_DESKTOP_EXAM_CAS_PAYLOAD_BYTES)
            val operationId = UUID.randomUUID().toString()
            val rebased = current.copy(
                pendingOperationId = operationId,
                pendingBaseServerRevision = current.serverRevision,
                pendingStatus = status,
                pendingPayloadJson = latestLocalPayload.toString(),
            )
            writeRecord(path, encode(rebased))
            DesktopExamAttemptPendingSync(attemptId, operationId, current.serverRevision, status, JSONObject(latestLocalPayload.toString()))
        }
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
        .put("serverRevision", attempt.serverRevision)
        .put("pendingOperationId", attempt.pendingOperationId)
        .put("pendingBaseServerRevision", attempt.pendingBaseServerRevision)
        .put("pendingStatus", attempt.pendingStatus)
        .put("pendingPayloadJson", attempt.pendingPayloadJson)
        .put("localConflictJson", attempt.localConflictJson)
        .put("cloudConflictJson", attempt.cloudConflictJson)
        .put("conflictArchives", JSONArray().apply {
            attempt.conflictArchives.forEach { archive ->
                put(JSONObject()
                    .put("archiveId", archive.archiveId)
                    .put("learnerId", archive.learnerId)
                    .put("attemptId", archive.attemptId)
                    .put("localAttemptJson", archive.localAttemptJson)
                    .put("cloudServerRevision", archive.cloudServerRevision)
                    .put("archivedAtEpochMillis", archive.archivedAtEpochMillis)
                    .put("reason", archive.reason))
            }
        })
        .toString()

    private fun readRecord(path: Path): DesktopExamAttempt {
        val stored = Files.readAllBytes(path)
        val plaintext = try {
            protector?.unprotect(stored) ?: stored.copyOf()
        } finally {
            stored.fill(0)
        }
        val jsonText = try {
            require(plaintext.size <= MAX_DESKTOP_EXAM_ATTEMPT_FILE_BYTES) {
                "Saved exam attempt file exceeds its 2 MB local limit."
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
            serverRevision = json.optLong("serverRevision", 0L),
            pendingOperationId = if (json.isNull("pendingOperationId")) null else json.optString("pendingOperationId"),
            pendingBaseServerRevision = if (json.isNull("pendingBaseServerRevision")) null else json.optLong("pendingBaseServerRevision"),
            pendingStatus = if (json.isNull("pendingStatus")) null else json.optString("pendingStatus"),
            pendingPayloadJson = if (json.isNull("pendingPayloadJson")) null else json.optString("pendingPayloadJson"),
            localConflictJson = if (json.isNull("localConflictJson")) null else json.optString("localConflictJson"),
            cloudConflictJson = if (json.isNull("cloudConflictJson")) null else json.optString("cloudConflictJson"),
            conflictArchives = json.optJSONArray("conflictArchives")?.let { rows ->
                (0 until rows.length()).mapNotNull { index ->
                    rows.optJSONObject(index)?.let { row ->
                        DesktopExamAttemptArchive(
                            archiveId = row.getString("archiveId"),
                            learnerId = row.getString("learnerId"),
                            attemptId = row.getString("attemptId"),
                            localAttemptJson = row.getString("localAttemptJson"),
                            cloudServerRevision = row.getLong("cloudServerRevision"),
                            archivedAtEpochMillis = row.getLong("archivedAtEpochMillis"),
                            reason = row.getString("reason"),
                        )
                    }
                }
            }.orEmpty(),
        )
    }

    private fun writeRecord(target: Path, value: String) {
        Files.createDirectories(target.parent)
        val plaintext = value.toByteArray(Charsets.UTF_8)
        require(plaintext.size <= MAX_DESKTOP_EXAM_ATTEMPT_FILE_BYTES) {
            "Exam attempt file exceeds the 2 MB local limit."
        }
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
