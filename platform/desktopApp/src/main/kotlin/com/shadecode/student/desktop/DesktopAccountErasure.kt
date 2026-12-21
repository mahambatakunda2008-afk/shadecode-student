package com.shadecode.student.desktop

import kotlinx.coroutines.CancellationException

data class DesktopFileErasureResult(
    val deletedRecords: Int,
    val unresolvedRecords: Int,
)

internal data class DesktopAccountErasureReport(
    val learnerId: String,
    val syncQuiesced: Boolean,
    val learningRecordsDeleted: Int,
    val studyPlanRecordsDeleted: Int,
    val reminderFileDeleted: Boolean,
    val credentialsCleared: Boolean,
    val unresolved: List<String>,
) {
    val localDataCleanupComplete: Boolean
        get() = syncQuiesced && reminderFileDeleted && credentialsCleared &&
            unresolved.none { it.startsWith("Local ") }
}

/**
 * Coordinates exact-owner desktop cleanup. The operation gate closes admission,
 * persists the pending marker, and cancels/joins registered learner work before
 * the additional sync-quiescence callback is allowed to approve local deletion.
 */
internal object DesktopAccountErasure {
    suspend fun erase(
        learnerId: String,
        localLearningStore: FileLocalLearningStore,
        studyPlanStore: FileStudyPlanStore,
        offlinePlannerStore: FileStudyPlanStore,
        reminderStore: FileStudyReminderStore,
        credentialVault: ProtectedCredentialVault?,
        sessionProvider: SupabaseDesktopSessionProvider?,
        operationGate: DesktopLearnerOperationGate,
        quiesceSync: suspend (String) -> Boolean,
    ): DesktopAccountErasureReport {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        val operationsQuiesced = try {
            operationGate.quiesce(learnerId)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
        val syncQuiesced = operationsQuiesced && try {
            quiesceSync(learnerId)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
        val quiesced = operationsQuiesced && syncQuiesced
        if (!quiesced) {
            return DesktopAccountErasureReport(
                learnerId, false, 0, 0, false, false,
                listOf("Local sync was not confirmed stopped; desktop erasure was not started."),
            )
        }

        val learning = runCatching { localLearningStore.eraseLearner(learnerId) }
            .getOrElse { DesktopFileErasureResult(0, 1) }
        val plans = listOf(studyPlanStore, offlinePlannerStore).map {
            runCatching { it.eraseLearner(learnerId) }
                .getOrElse { DesktopFileErasureResult(0, 1) }
        }
        val remindersDeleted = runCatching { reminderStore.eraseLearner(learnerId) }.getOrDefault(false)
        val credentialsCleared = try {
            when {
                sessionProvider != null -> sessionProvider.eraseLearner(learnerId)
                credentialVault != null -> credentialVault.clearForLearner(learnerId)
                else -> true
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }

        val unresolved = buildList {
            if (learning.unresolvedRecords > 0) {
                add("Local learning cache contains ${learning.unresolvedRecords} unreadable record(s); preserved for ownership review.")
            }
            val planUnresolved = plans.sumOf { it.unresolvedRecords }
            if (planUnresolved > 0) {
                add("Local study-plan storage contains $planUnresolved unreadable record(s); preserved for ownership review.")
            }
            if (!remindersDeleted) add("Local study reminders could not be confirmed deleted.")
            if (!credentialsCleared) add("Local protected credentials could not be confirmed cleared for this learner.")
            add("Device backups and copies on other devices require separate retention handling.")
            add("Server records and external processor copies are outside this desktop-local operation.")
        }

        return DesktopAccountErasureReport(
            learnerId = learnerId,
            syncQuiesced = true,
            learningRecordsDeleted = learning.deletedRecords,
            studyPlanRecordsDeleted = plans.sumOf { it.deletedRecords },
            reminderFileDeleted = remindersDeleted,
            credentialsCleared = credentialsCleared,
            unresolved = unresolved,
        )
    }
}
