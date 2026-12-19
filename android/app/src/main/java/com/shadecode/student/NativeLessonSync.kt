package com.shadecode.student

import org.json.JSONObject
import java.util.UUID

internal const val NATIVE_LESSON_CHANGE_PAGE_SIZE = 100
internal const val NATIVE_FULL_SUBJECT_SNAPSHOT_TOPIC = "__full_subject_snapshot__"

internal class NativeContentSyncPausedException : Exception()

/** Durable cursor state for a topic snapshot page. */
internal data class NativeLessonPackPage(
    val lessons: List<NativeLessonEntity>,
    val scannedRows: Long,
    val cursorUpdatedAt: String?,
    val cursorId: String?,
    val complete: Boolean,
    /** Compressed (or identity-encoded) response-body bytes read for this page; excludes HTTP headers. */
    val responseBodyBytes: Long = 0L,
)

internal fun nativeLessonPackCheckpointMatches(savedRevision: Long, currentRevision: Long): Boolean =
    savedRevision >= 0 && savedRevision == currentRevision

/** Stable digest for staged lesson payloads, independent of database row order. */
internal fun nativeLessonStagingDigest(lessons: List<NativeLessonEntity>): String {
    val digest = java.security.MessageDigest.getInstance("SHA-256")
    lessons.sortedBy { it.id }.forEach { lesson ->
        val fields = listOf(
            lesson.id, lesson.subjectId, lesson.topic, lesson.title, lesson.description,
            lesson.difficulty, lesson.blocksJson, lesson.progress.toRawBits().toString(),
            lesson.updatedAt.toString(), lesson.teacherTutorialVersion.toString(),
        )
        fields.forEach { field ->
            val bytes = field.toByteArray(Charsets.UTF_8)
            digest.update(java.nio.ByteBuffer.allocate(Int.SIZE_BYTES).putInt(bytes.size).array())
            digest.update(bytes)
        }
    }
    return digest.digest().joinToString("") { byte -> (byte.toInt() and 0xff).toString(16).padStart(2, '0') }
}

internal val NATIVE_EMPTY_LESSON_STAGING_DIGEST: String = nativeLessonStagingDigest(emptyList())

internal fun nativeLessonStagingPageChainDigest(previousDigest: String, pageIndex: Int, lessonCount: Long, pageDigest: String): String {
    require(previousDigest.isNotBlank() && pageIndex >= 0 && lessonCount > 0L && pageDigest.isNotBlank())
    val digest = java.security.MessageDigest.getInstance("SHA-256")
    listOf(previousDigest, pageIndex.toString(), lessonCount.toString(), pageDigest).forEach { field ->
        val bytes = field.toByteArray(Charsets.UTF_8)
        digest.update(java.nio.ByteBuffer.allocate(Int.SIZE_BYTES).putInt(bytes.size).array())
        digest.update(bytes)
    }
    return digest.digest().joinToString("") { byte -> (byte.toInt() and 0xff).toString(16).padStart(2, '0') }
}

internal fun nativeLessonPackCursorIsValid(scannedRows: Long, cursorUpdatedAt: String?, cursorId: String?): Boolean {
    if (scannedRows < 0L) return false
    return if (scannedRows == 0L) cursorUpdatedAt == null && cursorId == null
    else !cursorUpdatedAt.isNullOrBlank() && !cursorId.isNullOrBlank()
}

/** Enforce the server's updated_at DESC, id ASC keyset ordering at the durable Room boundary. */
internal fun nativeLessonPackCursorAdvances(previousUpdatedAt: String?, previousId: String?, nextUpdatedAt: String?, nextId: String?): Boolean {
    if (nextUpdatedAt.isNullOrBlank() || nextId.isNullOrBlank()) return false
    val nextInstant = runCatching { java.time.Instant.parse(nextUpdatedAt) }.getOrNull() ?: return false
    if (previousUpdatedAt == null && previousId == null) return true
    if (previousUpdatedAt.isNullOrBlank() || previousId.isNullOrBlank()) return false
    val previousInstant = runCatching { java.time.Instant.parse(previousUpdatedAt) }.getOrNull() ?: return false
    return nextInstant.isBefore(previousInstant) || (nextInstant == previousInstant && nextId.compareTo(previousId, ignoreCase = true) > 0)
}

internal fun nativeLessonUpdatedAtMillis(value: String, fallback: Long): Long =
    runCatching { java.time.Instant.parse(value).toEpochMilli() }.getOrDefault(fallback)

