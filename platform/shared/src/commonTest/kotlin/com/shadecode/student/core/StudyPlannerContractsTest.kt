package com.shadecode.student.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class StudyPlannerContractsTest {
    @Test
    fun offlineCompletionSurvivesMergeWithOlderRemoteSnapshot() {
        val local = StudyPlanProgressSnapshot(
            learnerId = "learner-a",
            planId = "plan-1",
            completedSessionIds = setOf("session-1", "session-2"),
            completedAtEpochMillisBySession = mapOf("session-1" to 1_200L),
            actualDurationMinutesBySession = mapOf("session-1" to 35),
            revision = 4,
            updatedAtEpochMillis = 1_300L,
        )
        val remote = StudyPlanProgressSnapshot(
            learnerId = "learner-a",
            planId = "plan-1",
            completedSessionIds = setOf("session-1"),
            completedAtEpochMillisBySession = mapOf("session-1" to 1_100L),
            actualDurationMinutesBySession = mapOf("session-1" to 30),
            revision = 3,
            updatedAtEpochMillis = 1_150L,
        )

        val merged = mergeStudyPlanProgress(local, remote)

        assertEquals(setOf("session-1", "session-2"), merged.completedSessionIds)
        assertEquals(1_200L, merged.completedAtEpochMillisBySession["session-1"])
        assertEquals(35, merged.actualDurationMinutesBySession["session-1"])
        assertEquals(5L, merged.revision)
        assertEquals(1_300L, merged.updatedAtEpochMillis)
    }

    @Test
    fun progressFromDifferentLearnersCannotBeMerged() {
        val local = snapshot(learnerId = "learner-a")
        val remote = snapshot(learnerId = "learner-b")

        assertFailsWith<IllegalArgumentException> {
            mergeStudyPlanProgress(local, remote)
        }
    }

    @Test
    fun planRejectsSessionsOwnedByAnotherLearner() {
        val session = StudySession(
            id = "session-1",
            learnerId = "learner-b",
            planId = "plan-1",
            title = "Algebra",
            subject = "Mathematics",
            topic = null,
            startsAtEpochMillis = 10_000L,
            durationMinutes = 45,
        )

        assertFailsWith<IllegalArgumentException> {
            StudyPlanSnapshot(
                id = "plan-1",
                learnerId = "learner-a",
                title = "Weekly plan",
                timeZoneId = "Africa/Harare",
                revision = 0,
                updatedAtEpochMillis = 1_000L,
                sessions = listOf(session),
            )
        }
    }

    @Test
    fun completedSessionRequiresCompletionTimestampOnlyWhenCompleted() {
        assertFailsWith<IllegalArgumentException> {
            StudySession(
                id = "session-1",
                learnerId = "learner-a",
                planId = "plan-1",
                title = "Mechanics",
                subject = "Physics",
                topic = null,
                startsAtEpochMillis = 10_000L,
                durationMinutes = 45,
                state = StudySessionState.SCHEDULED,
                completedAtEpochMillis = 12_000L,
            )
        }
    }

    private fun snapshot(learnerId: String) = StudyPlanProgressSnapshot(
        learnerId = learnerId,
        planId = "plan-1",
        completedSessionIds = emptySet(),
        completedAtEpochMillisBySession = emptyMap(),
        actualDurationMinutesBySession = emptyMap(),
        revision = 0,
        updatedAtEpochMillis = 0,
    )
}
