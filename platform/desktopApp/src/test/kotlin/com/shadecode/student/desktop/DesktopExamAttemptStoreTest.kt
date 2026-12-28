package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import java.util.Comparator
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.jupiter.api.Assumptions.assumeTrue
import kotlin.test.assertFailsWith

class DesktopExamAttemptStoreTest {
    @Test
    fun attemptAndAnswersSurviveStoreRecreation() = withTempDirectory { root ->
        val original = activeAttempt()
        runBlocking { DesktopExamAttemptStore(root).save(original) }
        val restored = runBlocking { DesktopExamAttemptStore(root).get("learner-a", "attempt-1") }
        assertNotNull(restored)
        assertEquals(original.copy(revision = 0), restored.copy(revision = 0))
        assertEquals(1L, restored.revision)
    }

    @Test
    fun protectedStoreDoesNotWriteReadableExamAnswersToDisk() = withTempDirectory { root ->
        val protector = object : CredentialProtector {
            override fun protect(plaintext: ByteArray): ByteArray =
                plaintext.map { (it.toInt() xor 0x5A).toByte() }.toByteArray()
            override fun unprotect(ciphertext: ByteArray): ByteArray =
                ciphertext.map { (it.toInt() xor 0x5A).toByte() }.toByteArray()
        }
        val store = DesktopExamAttemptStore(root, protector)
        runBlocking { store.save(activeAttempt()) }
        val record = Files.list(root.resolve("attempts")).use { files -> files.findFirst().orElseThrow() }
        val diskBytes = Files.readAllBytes(record)
        try {
            assertFalse(diskBytes.toString(Charsets.UTF_8).contains("x=4"))
        } finally {
            diskBytes.fill(0)
        }
        val restored = runBlocking { DesktopExamAttemptStore(root, protector).get("learner-a", "attempt-1") }
        assertEquals("x=4", org.json.JSONObject(restored!!.answersJson).getString("q1"))
    }

    @Test
    fun windowsDpapiProtectsAndRestoresExamSnapshotBytes() {
        assumeTrue(System.getProperty("os.name").startsWith("Windows", ignoreCase = true))
        val protector = WindowsDpapiCredentialProtector()
        val original = """{"answers":{"q1":"private answer"}}""".toByteArray(Charsets.UTF_8)
        val protected = protector.protect(original)
        try {
            assertFalse(protected.contentEquals(original))
            val restored = protector.unprotect(protected)
            try {
                assertTrue(restored.contentEquals(original))
            } finally {
                restored.fill(0)
            }
        } finally {
            original.fill(0)
            protected.fill(0)
        }
    }

    @Test
    fun attemptsAreIsolatedByLearner() = withTempDirectory { root ->
        runBlocking {
            val store = DesktopExamAttemptStore(root)
            store.save(activeAttempt(learner = "learner-a"))
            store.save(activeAttempt(learner = "learner-b"))
            assertEquals(1, store.list("learner-a").size)
            assertEquals(1, store.list("learner-b").size)
            assertNull(store.get("learner-c", "attempt-1"))
        }
    }

    @Test
    fun submittedAttemptCannotBeReopenedOrDeletedFromActiveStore() = withTempDirectory { root ->
        val store = DesktopExamAttemptStore(root)
        runBlocking {
            store.save(activeAttempt())
            val submitted = activeAttempt(
                taking = false,
                seconds = 0,
                status = DesktopExamAttempt.Status.SUBMITTED,
                report = """{"score":8,"maxScore":10}""",
            )
            store.save(submitted)
            assertFailsWith<IllegalArgumentException> {
                runBlocking { store.save(activeAttempt()) }
            }
            assertFailsWith<IllegalArgumentException> {
                runBlocking { store.deleteUnsubmitted("learner-a", "attempt-1") }
            }
            assertEquals(DesktopExamAttempt.Status.SUBMITTED, store.get("learner-a", "attempt-1")?.status)
        }
    }

    @Test
    fun onlyUnsubmittedAttemptCanBeDeleted() = withTempDirectory { root ->
        val store = DesktopExamAttemptStore(root)
        runBlocking {
            store.save(activeAttempt())
            assertTrue(store.deleteUnsubmitted("learner-a", "attempt-1"))
            assertFalse(store.deleteUnsubmitted("learner-a", "attempt-1"))
        }
    }

    @Test
    fun runningAttemptRequiresDeadlineAndSnapshotMustBeValidJson() {
        assertFailsWith<IllegalArgumentException> {
            activeAttempt().copy(deadlineEpochMillis = 0L)
        }
        assertFailsWith<IllegalArgumentException> {
            activeAttempt().copy(answersJson = "not-json")
        }
    }

    private fun activeAttempt(
        learner: String = "learner-a",
        taking: Boolean = true,
        seconds: Int = 900,
        status: DesktopExamAttempt.Status = DesktopExamAttempt.Status.ACTIVE,
        report: String? = null,
    ) = DesktopExamAttempt(
        learnerId = learner,
        attemptId = "attempt-1",
        subject = "Mathematics",
        paperJson = """{"title":"Algebra practice"}""",
        questionsJson = """[{"id":"q1","question":"Solve 2x=8","marks":2}]""",
        answersJson = """{"q1":"x=4"}""",
        remainingSeconds = seconds,
        taking = taking,
        startedAtEpochMillis = 1_000L,
        deadlineEpochMillis = if (taking) 901_000L else 0L,
        currentQuestionIndex = 0,
        status = status,
        reportJson = report,
        updatedAtEpochMillis = 2_000L,
    )

    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-exam-attempt-test")
        try { block(root) } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