/** Build a PostgREST keyset filter for order=updated_at.desc,id.asc. */
internal fun nativeLessonKeysetFilter(updatedAt: String, id: String): String {
    require(updatedAt.isNotBlank() && id.isNotBlank())
    // Encode the complete PostgREST filter exactly once. Pre-encoding the
    // timestamp here would double-encode percent escapes and break offset cursors.
    val expression = "(updated_at.lt.$updatedAt,and(updated_at.eq.$updatedAt,id.gt.$id))"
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

/** Parse one snapshot row without silently dropping malformed or unreadable lessons. */
internal fun parseNativeLessonSnapshotRow(
    row: JSONObject,
    expectedSubjectId: String,
    expectedTopic: String?,
): NativeLessonEntity {
    require(expectedSubjectId.isNotBlank())
    val id = row.optString("id").takeIf { it.isNotBlank() && it != "null" }
        ?: throw IllegalArgumentException("The lesson snapshot row is missing its ID.")
    val subjectId = row.optString("subject_id").takeIf { it.isNotBlank() && it != "null" }
        ?: throw IllegalArgumentException("The lesson snapshot row is missing its subject ID.")
    require(subjectId == expectedSubjectId) { "The lesson snapshot returned a row for another subject." }
    val topic = row.optString("topic").takeIf { it != "null" }.orEmpty()
    if (!expectedTopic.isNullOrBlank()) {
        require(topic == expectedTopic) { "The lesson snapshot returned a row outside the requested topic." }
    }
    val blocksJson = row.opt("blocks")?.toString() ?: "[]"
    require(nativeLessonHasReadableContent(blocksJson)) {
        "The lesson snapshot returned unreadable content; keep the previous offline pack and retry."
    }
    val updatedAt = row.optString("updated_at").takeIf { it.isNotBlank() && it != "null" }
        ?: throw IllegalArgumentException("The lesson snapshot row is missing its update timestamp.")
    val updatedAtMillis = nativeLessonUpdatedAtMillis(updatedAt, Long.MIN_VALUE)
    require(updatedAtMillis != Long.MIN_VALUE) { "The lesson snapshot row has an invalid update timestamp." }
    val rawProgress = row.optDouble("progress", 0.0)
    val normalizedProgress = if (rawProgress > 1.0) rawProgress / 100.0 else rawProgress
    return NativeLessonEntity(
        id = id,
        subjectId = subjectId,
        topic = topic,
        title = row.optString("title").ifBlank { topic },
        description = row.optString("description"),
        difficulty = row.optString("difficulty").ifBlank { "standard" },
        blocksJson = blocksJson,
        progress = normalizedProgress.toFloat().coerceIn(0f, 1f),
        updatedAt = updatedAtMillis,
    )
}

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


internal fun parseNativeLessonTopicCatalog(rows: org.json.JSONArray): List<String> {
    val topics = linkedSetOf<String>()
    for (index in 0 until rows.length()) {
        val topic = rows.optJSONObject(index)?.optString("topic")?.trim().orEmpty()
        if (topic.isNotBlank() && topic != "null") topics += topic
    }
    return topics.sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it })
}

internal fun nativePostgrestQuotedValue(value: String): String =
    "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

internal fun nativeLessonTopicCatalogCursorFilter(topic: String, id: String): String {
    require(id.isNotBlank())
    val quotedTopic = nativePostgrestQuotedValue(topic)
    val expression = "(topic.gt.$quotedTopic,and(topic.eq.$quotedTopic,id.gt.$id))"
    return "&or=" + java.net.URLEncoder.encode(expression, "UTF-8").replace("+", "%20")
}

internal fun nativeLessonTopicFilter(topic: String): String =
    "&topic=eq." + java.net.URLEncoder.encode(nativePostgrestQuotedValue(topic), "UTF-8").replace("+", "%20")

internal fun nativeLessonManifestCountMatches(scannedRows: Long, expectedCount: Long): Boolean =
    scannedRows >= 0L && expectedCount >= 0L && scannedRows == expectedCount

internal data class NativeLessonTopicManifest(
    val topic: String,
    val lessonCount: Long,
    val estimatedBytes: Long,
)

internal fun parseNativeLessonTopicManifest(rows: org.json.JSONArray, maxTopics: Int = 500): List<NativeLessonTopicManifest> {
    require(maxTopics in 1..500)
    require(rows.length() <= maxTopics) { "This subject has too many topics for one compact catalogue. Narrow the subject selection." }
    val manifests = mutableListOf<NativeLessonTopicManifest>()
    val seen = mutableSetOf<String>()
    for (index in 0 until rows.length()) {
        val row = rows.optJSONObject(index) ?: error("The topic catalogue contains an invalid row.")
        val topic = row.optString("topic").trim()
        val count = row.optLong("lesson_count", -1L)
        val bytes = row.optLong("estimated_bytes", -1L)
        require(topic.isNotBlank() && topic != "null" && seen.add(topic)) {
            "The topic catalogue contains a duplicate or empty topic."
        }
        require(count > 0 && bytes >= 0) { "The topic catalogue contains invalid size metadata." }
        manifests += NativeLessonTopicManifest(topic, count, bytes)
    }
    return manifests.sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.topic })
}

internal data class NativeLessonChangePage(
    val nextRevision: Long,
    val rowCount: Int,
    val lessons: List<NativeLessonEntity>,
    val deletedIds: List<String>,
)

