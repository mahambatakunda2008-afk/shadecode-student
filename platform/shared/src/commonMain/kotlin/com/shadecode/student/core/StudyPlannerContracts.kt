package com.shadecode.student.core

/**
 * Platform-neutral study plan. The schedule is stored as epoch instants plus an
 * IANA time-zone ID so Windows and Android render the same intended session.
 */
data class StudyPlanSnapshot(
    val id: String,
    val learnerId: String,
    val title: String,
    val timeZoneId: String,
    val revision: Long,
    val updatedAtEpochMillis: Long,
    val sessions: List<StudySession>,
) {
    init {
        require(id.isNotBlank()) { "Study plan id must not be blank" }
        require(learnerId.isNotBlank()) { "Study plan must belong to a learner" }
        require(title.isNotBlank()) { "Study plan title must not be blank" }
        require(timeZoneId.isNotBlank()) { "Study plan time zone must not be blank" }
        require(revision >= 0) { "Study plan revision cannot be negative" }
        require(updatedAtEpochMillis >= 0) { "Study plan update time cannot be negative" }
        require(sessions.map { it.id }.distinct().size == sessions.size) {
            "Study plan session ids must be unique"
        }
        require(sessions.all { it.learnerId == learnerId && it.planId == id }) {
            "Every session must belong to this learner and plan"
        }
    }
}

enum class StudySessionState { SCHEDULED, COMPLETED, SKIPPED }

data class StudySession(
    val id: String,
    val learnerId: String,
    val planId: String,
    val title: String,
    val subject: String,
    val topic: String?,
    val startsAtEpochMillis: Long,
    val durationMinutes: Int,
    val state: StudySessionState = StudySessionState.SCHEDULED,
    val completedAtEpochMillis: Long? = null,
    val actualDurationMinutes: Int? = null,
) {
    init {
        require(id.isNotBlank() && learnerId.isNotBlank() && planId.isNotBlank()) {
            "Study session identity must not be blank"
        }
        require(title.isNotBlank() && subject.isNotBlank()) {
            "Study session title and subject must not be blank"
        }
        require(topic == null || topic.isNotBlank()) { "Study session topic cannot be blank" }
        require(startsAtEpochMillis >= 0) { "Study session start cannot be negative" }
        require(durationMinutes in 1..1440) { "Study session duration must be between 1 and 1440 minutes" }
        require(completedAtEpochMillis == null || completedAtEpochMillis >= 0) {
            "Completion time cannot be negative"
        }
        require(actualDurationMinutes == null || actualDurationMinutes in 1..1440) {
            "Actual duration must be between 1 and 1440 minutes"
        }
        require(state == StudySessionState.COMPLETED || completedAtEpochMillis == null) {
            "Only completed sessions may have a completion timestamp"
        }
    }
}

/** Durable, learner-scoped completion facts that can be merged safely after offline work. */
data class StudyPlanProgressSnapshot(
    val learnerId: String,
    val planId: String,
    val completedSessionIds: Set<String>,
    val completedAtEpochMillisBySession: Map<String, Long>,
    val actualDurationMinutesBySession: Map<String, Int>,
    val revision: Long,
    val updatedAtEpochMillis: Long,
) {
    init {
        require(learnerId.isNotBlank() && planId.isNotBlank()) { "Progress identity must not be blank" }
        require(revision >= 0 && updatedAtEpochMillis >= 0) { "Progress version and update time cannot be negative" }
        require(completedAtEpochMillisBySession.keys.all { it in completedSessionIds }) {
            "Completion timestamps must refer to completed sessions"
        }
        require(actualDurationMinutesBySession.keys.all { it in completedSessionIds }) {
            "Actual durations must refer to completed sessions"
        }
        require(completedAtEpochMillisBySession.values.all { it >= 0 }) {
            "Completion timestamps cannot be negative"
        }
        require(actualDurationMinutesBySession.values.all { it in 1..1440 }) {
            "Actual durations must be between 1 and 1440 minutes"
        }
    }
}

/**
 * Union completion facts from two devices. Completion is monotonic: an offline
 * completion cannot be erased by an older server snapshot. Local measurements
 * win when both snapshots contain the same session.
 */
fun mergeStudyPlanProgress(
    local: StudyPlanProgressSnapshot,
    remote: StudyPlanProgressSnapshot,
): StudyPlanProgressSnapshot {
    require(local.learnerId == remote.learnerId && local.planId == remote.planId) {
        "Cannot merge study progress belonging to different learners or plans"
    }
    val completed = local.completedSessionIds + remote.completedSessionIds
    return StudyPlanProgressSnapshot(
        learnerId = local.learnerId,
        planId = local.planId,
        completedSessionIds = completed,
        completedAtEpochMillisBySession = remote.completedAtEpochMillisBySession + local.completedAtEpochMillisBySession,
        actualDurationMinutesBySession = remote.actualDurationMinutesBySession + local.actualDurationMinutesBySession,
        revision = maxOf(local.revision, remote.revision) + 1,
        updatedAtEpochMillis = maxOf(local.updatedAtEpochMillis, remote.updatedAtEpochMillis),
    )
}
