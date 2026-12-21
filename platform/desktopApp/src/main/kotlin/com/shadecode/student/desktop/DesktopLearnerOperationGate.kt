package com.shadecode.student.desktop

import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Per-learner barrier for desktop work that can read or mutate learner-owned data.
 *
 * Every learner-scoped coroutine must enter [runOrNull]. Quiescence permanently
 * closes that learner's lane for this process, then cancels and joins all work
 * already inside it. Other learners continue independently.
 */
internal class DesktopLearnerOperationGate {
    private val mutex = Mutex()
    private val blockedLearners = mutableSetOf<String>()
    private val activeJobs = mutableMapOf<String, MutableMap<Job, Int>>()

    suspend fun <T> runOrNull(learnerId: String, operation: suspend () -> T): T? {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        val job = currentCoroutineContext()[Job]
            ?: error("Learner operations must run in a coroutine with a Job")

        val admitted = mutex.withLock {
            if (learnerId in blockedLearners) {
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
     * Closes admission before taking the job snapshot, so no new operation can
     * slip between cancellation and cleanup. Returns only after all admitted
     * operations have completed their finally blocks.
     */
    suspend fun quiesce(learnerId: String): Boolean {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        val jobs = mutex.withLock {
            blockedLearners += learnerId
            activeJobs[learnerId]?.keys?.toList().orEmpty()
        }
        jobs.forEach { job ->
            if (job != currentCoroutineContext()[Job]) job.cancelAndJoin()
        }
        return mutex.withLock { activeJobs[learnerId].isNullOrEmpty() }
    }

    suspend fun isBlocked(learnerId: String): Boolean =
        mutex.withLock { learnerId in blockedLearners }
}
