package com.shadecode.student.core

/** Cross-platform learner identity. Keep this free of Android, Compose and backend types. */
data class LearnerIdentity(val id: String, val displayName: String) {
    init {
        require(id.isNotBlank()) { "Learner id must not be blank" }
        require(displayName.isNotBlank()) { "Display name must not be blank" }
    }
}

/** Internet reachability is not the same as service availability. */
enum class ConnectivityState { ONLINE, OFFLINE, UNKNOWN }

/** A local-first operation awaiting remote acknowledgement. */
data class PendingOperation(
    val id: String,
    val learnerId: String,
    val type: String,
    val createdAtEpochMillis: Long,
) {
    init {
        require(id.isNotBlank()) { "Operation id must not be blank" }
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        require(type.isNotBlank()) { "Operation type must not be blank" }
        require(createdAtEpochMillis >= 0) { "Creation time cannot be negative" }
    }
}


/** Immutable lesson material that has been deliberately cached for offline reading. */
data class CachedLesson(
    val learnerId: String,
    val lessonId: String,
    val title: String,
    val content: String,
    val contentVersion: String,
    val cachedAtEpochMillis: Long,
    /** Subject ownership for native catalogues; legacy stores may use the uncategorised bucket. */
    val subjectId: String = "uncategorized",
) {
    init {
        require(learnerId.isNotBlank()) { "Cached lesson must belong to a learner" }
        require(lessonId.isNotBlank()) { "Lesson id must not be blank" }
        require(title.isNotBlank()) { "Lesson title must not be blank" }
        require(contentVersion.isNotBlank()) { "Content version must not be blank" }
        require(subjectId.isNotBlank()) { "Subject id must not be blank" }
        require(cachedAtEpochMillis >= 0) { "Cache time cannot be negative" }
    }
}

/** A learner's locally recorded progress. It is not considered remotely synced until acknowledged. */
data class LearningProgress(
    val learnerId: String,
    val lessonId: String,
    val completed: Boolean,
    val lastSectionId: String?,
    val updatedAtEpochMillis: Long,
    val revision: Long,
    /** Normalised completion fraction, monotonically increasing for a learner/lesson pair. */
    val progress: Float = if (completed) 1f else 0f,
    /** True until the server confirms this exact revision. */
    val syncPending: Boolean = false,
) {
    init {
        require(learnerId.isNotBlank()) { "Progress must belong to a learner" }
        require(lessonId.isNotBlank()) { "Lesson id must not be blank" }
        require(lastSectionId == null || lastSectionId.isNotBlank()) { "Section id cannot be blank" }
        require(updatedAtEpochMillis >= 0) { "Update time cannot be negative" }
        require(revision >= 0) { "Revision cannot be negative" }
        require(progress.isFinite() && progress in 0f..1f) { "Progress must be a finite fraction" }
        require(!completed || progress == 1f) { "Completed progress must equal 100%" }
    }
}

/**
 * Platform adapters implement durable local storage (Android database / Windows
 * application data). Implementations must scope every read and write by learnerId.
 */
interface LocalLearningStore {
    suspend fun saveLesson(lesson: CachedLesson)
    suspend fun getLesson(learnerId: String, lessonId: String): CachedLesson?
    /** Lists only this learner's cached lessons. Legacy adapters may return an empty list until implemented. */
    suspend fun listCachedLessons(learnerId: String): List<CachedLesson> = emptyList()
    suspend fun saveProgress(progress: LearningProgress)
    suspend fun getProgress(learnerId: String, lessonId: String): LearningProgress?
    /** Lists all saved progress for one learner, including acknowledged snapshots. */
    suspend fun listProgress(learnerId: String): List<LearningProgress> = emptyList()
    /** Durable coalesced queue: one latest progress snapshot per learner and lesson. */
    suspend fun listPendingProgress(learnerId: String): List<LearningProgress> = emptyList()
    /** Acknowledge only the exact revision that was uploaded. */
    suspend fun acknowledgeProgressSync(learnerId: String, lessonId: String, revision: Long): Boolean = false
}
