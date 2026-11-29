package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import kotlin.math.roundToInt

private val CANONICAL_UUID = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

internal fun isCloudBackedNativeLessonId(value: String): Boolean =
    CANONICAL_UUID.matches(value) && runCatching { UUID.fromString(value) }.isSuccess

internal fun normalizeNativeLessonDifficulty(value: String): String =
    value.trim().lowercase().takeIf { it in setOf("easy", "medium", "hard") } ?: "medium"

internal fun nativeLessonProgressToDatabasePercentage(progress: Float): Int =
    (progress.coerceIn(0f, 1f) * 100f).roundToInt()

/** Build the durable, account-scoped WorkManager payload for a generated cloud lesson. */
internal fun buildNativeLessonSyncPayload(lesson: NativeLessonEntity): JSONObject {
    require(isCloudBackedNativeLessonId(lesson.id)) { "Only cloud-backed lesson IDs can be queued." }
    require(isCloudBackedNativeLessonId(lesson.subjectId)) { "A valid subject is required before the lesson can sync." }
    val blocks = runCatching { JSONArray(lesson.blocksJson) }
        .getOrElse { throw IllegalArgumentException("The saved lesson content is invalid.") }
    require(blocks.length() > 0) { "The saved lesson has no content and cannot sync." }
    return JSONObject()
        .put("id", lesson.id)
        .put("subjectId", lesson.subjectId)
        .put("topic", lesson.topic.take(500))
        .put("title", lesson.title.take(255))
        .put("description", lesson.description.take(1000))
        .put("difficulty", normalizeNativeLessonDifficulty(lesson.difficulty))
        .put("blocksJson", blocks.toString())
}
