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
import org.json.JSONArray
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Saves a bounded set of tutorial images after the learner requests it.
 * Every object is independently validated and committed to the private cache.
 * A partial run is safe: completed images remain usable offline and the worker
 * never replaces lesson text or deletes an existing image.
 */
internal class NativeTeacherMediaPackWorker(
    context: Context,
    parameters: WorkerParameters,
) : CoroutineWorker(context, parameters) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val accountId = inputData.getString(KEY_ACCOUNT_ID)?.takeIf(String::isNotBlank)
            ?: return@withContext Result.failure()
        val pathsJson = inputData.getString(KEY_PATHS)?.takeIf(String::isNotBlank)
            ?: return@withContext Result.failure()
        val allowMetered = inputData.getBoolean(KEY_ALLOW_METERED, false)
        val paths = runCatching {
            val array = JSONArray(pathsJson)
            buildList {
                for (index in 0 until array.length()) {
                    val path = array.optString(index)
                    if (!isSafeNativeTeacherMediaObjectPath(path)) {
                        throw IllegalArgumentException("The tutorial contains an invalid image path.")
                    }
                    if (path !in this) add(path)
                }
            }
        }.getOrElse { return@withContext Result.failure() }

        if (paths.isEmpty() || paths.size > MAX_IMAGES) return@withContext Result.failure()
        val store = NativeStore(applicationContext)
        var session = store.readSession()?.takeIf { it.userId == accountId }
            ?: return@withContext Result.success(output(0, paths.size, "Sign in again to save these images."))
        val api = NativeApi()
        var saved = 0

        for (path in paths) {
            if (isStopped) return@withContext Result.success(output(saved, paths.size, "Paused. Saved images remain available offline."))
            val network = NativeConnectionMonitor.current(applicationContext)
            if (!network.connected || network.dataSaverEnabled || (network.metered && !allowMetered)) {
                return@withContext Result.success(output(saved, paths.size, "Paused by connection or Data Saver settings."))
            }
            val usage = NativeDataUsageTracker.sample(applicationContext)
            if (!usage.supported || usage.budgetReached || usage.remainingBytes <= 0L) {
                return@withContext Result.success(output(saved, paths.size, "Paused by the daily data budget."))
            }
            if (NativeTeacherMediaStore.cachedFile(applicationContext, accountId, path) != null) {
                saved++
                continue
            }
            try {
                NativeTeacherMediaStore.download(
                    context = applicationContext,
                    session = session,
                    api = api,
                    storagePath = path,
                    explicitlyApprovedMetered = allowMetered,
                )
                saved++
            } catch (error: Exception) {
                val message = error.message.orEmpty()
                if (message.contains("HTTP 401") || message.contains("HTTP 403")) {
                    if (session.refreshToken.isBlank()) {
                        return@withContext Result.success(output(saved, paths.size, "Sign in again to continue saving images."))
                    }
                    session = runCatching { api.refreshSession(session) }.getOrElse {
                        return@withContext Result.retry()
                    }
                    if (session.userId != accountId) return@withContext Result.success(output(saved, paths.size, "Account changed."))
                    store.saveSession(session)
                    return@withContext Result.retry()
                }
                return@withContext Result.failure(output(saved, paths.size, message.ifBlank { "An image could not be saved." }))
            }
        }
        Result.success(output(saved, paths.size, "All available tutorial images are saved offline."))
    }

    private fun output(saved: Int, total: Int, message: String): Data =
        Data.Builder()
            .putInt(KEY_SAVED, saved)
            .putInt(KEY_TOTAL, total)
            .putString(KEY_MESSAGE, message)
            .build()

    companion object {
        private const val KEY_ACCOUNT_ID = "account_id"
        private const val KEY_PATHS = "paths"
        private const val KEY_ALLOW_METERED = "allow_metered"
        const val KEY_SAVED = "saved"
        const val KEY_TOTAL = "total"
        const val KEY_MESSAGE = "message"
        const val MAX_IMAGES = 4
        const val MAX_PACK_BYTES = MAX_IMAGES * NativeTeacherMediaStore.MAX_IMAGE_BYTES

        fun enqueue(context: Context, accountId: String, lessonId: String, paths: List<String>, allowMetered: Boolean) {
            val safePaths = paths.filter(::isSafeNativeTeacherMediaObjectPath).distinct().take(MAX_IMAGES)
            if (accountId.isBlank() || lessonId.isBlank() || safePaths.isEmpty()) return
            val request = OneTimeWorkRequestBuilder<NativeTeacherMediaPackWorker>()
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build(),
                )
                .setInputData(
                    Data.Builder()
                        .putString(KEY_ACCOUNT_ID, accountId)
                        .putString(KEY_PATHS, JSONArray(safePaths).toString())
                        .putBoolean(KEY_ALLOW_METERED, allowMetered)
                        .build(),
                )
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                uniqueWorkName(accountId, lessonId),
                ExistingWorkPolicy.KEEP,
                request,
            )
        }

        fun uniqueWorkName(accountId: String, lessonId: String): String {
            val key = MessageDigest.getInstance("SHA-256")
                .digest("$accountId\u0000$lessonId".toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
            return "shadecode-teacher-media-$key"
        }
    }
}
