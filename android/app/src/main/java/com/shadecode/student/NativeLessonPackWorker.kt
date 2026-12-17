package com.shadecode.student

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Runs a learner-requested topic pack transfer independently of the screen.
 * The complete topic is staged in memory and replaces the local copy only after
 * every page has arrived and the final data-budget check succeeds.
 */
internal class NativeLessonPackWorker(
    context: Context,
    parameters: WorkerParameters,
) : CoroutineWorker(context, parameters) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val accountId = inputData.getString(KEY_ACCOUNT_ID)?.takeIf(String::isNotBlank)
            ?: return@withContext Result.failure()
        val subjectId = inputData.getString(KEY_SUBJECT_ID)?.takeIf(String::isNotBlank)
            ?: return@withContext Result.failure()
        val topic = inputData.getString(KEY_TOPIC)?.takeIf(String::isNotBlank)
            ?: return@withContext Result.failure()
        val allowMetered = inputData.getBoolean(KEY_ALLOW_METERED, false)

        fun canContinue(): Boolean {
            if (isStopped) return false
            val connection = NativeConnectionMonitor.current(applicationContext)
            val usage = NativeDataUsageTracker.sample(applicationContext)
            return nativeLessonPackMayContinue(
                connected = connection.connected,
                metered = connection.metered,
                dataSaverEnabled = connection.dataSaverEnabled,
                explicitlyApprovedMetered = allowMetered,
                countersSupported = usage.supported,
                budgetReached = usage.budgetReached,
            )
        }

        if (!canContinue()) return@withContext Result.success()
        val store = NativeStore(applicationContext)
        var session = store.readSession()?.takeIf { it.userId == accountId }
            ?: return@withContext Result.success()
        val database = NativeDatabase.get(applicationContext, accountId)
        val api = NativeApi()

        try {
            val lessons = api.loadLessons(session, subjectId, topic, 10, ::canContinue)
            if (lessons.isEmpty()) return@withContext Result.failure(
                Data.Builder().putString(KEY_ERROR, "No readable lessons were returned. Your saved pack was kept.").build()
            )
            if (!canContinue()) return@withContext Result.success()
            database.lessons().replaceRemoteTopic(subjectId, topic, lessons)
            Result.success(
                Data.Builder()
                    .putInt(KEY_SAVED_COUNT, lessons.size)
                    .putString(KEY_TOPIC, topic)
                    .build()
            )
        } catch (_: NativeContentSyncPausedException) {
            // A paused transfer never reaches the atomic replacement call.
            Result.success()
        } catch (error: Exception) {
            val authFailure = error.message.orEmpty().let {
                it.contains("Request failed (401)") || it.contains("Request failed (403)")
            }
            if (!authFailure || session.refreshToken.isBlank()) {
                return@withContext Result.retry()
            }
            try {
                session = api.refreshSession(session)
                if (session.userId != accountId) return@withContext Result.success()
                store.saveSession(session)
                val lessons = api.loadLessons(session, subjectId, topic, 10, ::canContinue)
                if (lessons.isEmpty() || !canContinue()) return@withContext Result.success()
                database.lessons().replaceRemoteTopic(subjectId, topic, lessons)
                Result.success(
                    Data.Builder()
                        .putInt(KEY_SAVED_COUNT, lessons.size)
                        .putString(KEY_TOPIC, topic)
                        .putBoolean(KEY_ALLOW_METERED, allowMetered)
                        .build()
                )
            } catch (_: NativeContentSyncPausedException) {
                Result.success()
            } catch (_: Exception) {
                Result.retry()
            }
        }
    }

    companion object {
        private const val KEY_ACCOUNT_ID = "account_id"
        private const val KEY_SUBJECT_ID = "subject_id"
        private const val KEY_TOPIC = "topic"
        private const val KEY_ERROR = "error"
        private const val KEY_SAVED_COUNT = "saved_count"
        private const val KEY_ALLOW_METERED = "allow_metered"

        fun enqueue(context: Context, accountId: String, subjectId: String, topic: String, allowMetered: Boolean) {
            if (accountId.isBlank() || subjectId.isBlank() || topic.isBlank()) return
            val request = OneTimeWorkRequestBuilder<NativeLessonPackWorker>()
                // A learner has explicitly requested this pack. CONNECTED permits
                // a previously approved metered transfer; the worker rechecks
                // Data Saver and the local budget before every page.
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build()
                )
                .setInputData(
                    Data.Builder()
                        .putString(KEY_ACCOUNT_ID, accountId)
                        .putString(KEY_SUBJECT_ID, subjectId)
                        .putString(KEY_TOPIC, topic)
                        .putBoolean(KEY_ALLOW_METERED, allowMetered)
                        .build()
                )
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                uniqueWorkName(accountId, subjectId, topic),
                ExistingWorkPolicy.REPLACE,
                request,
            )
        }

        fun uniqueWorkName(accountId: String, subjectId: String, topic: String): String {
            require(accountId.isNotBlank() && subjectId.isNotBlank() && topic.isNotBlank())
            val workKey = java.security.MessageDigest.getInstance("SHA-256")
                .digest("$subjectId\u0000$topic".toByteArray(Charsets.UTF_8))
                .joinToString("") { byte -> (byte.toInt() and 0xff).toString(16).padStart(2, '0') }
            return "shadecode-topic-pack-${NativeDatabase.accountStorageKey(accountId)}-$workKey"
        }
    }
}
