package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import java.util.Comparator
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopExamAttemptCasCoordinatorTest {
    @Test
    fun acceptedSyncAcknowledgesOnlyStagedOperation() = withTempDirectory { root ->
        runBlocking {
            val store = DesktopExamAttemptStore(root)
            store.save(activeAttempt())
            val transport = FakeTransport(
                DesktopNativeExamHttpResponse(200, """{"status":"accepted","serverRevision":1}"""),
            )
            val api = DesktopNativeExamApi("https://example.supabase.co", "anon", FakeSession(), transport)
            val coordinator = DesktopExamAttemptCasCoordinator(store, api, "windows-test-device")

            val outcome = coordinator.syncCurrent("learner-a", "attempt-1")

            assertEquals(DesktopExamAttemptCasCoordinator.Outcome.Synced(1, false), outcome)
            val saved = store.get("learner-a", "attempt-1")!!
            assertEquals(1L, saved.serverRevision)
            assertNull(saved.pendingOperationId)
            assertEquals(1, transport.bodies.size)
        }
    }

    @Test
    fun conflictPreservesCloudAndLocalThenKeepLocalRebasesAndSyncs() = withTempDirectory { root ->
        runBlocking {
            val store = DesktopExamAttemptStore(root)
            store.save(activeAttempt())
            val cloud = JSONObject()
                .put("attemptId", "attempt-1")
                .put("deviceId", "other-device")
                .put("status", "active")
                .put("payload", JSONObject().put("answersJson", """{"q1":"cloud answer"}"""))
            val transport = FakeTransport(
                DesktopNativeExamHttpResponse(
                    200,
                    JSONObject().put("status", "conflict").put("serverRevision", 4).put("cloudSnapshot", cloud).toString(),
                ),
                DesktopNativeExamHttpResponse(200, """{"status":"accepted","serverRevision":5}"""),
            )
            val api = DesktopNativeExamApi("https://example.supabase.co", "anon", FakeSession(), transport)
            val coordinator = DesktopExamAttemptCasCoordinator(store, api, "windows-test-device")

            val conflict = coordinator.syncCurrent("learner-a", "attempt-1")
            assertEquals(DesktopExamAttemptCasCoordinator.Outcome.Conflict(4), conflict)
            val conflicted = store.get("learner-a", "attempt-1")!!
            assertNotNull(conflicted.localConflictJson)
            assertEquals("cloud answer", JSONObject(conflicted.cloudConflictJson!!)
                .getJSONObject("payload").getString("answersJson").let { JSONObject(it).getString("q1") })

            val resolved = coordinator.keepLocalAfterConflict("learner-a", "attempt-1")
            assertEquals(DesktopExamAttemptCasCoordinator.Outcome.Synced(5, false), resolved)
            val final = store.get("learner-a", "attempt-1")!!
            assertEquals(5L, final.serverRevision)
            assertNull(final.localConflictJson)
            assertNull(final.cloudConflictJson)
            val firstOperation = JSONObject(transport.bodies[0]).getString("p_operation_id")
            val rebasedOperation = JSONObject(transport.bodies[1]).getString("p_operation_id")
            assertTrue(firstOperation != rebasedOperation)
        }
    }

    @Test
    fun cloudCatalogueAndRestoreValidateSnapshotAndNeverOverwriteLocalAnswers() = withTempDirectory { root ->
        runBlocking {
            val store = DesktopExamAttemptStore(root)
            val cloudPayload = JSONObject()
                .put("userId", "learner-a")
                .put("attemptId", "cloud-attempt")
                .put("status", "active")
                .put("subject", "Physics")
                .put("paperJson", """{"paperId":"11111111-1111-4111-8111-111111111111"}""")
                .put("questionsJson", """[{"id":"q1","question":"Explain the principle of conservation of energy.","marks":2}]""")
                .put("answersJson", """{"q1":"energy is conserved"}""")
                .put("secondsLeft", 300)
                .put("taking", true)
                .put("savedAt", 1_000)
                .put("deadlineMillis", System.currentTimeMillis() + 300_000)
                .put("currentQuestionIndex", 0)
                .put("reportJson", JSONObject.NULL)
            val cloudRow = JSONObject()
                .put("user_id", "learner-a")
                .put("attempt_id", "cloud-attempt")
                .put("server_revision", 7)
                .put("status", "active")
                .put("payload", cloudPayload)
                .put("updated_at", "2026-12-28T09:00:00Z")
            val response = org.json.JSONArray().put(cloudRow).toString()
            val transport = FakeTransport(
                DesktopNativeExamHttpResponse(200, response),
                DesktopNativeExamHttpResponse(200, response),
            )
            val api = DesktopNativeExamApi("https://example.supabase.co", "anon", FakeSession(), transport)
            val coordinator = DesktopExamAttemptCasCoordinator(store, api, "windows-test-device")

            val previews = coordinator.listCloudAttempts("learner-a")
            assertEquals(1, previews.size)
            assertEquals("cloud-attempt", previews.single().attemptId)
            assertEquals(7L, previews.single().serverRevision)

            assertTrue(coordinator.restoreCloudAttempt("learner-a", "cloud-attempt"))
            val restored = store.get("learner-a", "cloud-attempt")!!
            assertEquals(7L, restored.serverRevision)
            assertEquals("Physics", restored.subject)
            assertEquals("energy is conserved", JSONObject(restored.answersJson).getString("q1"))

            val localEdit = restored.copy(answersJson = """{"q1":"local learner edit"}""")
            store.save(localEdit)
            assertEquals(false, coordinator.restoreCloudAttempt("learner-a", "cloud-attempt"))
            assertEquals("local learner edit", JSONObject(store.get("learner-a", "cloud-attempt")!!.answersJson)
                .getString("q1"))
        }
    }

    @Test
    fun editDuringInFlightSyncTriggersFollowUpOperation() = withTempDirectory { root ->
        runBlocking {
            val store = DesktopExamAttemptStore(root)
            store.save(activeAttempt())
            val transport = object : DesktopNativeExamTransport {
                val bodies = mutableListOf<String>()
                override fun post(uri: URI, anonKey: String, accessToken: String, body: String): DesktopNativeExamHttpResponse {
                    bodies += body
                    return if (bodies.size == 1) {
                        runBlocking {
                            store.save(activeAttempt().copy(answersJson = """{"q1":"x=4 revised"}"""))
                        }
                        DesktopNativeExamHttpResponse(200, """{"status":"accepted","serverRevision":1}""")
                    } else {
                        DesktopNativeExamHttpResponse(200, """{"status":"accepted","serverRevision":2}""")
                    }
                }
            }
            val api = DesktopNativeExamApi("https://example.supabase.co", "anon", FakeSession(), transport)
            val coordinator = DesktopExamAttemptCasCoordinator(store, api, "windows-test-device")

            val outcome = coordinator.syncCurrent("learner-a", "attempt-1")

            assertEquals(DesktopExamAttemptCasCoordinator.Outcome.Synced(2, false), outcome)
            assertEquals(2, transport.bodies.size)
            val firstAnswers = JSONObject(transport.bodies[0]).getJSONObject("p_payload").getString("answersJson")
            val secondAnswers = JSONObject(transport.bodies[1]).getJSONObject("p_payload").getString("answersJson")
            assertEquals("""{"q1":"x=4"}""", firstAnswers)
            assertEquals("""{"q1":"x=4 revised"}""", secondAnswers)
            assertEquals(2L, store.get("learner-a", "attempt-1")!!.serverRevision)
        }
    }

    private fun activeAttempt() = DesktopExamAttempt(
        learnerId = "learner-a",
        attemptId = "attempt-1",
        subject = "Mathematics",
        paperJson = """{"paperId":"11111111-1111-4111-8111-111111111111","subjectId":"subject-1"}""",
        questionsJson = """[{"id":"q1","question":"Solve the equation 2x=8","marks":2}]""",
        answersJson = """{"q1":"x=4"}""",
        remainingSeconds = 500,
        taking = true,
        startedAtEpochMillis = 1_000,
        deadlineEpochMillis = 501_000,
        currentQuestionIndex = 0,
        status = DesktopExamAttempt.Status.ACTIVE,
    )

    private class FakeSession : DesktopProgressSession {
        override suspend fun accessTokenFor(learnerId: String): String? = "access-token"
        override suspend fun refreshAfterUnauthorized(learnerId: String, rejectedAccessToken: String): String? = null
    }

    private class FakeTransport(vararg responses: DesktopNativeExamHttpResponse) : DesktopNativeExamTransport {
        private val queued = responses.toMutableList()
        val bodies = mutableListOf<String>()
        override fun post(uri: URI, anonKey: String, accessToken: String, body: String): DesktopNativeExamHttpResponse {
            bodies += body
            return queued.removeAt(0)
        }
    }

    private inline fun withTempDirectory(block: (Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-exam-cas-test")
        try { block(root) } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
