package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

internal data class NativeTeacherTutorialSummary(
    val id: String,
    val title: String,
    val subject: String,
    val topic: String,
    val summary: String,
    val publishedAt: Long,
    val version: Int,
    val cachedVersion: Int = 0,
)

internal fun isNativeTeacherTutorialId(id: String): Boolean =
    id.startsWith("local:teacher-tutorial:")

internal fun parseNativeTeacherTutorialSummaries(
    json: String,
    selectedSubject: String,
): List<NativeTeacherTutorialSummary> = runCatching {
    val rows = JSONArray(json)
    buildList {
        for (index in 0 until rows.length()) {
            val row = rows.optJSONObject(index) ?: continue
            val id = row.optString("id").takeIf { it.matches(Regex("^[0-9a-fA-F-]{36}$")) } ?: continue
            val subject = row.optString("subject").trim()
            if (NativeSubjectMatcher.key(subject) != NativeSubjectMatcher.key(selectedSubject)) continue
            val publishedAt = row.optString("published_at").let {
                runCatching { java.time.Instant.parse(it).toEpochMilli() }.getOrDefault(0L)
            }
            add(
                NativeTeacherTutorialSummary(
                    id = id,
                    title = row.optString("title").ifBlank { "Teacher tutorial" },
                    subject = subject,
                    topic = row.optString("topic").takeUnless { it == "null" }.orEmpty(),
                    summary = row.optString("summary").takeUnless { it == "null" }.orEmpty(),
                    publishedAt = publishedAt,
                    version = row.optInt("version", 1).coerceAtLeast(1),
                ),
            )
        }
    }.sortedByDescending { it.publishedAt }
}.getOrDefault(emptyList())

internal fun parseNativeTeacherTutorialDetail(
    json: String,
    expectedSubject: String,
    subjectId: String,
): NativeLessonEntity? = runCatching {
    val row = JSONArray(json).optJSONObject(0) ?: return null
    val id = row.optString("id").takeIf { it.matches(Regex("^[0-9a-fA-F-]{36}$")) } ?: return null
    val subject = row.optString("subject").trim()
    if (NativeSubjectMatcher.key(subject) != NativeSubjectMatcher.key(expectedSubject)) return null

    val authorId = row.optString("author_id").trim()
    val sourceBlocks = row.optJSONArray("blocks") ?: JSONArray()
    val supported = JSONArray()
    var skippedMedia = false
    for (index in 0 until sourceBlocks.length()) {
        val block = sourceBlocks.optJSONObject(index) ?: continue
        val type = block.optString("type")
        val hasVisual = block.optJSONObject("visual") != null
        val storagePath = block.optString("storagePath").takeUnless { it == "null" }.orEmpty()
        val supportedImage = type in setOf("image", "diagram", "sketch") &&
            isSafeNativeTeacherMediaPath(storagePath, authorId, id)
        if (type == "text" || type == "concept" || type == "explanation" ||
            (type == "graph" && hasVisual) || supportedImage) {
            supported.put(block)
        } else if (type in setOf("image", "diagram", "sketch", "video", "audio", "table", "graph")) {
            skippedMedia = true
        }
    }
    if (supported.length() == 0) return null
    if (skippedMedia) {
        supported.put(
            JSONObject()
                .put("type", "concept")
                .put("title", "About this tutorial")
                .put("content", "Some teacher media blocks are not yet supported in the native offline reader. The available text and vector diagrams are shown here."),
        )
    }
    if (supported.length() == 0) return null

    val publishedAt = row.optString("published_at").let {
        runCatching { java.time.Instant.parse(it).toEpochMilli() }.getOrDefault(System.currentTimeMillis())
    }
    NativeLessonEntity(
        id = "local:teacher-tutorial:$id",
        subjectId = subjectId,
        topic = row.optString("topic").takeUnless { it == "null" }.orEmpty(),
        title = row.optString("title").ifBlank { "Teacher tutorial" },
        description = row.optString("summary").takeUnless { it == "null" }.orEmpty(),
        difficulty = "medium",
        blocksJson = supported.toString(),
        progress = 0f,
        updatedAt = publishedAt,
        teacherTutorialVersion = row.optInt("version", 1).coerceAtLeast(1),
    )
}.getOrNull()

internal fun isSafeNativeTeacherMediaObjectPath(path: String): Boolean {
    if (path.length !in 1..500 || path.contains('\\') || path.contains('?') || path.contains('#')) return false
    val parts = path.split('/')
    if (parts.size < 3 || parts.any { it.isBlank() || it == "." || it == ".." }) return false
    if (!parts[0].matches(Regex("^[0-9a-fA-F-]{36}$")) ||
        !parts[1].matches(Regex("^[0-9a-fA-F-]{36}$"))) return false
    val extension = parts.last().substringAfterLast('.', "").lowercase()
    return extension in setOf("jpg", "jpeg", "png", "webp")
}

internal fun isSafeNativeTeacherMediaPath(path: String, authorId: String, tutorialId: String): Boolean =
    isSafeNativeTeacherMediaObjectPath(path) &&
        path.startsWith("$authorId/$tutorialId/") &&
        authorId.matches(Regex("^[0-9a-fA-F-]{36}$")) &&
        tutorialId.matches(Regex("^[0-9a-fA-F-]{36}$"))

internal fun nativeTeacherTutorialQueryValue(value: String): String =
    URLEncoder.encode(value, StandardCharsets.UTF_8.toString()).replace("+", "%20")
