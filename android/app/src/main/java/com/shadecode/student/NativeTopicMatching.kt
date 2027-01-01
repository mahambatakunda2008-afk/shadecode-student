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


/**
 * Result of resolving a dashboard review request against the lessons available
 * for the requested subject. A null lesson index means the topic should remain
 * in the Learn screen's generation field rather than opening an unrelated lesson.
 */
internal data class NativeTopicReviewResolution(
    val matchedLessonIndex: Int?,
    val generationTopic: String?,
)

internal fun resolveNativeTopicReview(
    selectedSubjectName: String?,
    requestedSubjectName: String,
    requestedTopic: String,
    lessons: List<Pair<String, String>>,
): NativeTopicReviewResolution? {
    val topic = requestedTopic.trim()
    if (topic.isBlank() || !selectedSubjectName.equals(requestedSubjectName, ignoreCase = true)) {
        return null
    }

    val matchingIndex = lessons.indexOfFirst { (lessonTopic, lessonTitle) ->
        nativeLessonMatchesRequestedTopic(lessonTopic, lessonTitle, topic)
    }.takeIf { it >= 0 }

    return NativeTopicReviewResolution(
        matchedLessonIndex = matchingIndex,
        generationTopic = if (matchingIndex == null) topic else null,
    )
}
