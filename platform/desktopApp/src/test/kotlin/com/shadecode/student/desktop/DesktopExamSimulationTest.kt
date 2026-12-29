package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.Path
import java.util.Comparator
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

class DesktopExamSimulationTest {
    @Test
    fun checkpointSnapshotUsesLatestAnswersAndRecomputesRemainingFromDeadline() {
        val initial = activeAttempt(
            answersJson = """{"q1":"initial answer"}""",
            remainingSeconds = 600,
            deadlineEpochMillis = 601_000L,
            updatedAtEpochMillis = 1_000L,
        )
        val latestAnswers = mapOf(
            "q1" to "revised answer",
            "q2" to "brand new answer",
        )

        val checkpoint = buildExamCheckpointSnapshot(
            current = initial,
            latestAnswers = latestAnswers,
            nowEpochMillis = 16_000L,
        )

        val savedAnswers = JSONObject(checkpoint.answersJson)
        assertEquals("revised answer", savedAnswers.getString("q1"))
        assertEquals("brand new answer", savedAnswers.getString("q2"))
        assertEquals(585, checkpoint.remainingSeconds)
        assertTrue(checkpoint.taking)
        assertEquals(16_000L, checkpoint.updatedAtEpochMillis)
    }

    @Test
    fun checkpointSnapshotStopsTimerWhenDeadlineHasPassed() {
        val initial = activeAttempt(
            answersJson = """{"q1":"before expiry"}""",
            remainingSeconds = 10,
            deadlineEpochMillis = 20_000L,
            updatedAtEpochMillis = 10_000L,
        )

        val checkpoint = buildExamCheckpointSnapshot(
            current = initial,
            latestAnswers = mapOf("q1" to "final answer"),
            nowEpochMillis = 25_000L,
        )

        assertEquals(0, checkpoint.remainingSeconds)
        assertFalse(checkpoint.taking)
        assertEquals("final answer", JSONObject(checkpoint.answersJson).getString("q1"))
    }

    @Test
    fun checkpointSnapshotNeverMarksSubmittedAttemptAsRunning() {
        val submitted = activeAttempt(
            answersJson = """{"q1":"submitted answer"}""",
            remainingSeconds = 0,
            deadlineEpochMillis = 601_000L,
            taking = false,
            status = DesktopExamAttempt.Status.SUBMITTED,
            reportJson = """{"totalScore":8,"totalMaxMarks":10,"percentage":80,"results":[]}""",
        )

        val checkpoint = buildExamCheckpointSnapshot(
            current = submitted,
            latestAnswers = mapOf("q1" to "submitted answer"),
            nowEpochMillis = 16_000L,
        )

        assertFalse(checkpoint.taking)
        assertEquals(DesktopExamAttempt.Status.SUBMITTED, checkpoint.status)
    }

    @Test
    fun checkpointSavePreservesPendingCasMetadataWhileUpdatingLatestAnswers() = withTempDirectory { root ->
        runBlocking {
            val store = DesktopExamAttemptStore(root)
            val initial = store.save(
                activeAttempt(
                    answersJson = """{"q1":"initial answer"}""",
                    remainingSeconds = 600,
                    deadlineEpochMillis = 601_000L,
                ),
            )
            val stagedPayload = JSONObject()
                .put("userId", "learner-a")
                .put("attemptId", "attempt-1")
                .put("status", "active")
                .put("answersJson", """{"q1":"initial answer"}""")
            val staged = store.stageSync("learner-a", "attempt-1", "active", stagedPayload)

            val checkpoint = buildExamCheckpointSnapshot(
                current = initial,
                latestAnswers = mapOf("q1" to "updated during sync"),
                nowEpochMillis = 16_000L,
            )
            store.save(checkpoint)

            val persisted = store.get("learner-a", "attempt-1")!!
            assertEquals("updated during sync", JSONObject(persisted.answersJson).getString("q1"))
            assertEquals(staged.operationId, persisted.pendingOperationId)
            assertEquals(585, persisted.remainingSeconds)
        }
    }

