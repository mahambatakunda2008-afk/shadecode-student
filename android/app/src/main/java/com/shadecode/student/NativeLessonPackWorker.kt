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
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Learner-requested topic pack transfer. Each fetched page and its keyset cursor
 * are committed to account-scoped Room staging before the next request. The
 * known-good topic is replaced only after a stable revision check and validation.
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

        if (!canContinue()) return@withContext Result.retry()
        val store = NativeStore(applicationContext)
        var session = store.readSession()?.takeIf { it.userId == accountId }
            ?: return@withContext Result.success()
        val database = NativeDatabase.get(applicationContext, accountId)
        val api = NativeApi()
        val packKey = packStorageKey(subjectId, topic)

        try {
            downloadAndPublish(api, session, database, packKey, subjectId, topic, ::canContinue)
        } catch (error: Exception) {
            val authFailure = error.message.orEmpty().let {
                it.contains("Request failed (401)") || it.contains("Request failed (403)")
            }
            if (authFailure && session.refreshToken.isNotBlank()) {
                try {
                    session = api.refreshSession(session)
                    if (session.userId != accountId) return@withContext Result.success()
                    store.saveSession(session)
                    downloadAndPublish(api, session, database, packKey, subjectId, topic, ::canContinue)
                } catch (_: Exception) {
                    Result.retry()
                }
            } else {
                Result.retry()
            }
        }
    }

    private suspend fun downloadAndPublish(
        api: NativeApi,
        session: NativeSession,
        database: NativeDatabase,
        packKey: String,
        subjectId: String,
        topic: String,
        canContinue: () -> Boolean,
    ): Result {
        if (!canContinue()) return Result.retry()
        val revision = api.loadLessonChangeWatermark(session, subjectId)
        val manifest = api.loadLessonTopicManifest(session, subjectId)
            .singleOrNull { it.topic == topic }
            ?: return Result.failure(
                Data.Builder()
                    .putString(KEY_ERROR, "This topic is no longer available in the lesson catalogue.")
                    .build(),
            )
        val savedCheckpoint = database.lessons().packCheckpoint(packKey)
        val checkpoint = if (
            savedCheckpoint == null ||
            savedCheckpoint.subjectId != subjectId ||
            savedCheckpoint.topic != topic ||
            !nativeLessonPackCheckpointMatches(savedCheckpoint.revision, revision) ||
            !database.lessons().verifyPackStagingIntegrity(
                packKey,
                savedCheckpoint.stagedLessonCount,
                savedCheckpoint.stagedPageCount,
                savedCheckpoint.stagingDigest,
            )
        ) {
            database.lessons().resetPackTransfer(packKey)
            NativeLessonPackCheckpointEntity(
                packKey = packKey,
                subjectId = subjectId,
                topic = topic,
                revision = revision,
                scannedRows = 0,
                cursorUpdatedAt = null,
                cursorId = null,
            ).also { database.lessons().savePackCheckpoint(it) }
        } else {
            savedCheckpoint
        }

        // The durable checkpoint includes bytes from earlier worker attempts.
        var compressedResponseBodyBytes = checkpoint.responseBodyBytes
        api.loadLessons(
            session = session,
            subjectId = subjectId,
            topic = topic,
            pageSize = 10,
            canContinue = canContinue,
            initialScannedRows = checkpoint.scannedRows,
            initialCursorUpdatedAt = checkpoint.cursorUpdatedAt,
            initialCursorId = checkpoint.cursorId,
            onPage = { page ->
                require(Long.MAX_VALUE - compressedResponseBodyBytes >= page.responseBodyBytes) {
                    "The lesson transfer byte counter reached its supported range."
                }
                compressedResponseBodyBytes += page.responseBodyBytes
                // The HTTP client is synchronous. Bridge only the short Room
                // transaction here; it atomically saves page rows and cursor.
                runBlocking(Dispatchers.IO) {
                    if (!canContinue()) throw NativeContentSyncPausedException()
                    database.lessons().persistPackPage(
                        packKey = packKey,
                        checkpoint = NativeLessonPackCheckpointEntity(
                            packKey = packKey,
                            subjectId = subjectId,
                            topic = topic,
                            revision = revision,
                            scannedRows = page.scannedRows,
                            cursorUpdatedAt = page.cursorUpdatedAt,
                            cursorId = page.cursorId,
                            responseBodyBytes = compressedResponseBodyBytes,
                        ),
                        lessons = page.lessons,
                    )
                }
            },
        )

        if (!canContinue()) return Result.retry()
        val completedCheckpoint = database.lessons().packCheckpoint(packKey)
        if (completedCheckpoint == null || !nativeLessonManifestCountMatches(completedCheckpoint.scannedRows, manifest.lessonCount)) {
            // A stable revision should produce exactly the row count advertised
            // by the compact manifest. Fail closed if the catalogue and page
            // scan disagree, preserving the previously published offline pack.
            database.lessons().resetPackTransfer(packKey)
            return Result.retry()
        }
        if (completedCheckpoint.stagedLessonCount == 0L) {
            database.lessons().resetPackTransfer(packKey)
            return Result.failure(
                Data.Builder()
                    .putString(KEY_ERROR, "No readable lessons were returned. Your saved pack was kept.")
                    .build(),
            )
        }
        // Any mutation during a multi-page transfer invalidates the snapshot.
        // Drop only the staging area and retry from the new watermark.
        val finalRevision = api.loadLessonChangeWatermark(session, subjectId)
        if (!nativeLessonPackCheckpointMatches(revision, finalRevision)) {
            database.lessons().resetPackTransfer(packKey)
            return Result.retry()
        }
        if (!canContinue()) return Result.retry()

        database.lessons().publishStagedPack(packKey, subjectId, topic)
        return Result.success(
            Data.Builder()
                .putLong(KEY_SAVED_COUNT, completedCheckpoint.stagedLessonCount)
                .putString(KEY_TOPIC, topic)
                .putLong(KEY_COMPRESSED_RESPONSE_BODY_BYTES, compressedResponseBodyBytes)
                .build(),
        )
    }

    companion object {
        private const val KEY_ACCOUNT_ID = "account_id"
        private const val KEY_SUBJECT_ID = "subject_id"
        private const val KEY_TOPIC = "topic"
        private const val KEY_ERROR = "error"
        private const val KEY_SAVED_COUNT = "saved_count"
        internal const val KEY_COMPRESSED_RESPONSE_BODY_BYTES = "compressed_response_body_bytes"
        private const val KEY_ALLOW_METERED = "allow_metered"

        internal fun packStorageKey(subjectId: String, topic: String): String =
            java.security.MessageDigest.getInstance("SHA-256")
                .digest("$subjectId\u0000$topic".toByteArray(Charsets.UTF_8))
                .joinToString("") { byte -> (byte.toInt() and 0xff).toString(16).padStart(2, '0') }

        fun enqueue(context: Context, accountId: String, subjectId: String, topic: String, allowMetered: Boolean) {
            if (accountId.isBlank() || subjectId.isBlank() || topic.isBlank()) return
            val request = OneTimeWorkRequestBuilder<NativeLessonPackWorker>()
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(
                            if (allowMetered) NetworkType.CONNECTED else NetworkType.UNMETERED,
                        )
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
            return "shadecode-topic-pack-${NativeDatabase.accountStorageKey(accountId)}-${packStorageKey(subjectId, topic)}"
        }
    }
}
