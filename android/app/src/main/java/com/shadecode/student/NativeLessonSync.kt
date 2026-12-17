package com.shadecode.student

import org.json.JSONObject
import java.util.UUID

internal const val NATIVE_LESSON_CHANGE_PAGE_SIZE = 100

internal class NativeContentSyncPausedException : Exception()

internal fun nativeLessonUpdatedAtMillis(value: String, fallback: Long): Long =
    runCatching { java.time.Instant.parse(value).toEpochMilli() }.getOrDefault(fallback)

internal fun nativeLessonPageLimit(offset: Int, pageSize: Int, maxRows: Int): Int {
    require(offset >= 0 && pageSize > 0 && maxRows > 0 && offset <= maxRows)
    return if (offset == maxRows) 1 else minOf(pageSize, maxRows - offset)
}

internal fun nativeLessonSnapshotOverflowed(offset: Int, returnedRows: Int, maxRows: Int): Boolean =
    offset == maxRows && returnedRows > 0

/** Build a PostgREST keyset filter for order=updated_at.desc,id.asc. */
internal fun nativeLessonKeysetFilter(updatedAt: String, id: String): String {
    require(updatedAt.isNotBlank() && id.isNotBlank())
    val timestamp = java.net.URLEncoder.encode(updatedAt, Charsets.UTF_8.name())
    val lessonId = java.net.URLEncoder.encode(id, Charsets.UTF_8.name())
    val expression = "(updated_at.lt.$timestamp,and(updated_at.eq.$timestamp,id.gt.$lessonId))"
    return "&or=" + java.net.URLEncoder.encode(expression, Charsets.UTF_8.name())
}

private val CANONICAL_UUID = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

internal fun isCloudBackedNativeLessonId(value: String): Boolean =
    CANONICAL_UUID.matches(value) && runCatching { UUID.fromString(value) }.isSuccess

internal fun nativeLessonReadableBlockCount(blocksJson: String): Int = runCatching {
    val blocks = org.json.JSONArray(blocksJson)
    (0 until blocks.length()).count { index ->
        val block = blocks.optJSONObject(index) ?: return@count false
        listOf("content", "text", "body", "explanation", "description")
            .any { key -> block.optString(key).isNotBlank() }
    }
}.getOrDefault(0)

internal fun nativeLessonHasReadableContent(blocksJson: String): Boolean =
    nativeLessonReadableBlockCount(blocksJson) > 0

internal fun nativeGeneratedLessonHasMinimumContent(blocksJson: String): Boolean =
    nativeLessonReadableBlockCount(blocksJson) >= 8


internal fun normalizeNativeLessonDifficulty(value: String): String =
    value.trim().lowercase().takeIf { it in setOf("easy", "medium", "hard") } ?: "medium"

internal fun nativeLessonProgressToDatabasePercentage(progress: Float): Int =
    (progress.coerceIn(0f, 1f) * 100f).let { kotlin.math.round(it).toInt() }

internal data class NativeLessonSyncPayload(
    val id: String,
    val subjectId: String,
    val topic: String,
    val title: String,
    val description: String,
    val difficulty: String,
    val blocksJson: String,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("subjectId", subjectId)
        .put("topic", topic)
        .put("title", title)
        .put("description", description)
        .put("difficulty", difficulty)
        .put("blocksJson", blocksJson)
}

/** Build the durable, account-scoped WorkManager payload for a generated cloud lesson. */
internal fun buildNativeLessonSyncPayload(lesson: NativeLessonEntity): NativeLessonSyncPayload {
    require(isCloudBackedNativeLessonId(lesson.id)) { "Only cloud-backed lesson IDs can be queued." }
    require(isCloudBackedNativeLessonId(lesson.subjectId)) { "A valid subject is required before the lesson can sync." }
    val blocks = lesson.blocksJson.trim()
    require(blocks.length > 2 && blocks.startsWith("[") && blocks.endsWith("]")) {
        "The saved lesson has no valid block content."
    }
    return NativeLessonSyncPayload(
        id = lesson.id,
        subjectId = lesson.subjectId,
        topic = lesson.topic.take(500),
        title = lesson.title.take(255),
        description = lesson.description.take(1000),
        difficulty = normalizeNativeLessonDifficulty(lesson.difficulty),
        blocksJson = blocks,
    )
}