    @Test
    fun backNavigationFlushesPendingAnswersBeforeClosingActiveExam() = withTempDirectory { root ->
        runBlocking {
            val store = DesktopExamAttemptStore(root)
            val initial = store.save(
                activeAttempt(
                    answersJson = """{"q1":"saved earlier"}""",
                    remainingSeconds = 600,
                    deadlineEpochMillis = 601_000L,
                ),
            )

            val result = flushActiveExamBeforeBack(
                current = initial,
                latestAnswers = mapOf("q1" to "typed right before back"),
                nowEpochMillis = 11_000L,
                persist = { snapshot -> store.save(snapshot) },
            )

            assertIs<ExamBackNavigationResult.Closed>(result)
            val persisted = store.get("learner-a", "attempt-1")!!
            assertEquals("typed right before back", JSONObject(persisted.answersJson).getString("q1"))
            assertEquals(590, persisted.remainingSeconds)
            assertEquals(2L, persisted.revision)
        }
    }

    @Test
    fun backNavigationFailsClosedWhenPersistenceFails() = runBlocking {
        val initial = activeAttempt(
            answersJson = """{"q1":"unsaved"}""",
            remainingSeconds = 600,
            deadlineEpochMillis = 601_000L,
        )

        val result = flushActiveExamBeforeBack(
            current = initial,
            latestAnswers = mapOf("q1" to "unsaved answer"),
            nowEpochMillis = 11_000L,
            persist = { throw IllegalStateException("Disk full") },
        )

        val failed = assertIs<ExamBackNavigationResult.PersistFailed>(result)
        assertEquals("Disk full", failed.error.message)
    }

    @Test
    fun backNavigationSkipsFlushForSubmittedOrMissingAttempt() = runBlocking {
        var persistCalls = 0
        val missing = flushActiveExamBeforeBack(
            current = null,
            latestAnswers = mapOf("q1" to "ignored"),
            persist = { snapshot ->
                persistCalls++
                snapshot
            },
        )
        assertIs<ExamBackNavigationResult.Closed>(missing)

        val submitted = activeAttempt(
            answersJson = """{"q1":"final"}""",
            remainingSeconds = 0,
            deadlineEpochMillis = 0L,
            taking = false,
            status = DesktopExamAttempt.Status.SUBMITTED,
            reportJson = """{"totalScore":10,"totalMaxMarks":10,"percentage":100,"results":[]}""",
        )
        val closedSubmitted = flushActiveExamBeforeBack(
            current = submitted,
            latestAnswers = mapOf("q1" to "should not overwrite"),
            persist = { snapshot ->
                persistCalls++
                snapshot
            },
        )
        assertIs<ExamBackNavigationResult.Closed>(closedSubmitted)
        assertEquals(0, persistCalls)
    }

    private fun activeAttempt(
        answersJson: String,
        remainingSeconds: Int,
        deadlineEpochMillis: Long,
        taking: Boolean = true,
        status: DesktopExamAttempt.Status = DesktopExamAttempt.Status.ACTIVE,
        reportJson: String? = null,
        updatedAtEpochMillis: Long = 1_000L,
    ) = DesktopExamAttempt(
        learnerId = "learner-a",
        attemptId = "attempt-1",
        subject = "Mathematics",
        paperJson = """{"paperId":"11111111-1111-4111-8111-111111111111","subjectId":"subject-1"}""",
        questionsJson = """[{"id":"q1","question":"Solve 2x=8","marks":2},{"id":"q2","question":"Differentiate x^2","marks":2}]""",
        answersJson = answersJson,
        remainingSeconds = remainingSeconds,
        taking = taking,
        startedAtEpochMillis = 1_000L,
        deadlineEpochMillis = deadlineEpochMillis,
        currentQuestionIndex = 0,
        status = status,
        reportJson = reportJson,
        updatedAtEpochMillis = updatedAtEpochMillis,
    )

    private inline fun withTempDirectory(block: (Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-exam-sim-test")
        try {
            block(root)
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
