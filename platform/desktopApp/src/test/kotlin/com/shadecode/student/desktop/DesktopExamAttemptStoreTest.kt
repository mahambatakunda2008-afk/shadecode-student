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
    fun cloudRestoreIsAtomicAndNeverOverwritesAnExistingLocalAttempt() = withTempDirectory { root ->
        val store = DesktopExamAttemptStore(root)
        runBlocking {
            assertTrue(store.restoreIfAbsent(activeAttempt().copy(serverRevision = 7L)))
            assertEquals(7L, store.get("learner-a", "attempt-1")!!.serverRevision)
            val competingCloudCopy = activeAttempt().copy(
                answersJson = """{"q1":"cloud overwrite"}""",
                serverRevision = 8L,
            )
            assertFalse(store.restoreIfAbsent(competingCloudCopy))
            assertEquals(
                """{"q1":"x=4"}""",
                store.get("learner-a", "attempt-1")!!.answersJson,
            )
        }
    }

    @Test
    fun pendingCasOperationSurvivesReopenAndRetryReusesExactPayload() = withTempDirectory { root ->
        val firstStore = DesktopExamAttemptStore(root)
        val payload = org.json.JSONObject()
            .put("userId", "learner-a")
            .put("attemptId", "attempt-1")
            .put("status", "active")
            .put("answersJson", """{"q1":"first answer"}""")
        runBlocking {
            firstStore.save(activeAttempt())
            val staged = firstStore.stageSync("learner-a", "attempt-1", "active", payload)
            val reopened = DesktopExamAttemptStore(root)
            val retry = reopened.stageSync(
                "learner-a", "attempt-1", "active",
                payload.put("answersJson", """{"q1":"newer answer"}"""),
            )
            assertEquals(staged.operationId, retry.operationId)
            assertEquals(staged.baseServerRevision, retry.baseServerRevision)
            assertEquals("""{"q1":"first answer"}""", retry.payload.getString("answersJson"))
            assertTrue(reopened.acknowledgeSync("learner-a", "attempt-1", staged.operationId, 1))
            val saved = reopened.get("learner-a", "attempt-1")!!
            assertEquals(1L, saved.serverRevision)
            assertNull(saved.pendingOperationId)
        }
    }

    @Test
    fun newerLocalAnswerSaveDoesNotEraseInflightCasOperation() = withTempDirectory { root ->
        val store = DesktopExamAttemptStore(root)
        runBlocking {
            store.save(activeAttempt())
            val payload = org.json.JSONObject()
                .put("userId", "learner-a")
                .put("attemptId", "attempt-1")
                .put("status", "active")
                .put("answersJson", """{"q1":"in-flight"}""")
            val staged = store.stageSync("learner-a", "attempt-1", "active", payload)
            store.save(activeAttempt().copy(answersJson = """{"q1":"new local edit"}"""))
            val latest = store.get("learner-a", "attempt-1")!!
            assertEquals(staged.operationId, latest.pendingOperationId)
            assertEquals("""{"q1":"in-flight"}""", org.json.JSONObject(latest.pendingPayloadJson!!)
                .getString("answersJson"))
            assertEquals("""{"q1":"new local edit"}""", latest.answersJson)
        }
    }

    @Test
    fun conflictKeepsBothSnapshotsAndExplicitRebaseUsesFreshOperation() = withTempDirectory { root ->
        val store = DesktopExamAttemptStore(root)
        runBlocking {
            store.save(activeAttempt())
            val payload = org.json.JSONObject()
                .put("userId", "learner-a")
                .put("attemptId", "attempt-1")
                .put("status", "active")
                .put("answersJson", """{"q1":"local"}""")
            val original = store.stageSync("learner-a", "attempt-1", "active", payload)
            val cloud = org.json.JSONObject()
                .put("status", "active")
                .put("payload", org.json.JSONObject().put("answersJson", """{"q1":"cloud"}"""))
            store.recordSyncConflict("learner-a", "attempt-1", cloud, 4)
            val conflicted = store.get("learner-a", "attempt-1")!!
            assertNotNull(conflicted.localConflictJson)
            assertEquals("cloud", org.json.JSONObject(
                org.json.JSONObject(conflicted.cloudConflictJson!!).getJSONObject("payload")
                    .getString("answersJson"),
            ).getString("q1"))

            val rebased = store.rebaseLocalAfterConflict("learner-a", "attempt-1", "active", payload)
            assertTrue(rebased.operationId != original.operationId)
            assertEquals(4L, rebased.baseServerRevision)
            assertTrue(store.acknowledgeSync("learner-a", "attempt-1", rebased.operationId, 5))
            val resolved = store.get("learner-a", "attempt-1")!!
            assertEquals(5L, resolved.serverRevision)
            assertNull(resolved.localConflictJson)
            assertNull(resolved.cloudConflictJson)
        }
    }

    @Test
    fun keepCloudArchivesLocalSnapshotAtomicallyAndSurvivesStoreReopen() = withTempDirectory { root ->
        val store = DesktopExamAttemptStore(root)
        runBlocking {
            val local = activeAttempt()
            store.save(local)
            val cloud = org.json.JSONObject()
                .put("userId", "learner-a")
                .put("attemptId", "attempt-1")
                .put("status", "active")
                .put("subject", "Mathematics")
                .put("paperJson", local.paperJson)
                .put("questionsJson", local.questionsJson)
                .put("answersJson", """{"q1":"cloud answer"}""")
                .put("secondsLeft", 700)
                .put("taking", true)
                .put("savedAt", 3_000L)
                .put("deadlineMillis", 703_000L)
                .put("currentQuestionIndex", 0)
                .put("reportJson", org.json.JSONObject.NULL)
            store.recordSyncConflict("learner-a", "attempt-1", cloud, 9L)
            val conflicted = store.get("learner-a", "attempt-1")!!
            val cloudAttempt = activeAttempt().copy(
                answersJson = """{"q1":"cloud answer"}""",
                remainingSeconds = 700,
                startedAtEpochMillis = 3_000L,
                deadlineEpochMillis = 703_000L,
                updatedAtEpochMillis = 3_000L,
                serverRevision = 9L,
            )
            assertTrue(store.keepCloudAfterConflict(
                "learner-a", "attempt-1", conflicted, cloud.toString(), 9L, cloudAttempt,
            ))
            val reopened = DesktopExamAttemptStore(root)
            val active = reopened.get("learner-a", "attempt-1")!!
            assertEquals("cloud answer", org.json.JSONObject(active.answersJson).getString("q1"))
            assertNull(active.localConflictJson)
            val archives = reopened.listConflictArchives("learner-a", "attempt-1")
            assertEquals(1, archives.size)
            assertEquals("keep-cloud", archives.single().reason)
            val archived = org.json.JSONObject(archives.single().localAttemptJson)
            assertEquals("x=4", org.json.JSONObject(archived.getString("answersJson")).getString("q1"))
            assertEquals(9L, archives.single().cloudServerRevision)
        }
    }

    @Test
    fun archivedAttemptCanBeRecoveredAsSeparateCopyWithoutChangingCloudAttempt() = withTempDirectory { root ->
        val store = DesktopExamAttemptStore(root)
        runBlocking {
            val local = activeAttempt(); store.save(local)
            val cloud = org.json.JSONObject().put("userId", "learner-a").put("attemptId", "attempt-1").put("status", "active")
                .put("subject", "Mathematics").put("paperJson", local.paperJson).put("questionsJson", local.questionsJson)
                .put("answersJson", """{"q1":"cloud answer"}""").put("secondsLeft", 700).put("taking", true)
                .put("savedAt", 3_000L).put("deadlineMillis", 703_000L).put("currentQuestionIndex", 0)
                .put("reportJson", org.json.JSONObject.NULL)
            store.recordSyncConflict("learner-a", "attempt-1", cloud, 9L)
            val conflicted = store.get("learner-a", "attempt-1")!!
            val cloudAttempt = local.copy(answersJson = """{"q1":"cloud answer"}""", remainingSeconds = 700, startedAtEpochMillis = 3_000L, deadlineEpochMillis = 703_000L, updatedAtEpochMillis = 3_000L, serverRevision = 9L)
            assertTrue(store.keepCloudAfterConflict("learner-a", "attempt-1", conflicted, cloud.toString(), 9L, cloudAttempt))
            val archive = store.listConflictArchives("learner-a", "attempt-1").single()
            val recovered = store.restoreArchiveAsCopy("learner-a", "attempt-1", archive.archiveId)
            assertNotNull(recovered); assertTrue(recovered.attemptId != "attempt-1")
            assertEquals("x=4", org.json.JSONObject(recovered.answersJson).getString("q1"))
            assertEquals(0L, recovered.serverRevision); assertNull(recovered.pendingOperationId)
            assertNull(recovered.localConflictJson); assertTrue(recovered.conflictArchives.isEmpty())
            assertEquals("cloud answer", org.json.JSONObject(store.get("learner-a", "attempt-1")!!.answersJson).getString("q1"))
            assertEquals(1, store.listConflictArchives("learner-a", "attempt-1").size)
            assertNull(store.restoreArchiveAsCopy("learner-a", "attempt-1", "not-an-archive"))
        }
    }
    @Test
    fun keepCloudRefusesToArchiveAChangedLocalAttempt() = withTempDirectory { root ->
        val store = DesktopExamAttemptStore(root)
        runBlocking {
            store.save(activeAttempt())
            val cloud = org.json.JSONObject()
                .put("userId", "learner-a")
                .put("attemptId", "attempt-1")
                .put("status", "active")
                .put("subject", "Mathematics")
                .put("paperJson", activeAttempt().paperJson)
                .put("questionsJson", activeAttempt().questionsJson)
                .put("answersJson", """{"q1":"cloud answer"}""")
                .put("secondsLeft", 700)
                .put("taking", true)
                .put("savedAt", 3_000L)
                .put("deadlineMillis", 703_000L)
                .put("currentQuestionIndex", 0)
                .put("reportJson", org.json.JSONObject.NULL)
            store.recordSyncConflict("learner-a", "attempt-1", cloud, 9L)
            val captured = store.get("learner-a", "attempt-1")!!
            store.save(activeAttempt().copy(answersJson = """{"q1":"newer local answer"}"""))
            val current = store.get("learner-a", "attempt-1")!!
            val cloudAttempt = activeAttempt().copy(
                answersJson = """{"q1":"cloud answer"}""",
                remainingSeconds = 700,
                startedAtEpochMillis = 3_000L,
                deadlineEpochMillis = 703_000L,
                updatedAtEpochMillis = 3_000L,
                serverRevision = 9L,
            )
            assertFalse(store.keepCloudAfterConflict(
                "learner-a", "attempt-1", captured, cloud.toString(), 9L, cloudAttempt,
            ))
            assertEquals("newer local answer", org.json.JSONObject(
                store.get("learner-a", "attempt-1")!!.answersJson,
            ).getString("q1"))
            assertTrue(store.listConflictArchives("learner-a", "attempt-1").isEmpty())
            assertEquals(current.answersJson, store.get("learner-a", "attempt-1")!!.answersJson)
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
