package com.shadecode.student

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Preloads every selected subject's lesson library without requiring the learner
 * to open each subject first. The same worker refreshes the offline library twice
 * a day only on an unmetered connection. Bulk library refreshes must never
 * consume a learner's metered mobile bundle in the background.
 */
class NativeContentSyncWorker(
    context: Context,
    parameters: WorkerParameters,
) : CoroutineWorker(context, parameters) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val accountId = inputData.getString(KEY_ACCOUNT_ID)
            ?: return@withContext Result.failure()
        // Bulk background prefetch is optional. Pause it when the local daily
        // budget is exhausted or Android cannot provide a trustworthy counter.
        val usage = NativeDataUsageTracker.sample(applicationContext)
        if (!usage.supported || usage.budgetReached) return@withContext Result.success()
        val store = NativeStore(applicationContext)
        var session = store.readSession()?.takeIf { it.userId == accountId }
            ?: return@withContext Result.success()
        val api = NativeApi()
        val database = NativeDatabase.get(applicationContext, accountId)

        suspend fun refreshLibrary(activeSession: NativeSession) {
            val profile = api.loadProfile(activeSession)
            if (NativeDataUsageTracker.sample(applicationContext).budgetReached) return
            if (!profile.onboardingCompleted || profile.subjects.isEmpty()) return
            val subjects = api.loadSubjects(activeSession, profile)
            if (NativeDataUsageTracker.sample(applicationContext).budgetReached) return
            suspend fun canDownloadNextPage(): Boolean {
                if (isStopped) return false
                val currentUsage = NativeDataUsageTracker.sample(applicationContext)
                return currentUsage.supported && !currentUsage.budgetReached
            }

            for (subject in subjects) {
                if (!canDownloadNextPage()) throw NativeContentSyncPausedException()
                val savedCursor = database.lessonSync().state(subject.id)
                if (savedCursor == null) {
                    // Establish the cursor before the snapshot. Any change committed
                    // during the snapshot is replayed on the next incremental pass.
                    val watermark = api.loadLessonChangeWatermark(activeSession, subject.id)
                    val remoteLessons = api.loadLessons(activeSession, subject.id) {
                        canDownloadNextPage()
                    }
                    val completedUsage = NativeDataUsageTracker.sample(applicationContext)
                    if (!completedUsage.supported || completedUsage.budgetReached) return
                    database.lessonSync().replaceSnapshot(subject.id, remoteLessons, watermark)
                    continue
                }

                var cursor = savedCursor.revision
                while (true) {
                    if (!canDownloadNextPage()) throw NativeContentSyncPausedException()
                    val page = api.loadLessonChanges(activeSession, subject.id, cursor)
                    if (page.rowCount == 0) break
                    if (page.nextRevision <= cursor) {
                        throw IllegalStateException("Lesson change feed did not advance its cursor.")
                    }
                    // Apply each complete page and its cursor in one Room transaction.
                    // A crash can replay a page, but can never skip unapplied changes.
                    database.lessonSync().applyDelta(
                        subject.id,
                        page.lessons,
                        page.deletedIds,
                        page.nextRevision,
                    )
                    cursor = page.nextRevision
                    if (page.rowCount < NativeApi.LESSON_CHANGE_PAGE_SIZE) break
                }
            }
        }

        try {
            refreshLibrary(session)
            Result.success()
        } catch (_: NativeContentSyncPausedException) {
            // Budget or cancellation pauses are intentional. Preserve the existing
            // offline snapshot and do not turn a learner's budget choice into a retry loop.
            Result.success()
        } catch (firstFailure: Exception) {
            val isAuthFailure = firstFailure.message.orEmpty().let {
                it.contains("Request failed (401)") || it.contains("Request failed (403)")
            }
            if (!isAuthFailure || session.refreshToken.isBlank()) {
                return@withContext Result.retry()
            }
            try {
                session = api.refreshSession(session)
                if (session.userId != accountId) return@withContext Result.success()
                store.saveSession(session)
                refreshLibrary(session)
                Result.success()
            } catch (_: NativeContentSyncPausedException) {
                Result.success()
            } catch (_: Exception) {
                Result.retry()
            }
        }
    }

    companion object {
        private const val KEY_ACCOUNT_ID = "account_id"
        private const val LEGACY_INITIAL_WORK_PREFIX = "shadecode-content-initial-"
        private const val INITIAL_WORK_PREFIX = "shadecode-content-initial-v2-"
        private const val LEGACY_PERIODIC_WORK_PREFIX = "shadecode-content-refresh-"
        private const val PERIODIC_WORK_PREFIX = "shadecode-content-refresh-v2-"

        fun schedule(context: Context, accountId: String) {
            if (accountId.isBlank()) return
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.UNMETERED)
                .build()
            val input = Data.Builder().putString(KEY_ACCOUNT_ID, accountId).build()
            val initial = OneTimeWorkRequestBuilder<NativeContentSyncWorker>()
                .setConstraints(constraints)
                .setInputData(input)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            val periodic = PeriodicWorkRequestBuilder<NativeContentSyncWorker>(12, TimeUnit.HOURS)
                .setConstraints(constraints)
                .setInputData(input)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            val manager = WorkManager.getInstance(context.applicationContext)
            // Cancel pre-v2 jobs that could still run the old CONNECTED-only
            // constraint and bulk-download lessons over mobile data.
            manager.cancelUniqueWork(LEGACY_INITIAL_WORK_PREFIX + accountId)
            manager.cancelUniqueWork(LEGACY_PERIODIC_WORK_PREFIX + accountId)
            manager.enqueueUniqueWork(
                INITIAL_WORK_PREFIX + accountId,
                ExistingWorkPolicy.KEEP,
                initial,
            )
            manager.enqueueUniquePeriodicWork(
                PERIODIC_WORK_PREFIX + accountId,
                ExistingPeriodicWorkPolicy.KEEP,
                periodic,
            )
        }
    }
}
