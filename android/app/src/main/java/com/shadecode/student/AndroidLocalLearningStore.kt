package com.shadecode.student

import android.content.Context
import androidx.room.withTransaction
import com.shadecode.student.core.CachedLesson
import com.shadecode.student.core.LearningProgress
import com.shadecode.student.core.LocalLearningStore
import org.json.JSONArray
import org.json.JSONObject

/**
 * Android adapter for the shared local-learning contract.
 *
 * The database is opened for exactly one authenticated learner. The learner id is
 * checked on every operation as a second boundary on top of the per-learner Room
 * database filename. Credentials never enter this adapter.
 */
class AndroidLocalLearningStore private constructor(
    private val learnerId: String,
    private val database: NativeDatabase,
    private val scheduleSync: (() -> Unit)?,
) : LocalLearningStore {

    constructor(context: Context, learnerId: String) : this(
        requireLearnerId(learnerId),
        NativeDatabase.get(context.applicationContext, learnerId),
        { NativeSyncWorker.schedule(context.applicationContext) },
    )

    internal constructor(database: NativeDatabase, learnerId: String, inMemoryTestDatabase: Boolean) : this(
        requireLearnerId(learnerId),
        database,
        null,
    ) {
        require(inMemoryTestDatabase) { "The secondary constructor is reserved for isolated tests." }
    }

    override suspend fun saveLesson(lesson: CachedLesson) {
        requireOwner(lesson.learnerId)
        require(lesson.subjectId.isNotBlank()) { "A cached lesson must have a subject id." }
        database.withTransaction {
            // Read and replace inside one transaction so a concurrent content refresh
            // cannot interleave between metadata preservation and the cache write.
            val previous = database.lessons().all().firstOrNull { it.id == lesson.lessonId }
            database.lessons().replaceAll(
                listOf(
                    NativeLessonEntity(
                        id = lesson.lessonId,
                        subjectId = lesson.subjectId,
                        topic = lesson.title,
                        title = lesson.title,
                        description = previous?.description.orEmpty(),
                        difficulty = previous?.difficulty ?: "medium",
                        blocksJson = lesson.content.toNativeBlocksJson(),
                        progress = previous?.progress ?: 0f,
                        updatedAt = lesson.cachedAtEpochMillis,
                        contentVersion = lesson.contentVersion,
                        cachedAtEpochMillis = lesson.cachedAtEpochMillis,
                    ),
                ),
            )
        }
    }

    override suspend fun getLesson(learnerId: String, lessonId: String): CachedLesson? {
        requireOwner(learnerId)
        val lesson = database.lessons().all().firstOrNull { it.id == lessonId } ?: return null
        return lesson.toCachedLesson(this.learnerId)
    }

    override suspend fun listCachedLessons(learnerId: String): List<CachedLesson> {
        requireOwner(learnerId)
        return database.lessons().all().map { it.toCachedLesson(this.learnerId) }
    }

    override suspend fun saveProgress(progress: LearningProgress) {
        requireOwner(progress.learnerId)
        database.withTransaction {
            val previous = database.progress().get(learnerId, progress.lessonId)
            val isCompleted = previous?.completed == true || progress.completed
            val monotonicProgress = if (isCompleted) {
                1f
            } else {
                maxOf(previous?.progress ?: 0f, progress.progress).coerceIn(0f, 1f)
            }
            val nextRevision = maxOf(previous?.revision ?: 0L, progress.revision) + 1L
            database.progress().save(
                NativeLessonProgressEntity(
                    accountId = learnerId,
                    lessonId = progress.lessonId,
                    subjectId = database.lessons().all().firstOrNull { it.id == progress.lessonId }?.subjectId
                        ?: "uncategorized",
                    progress = monotonicProgress,
                    completed = isCompleted,
                    updatedAt = maxOf(
                        System.currentTimeMillis(),
                        progress.updatedAtEpochMillis,
                        previous?.updatedAt ?: 0L,
                    ),
                    lastSectionId = progress.lastSectionId ?: previous?.lastSectionId,
                    revision = nextRevision,
                    syncPending = true,
                ),
            )
            // The progress snapshot and its upload instruction are committed in
            // the same Room transaction. A crash cannot leave one without the other.
            database.sync().enqueueLatestLessonProgress(
                NativePendingSyncEntity(
                    operation = "lesson_progress",
                    accountId = learnerId,
                    operationId = "lesson-progress:${progress.lessonId}:$nextRevision",
                    payload = JSONObject()
                        .put("lessonId", progress.lessonId)
                        .put("progress", monotonicProgress)
                        .put("revision", nextRevision)
                        .toString(),
                ),
            )
        }
        scheduleSync?.invoke()
    }

    override suspend fun getProgress(learnerId: String, lessonId: String): LearningProgress? {
        requireOwner(learnerId)
        return database.progress().get(this.learnerId, lessonId)?.toLearningProgress()
    }

    override suspend fun listProgress(learnerId: String): List<LearningProgress> {
        requireOwner(learnerId)
        return database.progress().allForAccount(this.learnerId).map { it.toLearningProgress() }
    }

    override suspend fun listPendingProgress(learnerId: String): List<LearningProgress> {
        requireOwner(learnerId)
        return database.progress().allForAccount(this.learnerId)
            .asSequence()
            .filter { it.syncPending }
            .map { it.toLearningProgress() }
            .toList()
    }

    override suspend fun acknowledgeProgressSync(
        learnerId: String,
        lessonId: String,
        revision: Long,
    ): Boolean {
        requireOwner(learnerId)
        return database.withTransaction {
            val current = database.progress().get(this.learnerId, lessonId) ?: return@withTransaction false
            if (!current.syncPending || current.revision != revision) return@withTransaction false
            database.progress().save(current.copy(syncPending = false))
            // Retire only the outbox instruction for this exact acknowledged revision.
            // A newer revision has a different operationId and must remain queued.
            database.sync().deleteLessonProgressRevision(
                this.learnerId,
                "lesson-progress:$lessonId:$revision",
            )
            true
        }
    }

    private fun requireOwner(requestedLearnerId: String) {
        require(requestedLearnerId == learnerId) {
            "This local learning store is bound to a different learner."
        }
    }

    private fun NativeLessonEntity.toCachedLesson(owner: String) = CachedLesson(
        learnerId = owner,
        lessonId = id,
        title = title,
        content = blocksJson.fromNativeBlocksJson(),
        contentVersion = contentVersion.ifBlank { updatedAt.toString() },
        cachedAtEpochMillis = cachedAtEpochMillis,
        subjectId = subjectId,
    )

    private fun String.toNativeBlocksJson(): String {
        // Preserve already-structured native lessons byte-for-byte. Plain shared
        // text is wrapped as one normal reader block rather than weakening the
        // native JSON parser's malformed-input behaviour.
        if (runCatching { JSONArray(this) }.isSuccess) return this
        return JSONArray()
            .put(JSONObject().put("type", "shared_text").put("content", this))
            .toString()
    }

    private fun String.fromNativeBlocksJson(): String {
        val blocks = runCatching { JSONArray(this) }.getOrNull() ?: return this
        if (blocks.length() != 1) return this
        val first = blocks.optJSONObject(0) ?: return this
        return if (first.optString("type") == "shared_text") first.optString("content") else this
    }

    private fun NativeLessonProgressEntity.toLearningProgress() = LearningProgress(
        learnerId = accountId,
        lessonId = lessonId,
        completed = completed,
        lastSectionId = lastSectionId,
        updatedAtEpochMillis = updatedAt,
        revision = revision,
        progress = progress,
        syncPending = syncPending,
    )

    companion object {
        private fun requireLearnerId(value: String): String {
            require(value.isNotBlank()) { "An authenticated learner is required for local learning storage." }
            return value
        }
    }
}
