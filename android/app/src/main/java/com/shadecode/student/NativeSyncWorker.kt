package com.shadecode.student

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal fun isNativeSyncForActiveAccount(activeAccountId: String?, workerAccountId: String): Boolean =
    !activeAccountId.isNullOrBlank() && workerAccountId.isNotBlank() && activeAccountId == workerAccountId

class NativeSyncWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val store = NativeStore(applicationContext)
        var session = store.readSession() ?: return@withContext Result.success()
        val workerAccountId = session.userId
        val database = NativeDatabase.get(applicationContext, workerAccountId)
        val api = NativeApi()

        // Re-read the durable queue after each operation. Creating a queued task can
        // rewrite a later completion's local ID to its server ID, so a stale snapshot
        // must never be used for the next operation.
        while (true) {
            val activeSession = store.readSession() ?: return@withContext Result.success()
            if (!isNativeSyncForActiveAccount(activeSession.userId, workerAccountId)) {
                return@withContext Result.success()
            }
            session = activeSession
            val item = store.pendingOperations(workerAccountId).firstOrNull() ?: break
            check(item.accountId == workerAccountId) {
                "Pending operation belongs to a different learner account."
            }
            try {
                executePendingOperation(item, session, api, store)
                store.removePendingOperation(workerAccountId, item.id)
            } catch (error: Exception) {
                if (isAuthenticationFailure(error)) {
                    try {
                        val beforeRefresh = store.readSession() ?: return@withContext Result.success()
                        if (!isNativeSyncForActiveAccount(beforeRefresh.userId, workerAccountId)) {
                            return@withContext Result.success()
                        }
                        session = api.refreshSession(beforeRefresh)
                        if (session.userId != workerAccountId) return@withContext Result.success()
                        val beforeSave = store.readSession()
                        if (!isNativeSyncForActiveAccount(beforeSave?.userId, workerAccountId)) {
                            return@withContext Result.success()
                        }
                        store.saveSession(session)
                        val beforeRetry = store.readSession()
                        if (!isNativeSyncForActiveAccount(beforeRetry?.userId, workerAccountId)) {
                            return@withContext Result.success()
                        }
                        executePendingOperation(item, session, api, store)
                        store.removePendingOperation(workerAccountId, item.id)
                        continue
                    } catch (_: Exception) {
                        return@withContext Result.retry()
                    }
                }
                return@withContext Result.retry()
            }
        }

        // Keep the existing Room-backed lesson-progress queue working.
        for (item in database.sync().pendingForAccount(workerAccountId)) {
            try {
                val activeSession = store.readSession() ?: return@withContext Result.success()
                if (!isNativeSyncForActiveAccount(activeSession.userId, workerAccountId)) {
                    return@withContext Result.success()
                }
                session = activeSession
                val payload = JSONObject(item.payload)
                try {
                    when (item.operation) {
                        "lesson_progress" -> api.updateLessonProgress(
                            session, payload.getString("lessonId"),
                            payload.getDouble("progress").toFloat().coerceIn(0f, 1f),
                        )
                        "learner_memory_event" -> api.recordLearnerMemoryEvent(
                            session,
                            payload.getString("eventType"),
                            payload.getString("subject"),
                            payload.getString("topic"),
                            payload.getString("eventId"),
                            payload.optJSONObject("metadata") ?: JSONObject(),
                        )
                        else -> {
                            database.sync().delete(item)
                            continue
                        }
                    }
                } catch (error: Exception) {
                    if (!isAuthenticationFailure(error)) throw error
                    val beforeRefresh = store.readSession() ?: return@withContext Result.success()
                    if (!isNativeSyncForActiveAccount(beforeRefresh.userId, workerAccountId)) {
                        return@withContext Result.success()
                    }
                    session = api.refreshSession(beforeRefresh)
                    if (session.userId != workerAccountId) return@withContext Result.success()
                    val beforeSave = store.readSession()
                    if (!isNativeSyncForActiveAccount(beforeSave?.userId, workerAccountId)) {
                        return@withContext Result.success()
                    }
                    store.saveSession(session)
                    val beforeRetry = store.readSession()
                    if (!isNativeSyncForActiveAccount(beforeRetry?.userId, workerAccountId)) {
                        return@withContext Result.success()
                    }
                    when (item.operation) {
                        "lesson_progress" -> api.updateLessonProgress(
                            session, payload.getString("lessonId"),
                            payload.getDouble("progress").toFloat().coerceIn(0f, 1f),
                        )
                        "learner_memory_event" -> api.recordLearnerMemoryEvent(
                            session, payload.getString("eventType"), payload.getString("subject"),
                            payload.getString("topic"), payload.getString("eventId"),
                            payload.optJSONObject("metadata") ?: JSONObject(),
                        )
                    }
                }
                database.sync().delete(item)
                    continue
                }
                val payload = JSONObject(item.payload)
                val lessonId = payload.getString("lessonId")
                val progress = payload.getDouble("progress").toFloat().coerceIn(0f, 1f)
                try {
                    api.updateLessonProgress(session, lessonId, progress)
                } catch (error: Exception) {
                    if (!isAuthenticationFailure(error)) throw error
                    val beforeRefresh = store.readSession() ?: return@withContext Result.success()
                    if (!isNativeSyncForActiveAccount(beforeRefresh.userId, workerAccountId)) {
                        return@withContext Result.success()
                    }
                    session = api.refreshSession(beforeRefresh)
                    if (session.userId != workerAccountId) return@withContext Result.success()
                    val beforeSave = store.readSession()
                    if (!isNativeSyncForActiveAccount(beforeSave?.userId, workerAccountId)) {
                        return@withContext Result.success()
                    }
                    store.saveSession(session)
                    val beforeRetry = store.readSession()
                    if (!isNativeSyncForActiveAccount(beforeRetry?.userId, workerAccountId)) {
                        return@withContext Result.success()
                    }
                    api.updateLessonProgress(session, lessonId, progress)
                }
                database.sync().delete(item)
            } catch (_: Exception) {
                return@withContext Result.retry()
            }
        }
        Result.success()
    }

    private suspend fun executePendingOperation(
        item: NativePendingOperation,
        session: NativeSession,
        api: NativeApi,
        store: NativeStore,
    ) {
        val payload = JSONObject(item.payload)
        when (item.operation) {
            "lesson_create" -> api.saveGeneratedLesson(session, payload)
            "task_create" -> {
                val localId = payload.getString("localId")
                val remote = api.createTask(
                    session,
                    payload.getString("title"),
                    payload.optString("description"),
                    payload.optString("subjectId"),
                    payload.optString("dueDate").takeIf { it.isNotBlank() },
                )
                store.reconcileCachedTask(session.userId, localId, remote)
            }
            "task_complete" -> api.completeTask(session, payload.getString("taskId"))
            "timetable_replace" -> {
                val rows = payload.optJSONArray("slots") ?: JSONArray()
                val slots = buildList {
                    for (index in 0 until rows.length()) {
                        val row = rows.getJSONObject(index)
                        add(
                            NativeTimetableSlot(
                                id = row.optString("id", "$index"),
                                subject = row.optString("subject"),
                                startTime = row.optString("startTime"),
                                endTime = row.optString("endTime"),
                                isBreak = row.optBoolean("isBreak", false),
                            ),
                        )
                    }
                }
                api.saveTimetable(session, slots)
            }
            else -> throw IllegalArgumentException("Unsupported queued operation: ${item.operation}")
        }
    }

    private fun isAuthenticationFailure(error: Throwable): Boolean {
        val message = error.message.orEmpty()
        return message.contains("401") || message.contains("JWT", ignoreCase = true) ||
            message.contains("token expired", ignoreCase = true)
    }

    companion object {
        private const val UNIQUE_WORK = "shadecode-native-sync"

        fun schedule(context: Context) {
            val request = OneTimeWorkRequestBuilder<NativeSyncWorker>()
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build(),
                )
                .setInitialDelay(5, TimeUnit.SECONDS)
                .build()

            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_WORK,
                ExistingWorkPolicy.APPEND_OR_REPLACE,
                request,
            )
        }
    }
}
