package com.shadecode.student

/**
 * Matches a requested dashboard focus topic against a cached lesson's topic
 * or title. Matching is case-insensitive and permits a requested topic to be
 * a phrase within the saved lesson metadata.
 */
internal fun nativeLessonMatchesRequestedTopic(
    lessonTopic: String,
    lessonTitle: String,
    requestedTopic: String,
): Boolean {
    val requested = requestedTopic.trim()
    if (requested.isBlank()) return false
    return lessonTopic.contains(requested, ignoreCase = true) ||
        lessonTitle.contains(requested, ignoreCase = true)
}
