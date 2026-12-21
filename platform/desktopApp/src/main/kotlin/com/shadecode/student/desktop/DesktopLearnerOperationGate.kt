package com.shadecode.student.desktop

import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.NoSuchFileException
import java.nio.file.attribute.BasicFileAttributes
import java.nio.file.StandardOpenOption
import java.nio.channels.FileChannel
import java.security.MessageDigest

/**
 * Per-learner barrier for desktop work that can read or mutate learner-owned data.
 *
 * Every learner-scoped coroutine must enter [runOrNull]. Quiescence closes
 * admission, persists a hashed pending marker, then cancels and joins all work
 * already inside the lane. Other learners continue independently.
 */
internal class DesktopLearnerOperationGate(
    private val markerDirectory: Path = Files.createTempDirectory("shadecode-erasure-gate"),
) {
    private val mutex = Mutex()
    private val blockedLearners = mutableSetOf<String>()
    private val activeJobs = mutableMapOf<String, MutableMap<Job, Int>>()

    suspend fun <T> runOrNull(learnerId: String, operation: suspend () -> T): T? {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        val job = currentCoroutineContext()[Job]
            ?: error("Learner operations must run in a coroutine with a Job")

        val admitted = mutex.withLock {
            if (learnerId in blockedLearners || markerExistsOrUnknown(learnerId)) {
                blockedLearners += learnerId
                false
            } else {
                val jobs = activeJobs.getOrPut(learnerId) { mutableMapOf() }
                jobs[job] = (jobs[job] ?: 0) + 1
                true
            }
        }
        if (!admitted) return null

        try {
            return operation()
        } finally {
            withContext(NonCancellable) {
                mutex.withLock {
                    val jobs = activeJobs[learnerId] ?: return@withLock
                    val count = jobs[job] ?: return@withLock
                    if (count <= 1) jobs.remove(job) else jobs[job] = count - 1
                    if (jobs.isEmpty()) activeJobs.remove(learnerId)
                }
            }
        }
    }

    /**
     * Closes admission before taking the job snapshot. The durable marker is
     * written before local deletion can begin. A marker-write failure still
     * cancels current work but returns false, so the erasure coordinator fails
     * closed and does not delete data.
     */
    suspend fun quiesce(learnerId: String): Boolean {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        val jobs = mutex.withLock {
            blockedLearners += learnerId
            activeJobs[learnerId]?.keys?.toList().orEmpty()
        }

        val markerPersisted = try {
            Files.createDirectories(markerDirectory)
            val marker = markerPath(learnerId)
            FileChannel.open(
                marker,
                StandardOpenOption.CREATE,
                StandardOpenOption.WRITE,
            ).use { channel ->
                if (channel.size() == 0L) {
                    val markerBytes = ByteBuffer.wrap("pending\n".toByteArray(StandardCharsets.UTF_8))
                    while (markerBytes.hasRemaining()) channel.write(markerBytes)
                }
                channel.force(true)
            }
            true
        } catch (_: Exception) {
            false
        }

        jobs.forEach { job ->
            if (job != currentCoroutineContext()[Job]) job.cancelAndJoin()
        }
        val operationsJoined = mutex.withLock { activeJobs[learnerId].isNullOrEmpty() }
        return markerPersisted && operationsJoined
    }

    suspend fun isBlocked(learnerId: String): Boolean {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        return mutex.withLock {
            if (learnerId in blockedLearners || markerExistsOrUnknown(learnerId)) {
                blockedLearners += learnerId
                true
            } else {
                false
            }
        }
    }

    private fun markerExistsOrUnknown(learnerId: String): Boolean = try {
        Files.readAttributes(markerPath(learnerId), BasicFileAttributes::class.java)
        true
    } catch (_: NoSuchFileException) {
        false
    } catch (_: Exception) {
        // If the marker cannot be inspected, refusing new work is safer.
        true
    }

    private fun markerPath(learnerId: String): Path {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(learnerId.toByteArray(StandardCharsets.UTF_8))
            .joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
        return markerDirectory.resolve("$digest.pending")
    }
}
