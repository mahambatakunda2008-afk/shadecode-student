package com.shadecode.student.desktop

import com.shadecode.student.core.StudyPlanProgressSnapshot
import com.shadecode.student.core.StudyPlanSnapshot
import com.shadecode.student.core.StudySession
import com.shadecode.student.core.StudySessionState
import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class FileStudyPlanStoreTest {
    @Test
    fun planAndProgressSurviveStoreRecreation() = withTempDirectory { root ->
        val store = FileStudyPlanStore(root)
        val plan = samplePlan()
        val progress = sampleProgress()

        runBlocking {
            store.savePlan(plan)
            store.saveProgress(progress)
        }

        val reopened = FileStudyPlanStore(root)
        runBlocking {
            assertEquals(plan, reopened.readPlan("learner-a"))
            assertEquals(progress, reopened.readProgress("learner-a", "plan-1"))
            assertNull(reopened.readPlan("learner-b"))
            assertNull(reopened.readProgress("learner-b", "plan-1"))
        }
    }

    @Test
    fun progressWritesMergeCompletionsWithoutLosingExistingFacts() = withTempDirectory { root ->
        val store = FileStudyPlanStore(root)
        val first = sampleProgress().copy(
            completedSessionIds = setOf("session-1"),
            completedAtEpochMillisBySession = mapOf("session-1" to 1_000L),
            actualDurationMinutesBySession = mapOf("session-1" to 35),
        )
        val second = sampleProgress().copy(
            completedSessionIds = setOf("session-2"),
            completedAtEpochMillisBySession = mapOf("session-2" to 2_000L),
            actualDurationMinutesBySession = mapOf("session-2" to 45),
            revision = 2,
            updatedAtEpochMillis = 2_100L,
        )

        runBlocking {
            store.saveProgress(first)
            store.saveProgress(second)
            val merged = store.readProgress("learner-a", "plan-1")!!
            assertEquals(setOf("session-1", "session-2"), merged.completedSessionIds)
            assertEquals(35, merged.actualDurationMinutesBySession["session-1"])
            assertEquals(45, merged.actualDurationMinutesBySession["session-2"])
            assertTrue(merged.revision > second.revision)
        }
    }

    @Test
    fun stalePlanSnapshotCannotEraseNewerSessionsOrCompletion() = withTempDirectory { root ->
        val store = FileStudyPlanStore(root)
        val original = samplePlan()
        val completedFirst = original.sessions.single().copy(
            state = StudySessionState.COMPLETED,
            completedAtEpochMillis = 2_000L,
            actualDurationMinutes = 45,
        )
        val second = StudySession(
            id = "session-2",
            learnerId = "learner-a",
            planId = "plan-1",
            title = "Electric circuits",
            subject = "Physics",
            topic = "Current and voltage",
            startsAtEpochMillis = 20_000L,
            durationMinutes = 40,
        )
        val newer = original.copy(
            revision = 2,
            updatedAtEpochMillis = 2_100L,
            sessions = listOf(completedFirst, second),
        )

        runBlocking {
            store.savePlan(newer)
            store.savePlan(original) // stale snapshot arrives after the newer write
            val loaded = store.readPlan("learner-a")!!
            assertEquals(setOf("session-1", "session-2"), loaded.sessions.map { it.id }.toSet())
            assertEquals(StudySessionState.COMPLETED, loaded.sessions.first { it.id == "session-1" }.state)
            assertEquals(2_000L, loaded.sessions.first { it.id == "session-1" }.completedAtEpochMillis)
        }
    }

    @Test
    fun corruptOrWrongOwnerRecordsDoNotLoad() = withTempDirectory { root ->
        val store = FileStudyPlanStore(root)
        runBlocking { store.savePlan(samplePlan()) }
        // A different learner has a different opaque filename and cannot read this record.
        runBlocking { assertNull(store.readPlan("learner-b")) }
        val planFile = Files.list(root.resolve("study-plans")).use { it.findFirst().orElseThrow() }
        Files.writeString(planFile, "{broken")
        runBlocking { assertNull(store.readPlan("learner-a")) }
    }

    @Test
    fun erasureRemovesOnlyTheRequestedLearnersPlanAndProgress() = withTempDirectory { root ->
        val store = FileStudyPlanStore(root)
        val otherPlan = samplePlan().copy(
            id = "plan-b",
            learnerId = "learner-b",
            sessions = samplePlan().sessions.map { it.copy(learnerId = "learner-b", planId = "plan-b") },
        )
        runBlocking {
            store.savePlan(samplePlan())
            store.saveProgress(sampleProgress())
            store.savePlan(otherPlan)
            store.saveProgress(sampleProgress().copy(learnerId = "learner-b", planId = "plan-b"))
            val result = store.eraseLearner("learner-a")
            assertEquals(2, result.deletedRecords)
            assertEquals(0, result.unresolvedRecords)
            assertNull(store.readPlan("learner-a"))
            assertEquals("plan-b", store.readPlan("learner-b")?.id)
            assertNotNull(store.readProgress("learner-b", "plan-b"))
        }
    }

    private fun samplePlan() = StudyPlanSnapshot(
        id = "plan-1",
        learnerId = "learner-a",
        title = "Weekly study plan",
        timeZoneId = "Africa/Harare",
        revision = 1,
        updatedAtEpochMillis = 900L,
        sessions = listOf(
            StudySession(
                id = "session-1",
                learnerId = "learner-a",
                planId = "plan-1",
                title = "Functions practice",
                subject = "Mathematics",
                topic = "Functions",
                startsAtEpochMillis = 10_000L,
                durationMinutes = 45,
            ),
        ),
    )

    private fun sampleProgress() = StudyPlanProgressSnapshot(
        learnerId = "learner-a",
        planId = "plan-1",
        completedSessionIds = emptySet(),
        completedAtEpochMillisBySession = emptyMap(),
        actualDurationMinutesBySession = emptyMap(),
        revision = 1,
        updatedAtEpochMillis = 1_000L,
    )
    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-study-plan-test")
        try {
            block(root)
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }

}
