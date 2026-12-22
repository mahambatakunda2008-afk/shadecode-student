package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption.CREATE
import java.nio.file.StandardOpenOption.WRITE
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

internal data class DesktopStudyReminder(
    val learnerId: String,
    val sessionId: String,
    val title: String,
    val startsAtEpochMillis: Long,
    val remindAtEpochMillis: Long,
    val deliveredAtEpochMillis: Long? = null,
    val claimedAtEpochMillis: Long? = null,
    val claimToken: String? = null,
)

/** Atomic, learner-scoped reminder persistence. Reminders never leave this device. */
internal class FileStudyReminderStore(private val root: Path) {
    suspend fun schedule(reminder: DesktopStudyReminder) = withContext(Dispatchers.IO) {
        require(reminder.learnerId.isNotBlank() && reminder.sessionId.isNotBlank())
        require(reminder.startsAtEpochMillis > reminder.remindAtEpochMillis)
        withFileLock(reminder.learnerId) {
            val records = readUnsafe(reminder.learnerId).associateBy { it.sessionId }.toMutableMap()
            records[reminder.sessionId] = reminder.copy(
                deliveredAtEpochMillis = null,
                claimedAtEpochMillis = null,
                claimToken = null,
            )
            writeUnsafe(reminder.learnerId, records.values.toList())
        }
    }

    /** Returns reminders not yet delivered, including those held by a live delivery lease. */
    suspend fun list(learnerId: String): List<DesktopStudyReminder> = withContext(Dispatchers.IO) {
        withFileLock(learnerId) { readUnsafe(learnerId).filter { it.deliveredAtEpochMillis == null } }
    }

    /** Returns due reminders that are not currently held by an unexpired delivery lease. */
    suspend fun due(learnerId: String, nowEpochMillis: Long): List<DesktopStudyReminder> =
        withContext(Dispatchers.IO) {
            withFileLock(learnerId) {
                readUnsafe(learnerId).filter { reminder ->
                    reminder.deliveredAtEpochMillis == null &&
                        reminder.remindAtEpochMillis <= nowEpochMillis &&
                        reminder.claimedAtEpochMillis.isLeaseExpired(nowEpochMillis)
                }.sortedBy { it.remindAtEpochMillis }
            }
        }

    /**
     * Atomically leases due reminders. A crashed delivery process cannot strand a reminder:
     * the lease expires and another process may claim it. Each lease has a unique token, so
     * an expired worker cannot acknowledge or release a newer worker's claim.
     */
    suspend fun claimDue(
        learnerId: String,
        nowEpochMillis: Long,
        leaseDurationMillis: Long = DEFAULT_CLAIM_LEASE_MILLIS,
    ): List<DesktopStudyReminder> = withContext(Dispatchers.IO) {
        require(leaseDurationMillis > 0L)
        withFileLock(learnerId) {
            val records = readUnsafe(learnerId)
            val due = records.filter { reminder ->
                reminder.deliveredAtEpochMillis == null &&
                    reminder.remindAtEpochMillis <= nowEpochMillis &&
                    reminder.claimedAtEpochMillis.isLeaseExpired(nowEpochMillis, leaseDurationMillis)
            }.sortedBy { it.remindAtEpochMillis }
            if (due.isEmpty()) return@withFileLock emptyList()

            val claimed = due.map { reminder ->
                reminder.copy(
                    claimedAtEpochMillis = nowEpochMillis,
                    claimToken = UUID.randomUUID().toString(),
                )
            }
            val claimsBySession = claimed.associateBy { it.sessionId }
            writeUnsafe(
                learnerId,
                records.map { reminder -> claimsBySession[reminder.sessionId] ?: reminder },
            )
            claimed
        }
    }

    /** Acknowledges successful display only if the caller still owns the current lease. */
    suspend fun markDelivered(
        learnerId: String,
        sessionId: String,
        claimToken: String,
        deliveredAtEpochMillis: Long,
    ) = withContext(Dispatchers.IO) {
        require(claimToken.isNotBlank())
        withFileLock(learnerId) {
            val records = readUnsafe(learnerId).map { reminder ->
                if (reminder.sessionId == sessionId &&
                    reminder.deliveredAtEpochMillis == null &&
                    reminder.claimToken == claimToken
                ) {
                    reminder.copy(
                        deliveredAtEpochMillis = deliveredAtEpochMillis,
                        claimedAtEpochMillis = null,
                        claimToken = null,
                    )
                } else reminder
            }
            writeUnsafe(learnerId, records)
        }
    }