/** Coalesce a revision page to each lesson's last state without losing tombstones. */
internal fun parseNativeLessonChanges(
    rows: org.json.JSONArray,
    subjectId: String,
    afterRevision: Long,
): NativeLessonChangePage {
    require(afterRevision >= 0)
    if (rows.length() == 0) {
        return NativeLessonChangePage(afterRevision, 0, emptyList(), emptyList())
    }

    val latestByLesson = linkedMapOf<String, org.json.JSONObject>()
    var nextRevision = afterRevision
    for (index in 0 until rows.length()) {
        val change = rows.getJSONObject(index)
        val revision = change.optLong("revision", -1L)
        val lessonId = change.optString("lesson_id")
        require(revision > nextRevision && lessonId.isNotBlank() && lessonId != "null") {
            "The lesson change feed returned an invalid cursor."
        }
        nextRevision = revision
        latestByLesson[lessonId] = change
    }

    val changedLessons = mutableListOf<NativeLessonEntity>()
    val deletedIds = mutableListOf<String>()
    for ((lessonId, change) in latestByLesson) {
        val lesson = change.optJSONObject("lesson")
        if (change.optBoolean("deleted", false)) {
            deletedIds += lessonId
            continue
        }
        require(lesson != null) {
            "The lesson change feed omitted a non-deletion payload; keep the cursor unchanged and retry."
        }
        val payloadId = lesson.optString("id")
        val payloadSubjectId = lesson.optString("subject_id")
        require(payloadId == lessonId) {
            "The lesson change feed returned a payload for a different lesson."
        }
        require(payloadSubjectId == subjectId) {
            "The lesson change feed returned a payload for a different subject."
        }
        val blocksJson = lesson.opt("blocks")?.toString() ?: "[]"
        // Do not advance the durable cursor past unreadable content. Failing the
        // page preserves the prior offline copy and allows a corrected event to retry.
        require(nativeLessonHasReadableContent(blocksJson)) {
            "The lesson change feed returned unreadable content; keep the cursor unchanged and retry."
        }
        val updatedAt = lesson.optString("updated_at").takeIf { it.isNotBlank() && it != "null" }
            ?: throw IllegalArgumentException("The lesson change feed omitted the lesson update timestamp; keep the cursor unchanged and retry.")
        val updatedAtMillis = nativeLessonUpdatedAtMillis(updatedAt, Long.MIN_VALUE)
        require(updatedAtMillis != Long.MIN_VALUE) {
            "The lesson change feed returned an invalid update timestamp; keep the cursor unchanged and retry."
        }
        val rawProgress = lesson.optDouble("progress", 0.0)
        val normalizedProgress = if (rawProgress > 1.0) rawProgress / 100.0 else rawProgress
        changedLessons += NativeLessonEntity(
            id = payloadId,
            subjectId = payloadSubjectId,
            topic = lesson.optString("topic"),
            title = lesson.optString("title").ifBlank { lesson.optString("topic") },
            description = lesson.optString("description"),
            difficulty = lesson.optString("difficulty").ifBlank { "standard" },
            blocksJson = blocksJson,
            progress = normalizedProgress.toFloat().coerceIn(0f, 1f),
            updatedAt = updatedAtMillis,
        )
    }
    return NativeLessonChangePage(nextRevision, rows.length(), changedLessons, deletedIds)
}



/** A same-revision comparison of one topic download against its full-subject baseline. */
internal data class NativeLessonTransferComparison(
    val subjectId: String,
    val revision: Long,
    val topic: String,
    val topicBytes: Long,
    val subjectBytes: Long,
    /** Positive means the topic download transferred fewer response-body bytes. */
    val bytesSaved: Long,
    /** May be negative when the topic response was larger than the full snapshot. */
    val percentSaved: Double,
)

internal fun compareNativeLessonTransfers(
    topicPack: NativeLessonTransferMetricEntity,
    subjectSnapshot: NativeLessonTransferMetricEntity,
): NativeLessonTransferComparison? {
    if (topicPack.subjectId != subjectSnapshot.subjectId) return null
    if (topicPack.revision <= 0L || topicPack.revision != subjectSnapshot.revision) return null
    if (topicPack.transferKind != "topic_pack" || subjectSnapshot.transferKind != "subject_snapshot") return null
    if (topicPack.topic.isBlank() || subjectSnapshot.topic.isNotEmpty()) return null
    if (topicPack.responseBodyBytes <= 0L || subjectSnapshot.responseBodyBytes <= 0L) return null
    val saved = subjectSnapshot.responseBodyBytes - topicPack.responseBodyBytes
    return NativeLessonTransferComparison(
        subjectId = topicPack.subjectId,
        revision = topicPack.revision,
        topic = topicPack.topic,
        topicBytes = topicPack.responseBodyBytes,
        subjectBytes = subjectSnapshot.responseBodyBytes,
        bytesSaved = saved,
        percentSaved = saved.toDouble() * 100.0 / subjectSnapshot.responseBodyBytes.toDouble(),
    )
}

/** A topic-pack page may proceed only while every local transfer guard remains satisfied. */
internal fun nativeLessonPackMayContinue(
    connected: Boolean,
    metered: Boolean,
    dataSaverEnabled: Boolean,
    explicitlyApprovedMetered: Boolean,
    countersSupported: Boolean,
    budgetReached: Boolean,
): Boolean =
    connected &&
        !dataSaverEnabled &&
        (!metered || explicitlyApprovedMetered) &&
        countersSupported &&
        !budgetReached
