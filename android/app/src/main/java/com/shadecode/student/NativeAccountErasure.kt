package com.shadecode.student

import android.content.Context
import androidx.work.WorkManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

data class NativeAccountErasureReport(
    val accountId: String,
    val syncWorkersStopped: Boolean,
    val roomDatabaseDeleted: Boolean,
    val legacyExamSnapshotDeleted: Boolean,
    val nativePreferencesRemoved: Int?,
    val sessionCredentialsCleared: Boolean,
    val unresolved: List<String>,
) {
    val localDeviceCleanupComplete: Boolean
        get() = syncWorkersStopped && roomDatabaseDeleted && legacyExamSnapshotDeleted &&
            nativePreferencesRemoved != null && sessionCredentialsCleared &&
            unresolved.none { it.startsWith("Local ") }
}

/**
 * Erases account-owned Android data only. It does not delete server records,
 * shared/legacy databases, generic model packs, or device backups.
 *
 * The durable fence is written before cancelling WorkManager so a worker that
 * races cancellation exits before processing another queued operation.
 */
suspend fun eraseNativeAccountData(
    context: Context,
    accountId: String,
): NativeAccountErasureReport = withContext(Dispatchers.IO) {
    require(accountId.isNotBlank()) { "A learner account is required for local erasure." }
    val app = context.applicationContext
    val store = NativeStore(app)
    store.markAccountErasurePending(accountId)

    val syncStopped = runCatching {
        WorkManager.getInstance(app)
            .cancelUniqueWork("shadecode-native-sync")
            .result
            .get(15, TimeUnit.SECONDS)
        true
    }.getOrDefault(false)

    if (!syncStopped) {
        return@withContext NativeAccountErasureReport(
            accountId = accountId,
            syncWorkersStopped = false,
            roomDatabaseDeleted = false,
            legacyExamSnapshotDeleted = false,
            nativePreferencesRemoved = 0,
            sessionCredentialsCleared = false,
            unresolved = listOf("Native sync cancellation was not confirmed; account erasure remains fenced and must be retried."),
        )
    }

    val roomDeleted = runCatching {
        NativeDatabase.eraseAccountDatabase(app, accountId)
    }.getOrDefault(false)

    val legacyExamDeleted = runCatching {
        app.getSharedPreferences("native_exam_attempts_v1", Context.MODE_PRIVATE)
            .edit()
            .remove("attempt_$accountId")
            .commit()
    }.getOrDefault(false)

    val preferencesRemoved = runCatching {
        store.eraseAccountData(accountId)
    }.getOrNull()

    val sessionCleared = runCatching {
        SessionStore(app).clearForAccount(accountId)
    }.getOrDefault(false)

    val unresolved = buildList {
        if (!roomDeleted) add("The account-specific Room database file could not be confirmed deleted.")
        if (!legacyExamDeleted) add("The legacy exam-attempt snapshot could not be confirmed deleted.")
        if (preferencesRemoved == null) add("Native account preferences could not be enumerated or erased.")
        if (!sessionCleared) add("The separate native session store could not confirm target-account credential cleanup.")
        add("Local hashed learner-memory preference entries lack an embedded owner ID and are preserved pending an ownership-aware schema migration.")
        add("Local legacy shared Room database rows without a verified owner are preserved.")
        add("Android app backups and any disconnected device copies require separate retention handling.")
        add("Server records, push-provider registrations, and external processor copies are outside this device-local operation.")
    }

    NativeAccountErasureReport(
        accountId = accountId,
        syncWorkersStopped = true,
        roomDatabaseDeleted = roomDeleted,
        legacyExamSnapshotDeleted = legacyExamDeleted,
        nativePreferencesRemoved = preferencesRemoved,
        sessionCredentialsCleared = sessionCleared,
        unresolved = unresolved,
    )
}