    /** Releases a failed delivery attempt only while the caller still owns its lease. */
    suspend fun releaseClaim(learnerId: String, sessionId: String, claimToken: String) =
        withContext(Dispatchers.IO) {
            require(claimToken.isNotBlank())
            withFileLock(learnerId) {
                val records = readUnsafe(learnerId).map { reminder ->
                    if (reminder.sessionId == sessionId &&
                        reminder.deliveredAtEpochMillis == null &&
                        reminder.claimToken == claimToken
                    ) {
                        reminder.copy(claimedAtEpochMillis = null, claimToken = null)
                    } else reminder
                }
                writeUnsafe(learnerId, records)
            }
        }

    suspend fun cancel(learnerId: String, sessionId: String) = withContext(Dispatchers.IO) {
        withFileLock(learnerId) {
            writeUnsafe(learnerId, readUnsafe(learnerId).filterNot { it.sessionId == sessionId })
        }
    }

    private fun readUnsafe(learnerId: String): List<DesktopStudyReminder> {
        val file = path(learnerId)
        if (!Files.isRegularFile(file)) return emptyList()
        return try {
            val array = JSONArray(Files.readString(file))
            (0 until array.length()).map { index ->
                val item = array.getJSONObject(index)
                require(item.getString("learnerId") == learnerId)
                DesktopStudyReminder(
                    learnerId = learnerId,
                    sessionId = item.getString("sessionId"),
                    title = item.getString("title"),
                    startsAtEpochMillis = item.getLong("startsAtEpochMillis"),
                    remindAtEpochMillis = item.getLong("remindAtEpochMillis"),
                    deliveredAtEpochMillis = if (item.isNull("deliveredAtEpochMillis")) null
                        else item.getLong("deliveredAtEpochMillis"),
                    // Older reminder files do not contain claim fields; they remain pending.
                    claimedAtEpochMillis = if (!item.has("claimedAtEpochMillis") || item.isNull("claimedAtEpochMillis")) null
                        else item.getLong("claimedAtEpochMillis"),
                    claimToken = if (!item.has("claimToken") || item.isNull("claimToken")) null
                        else item.getString("claimToken"),
                )
            }
        } catch (error: Exception) {
            // Fail closed: never turn unreadable persisted reminders into an empty list,
            // because the next schedule/cancel could overwrite recoverable user data.
            throw IllegalStateException(
                "Cannot read study reminders for this learner; the saved file was left untouched.",
                error,
            )
        }
    }

    /** Remove only the reminder file derived from this exact learner ID. */
    suspend fun eraseLearner(learnerId: String): Boolean = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        withFileLock(learnerId) {
            val file = path(learnerId)
            !Files.exists(file) || Files.deleteIfExists(file)
        }
    }

    private fun writeUnsafe(learnerId: String, records: List<DesktopStudyReminder>) {
        val array = JSONArray()
        records.forEach { record ->
            require(record.learnerId == learnerId)
            array.put(JSONObject()
                .put("learnerId", record.learnerId)
                .put("sessionId", record.sessionId)
                .put("title", record.title)
                .put("startsAtEpochMillis", record.startsAtEpochMillis)
                .put("remindAtEpochMillis", record.remindAtEpochMillis)
                .put("deliveredAtEpochMillis", record.deliveredAtEpochMillis ?: JSONObject.NULL)
                .put("claimedAtEpochMillis", record.claimedAtEpochMillis ?: JSONObject.NULL)
                .put("claimToken", record.claimToken ?: JSONObject.NULL))
        }
        val target = path(learnerId)
        Files.createDirectories(target.parent)
        val temp = Files.createTempFile(target.parent, "study-reminders-", ".tmp")
        try {
            Files.writeString(temp, array.toString())
            try {
                Files.move(temp, target, ATOMIC_MOVE, REPLACE_EXISTING)
            } catch (_: java.nio.file.AtomicMoveNotSupportedException) {
                Files.move(temp, target, REPLACE_EXISTING)
            }
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    /** Serializes reminder updates across store instances and separate app processes. */
    private inline fun <T> withFileLock(learnerId: String, block: () -> T): T {
        Files.createDirectories(root)
        val lockPath = root.resolve("${digest(learnerId)}.lock").toAbsolutePath().normalize()
        val processLock = processLocks.computeIfAbsent(lockPath) { ReentrantLock() }
        return processLock.withLock {
            FileChannel.open(lockPath, CREATE, WRITE).use { channel ->
                channel.lock().use { block() }
            }
        }
    }

    private fun path(learnerId: String) = root.resolve("${digest(learnerId)}.json")

    private companion object {
        const val DEFAULT_CLAIM_LEASE_MILLIS = 60_000L
        val processLocks = ConcurrentHashMap<Path, ReentrantLock>()
    }

    private fun Long?.isLeaseExpired(nowEpochMillis: Long, leaseDurationMillis: Long = DEFAULT_CLAIM_LEASE_MILLIS): Boolean =
        this == null || nowEpochMillis - this >= leaseDurationMillis

    private fun digest(value: String) = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
}
