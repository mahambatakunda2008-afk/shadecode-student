package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DesktopNativeExamApiTest {
    @Test
    fun generateUsesAuthenticatedCanonicalFunctionAndValidatesPaper() = runBlocking {
        val session = FakeSession()
        val transport = FakeTransport(
            DesktopNativeExamHttpResponse(200, paperResponse()),
        )
        val api = DesktopNativeExamApi("https://example.supabase.co", "public-anon-key", session, transport)

        val response = api.generate("learner-1", "Mathematics", "subject-1", questionCount = 5)

        assertEquals("11111111-1111-4111-8111-111111111111", response.getString("paperId"))
        assertTrue(transport.uri.single().path.endsWith("/functions/v1/native-exam-sim/generate"))
        assertEquals("public-anon-key", transport.anonKeys.single())
        assertEquals("access-1", transport.tokens.single())
        val body = JSONObject(transport.bodies.single())
        assertEquals("subject-1", body.getString("subjectId"))
        assertEquals(5, body.getInt("questionCount"))
    }

    @Test
    fun markRefreshesOnceAfterUnauthorizedAndRequiresRecordedFinalReport() = runBlocking {
        val session = FakeSession()
        val transport = FakeTransport(
            DesktopNativeExamHttpResponse(401, """{"error":"expired"}"""),
            DesktopNativeExamHttpResponse(200, markedResponse()),
        )
        val api = DesktopNativeExamApi("https://example.supabase.co", "public-anon-key", session, transport)
        val answers = JSONObject().put("q1", "worked answer")

        val response = api.mark(
            learnerId = "learner-1",
            subject = "Mathematics",
            subjectId = "subject-1",
            paperId = "11111111-1111-4111-8111-111111111111",
            attemptId = "22222222-2222-4222-8222-222222222222",
            answers = answers,
            timeTakenSeconds = 125,
        )

        assertTrue(response.optBoolean("evidenceRecorded"))
        assertEquals(2, transport.tokens.size)
        assertEquals(listOf("access-1", "access-2"), transport.tokens)
        assertEquals(1, session.refreshCount)
        assertTrue(transport.uri.all { it.path.endsWith("/functions/v1/native-exam-sim/mark") })
        assertEquals(answers.toString(), JSONObject(transport.bodies.last()).getJSONObject("answers").toString())
    }

    @Test
    fun casSyncUsesStableOperationAndServerRevisionContract() = runBlocking {
        val session = FakeSession()
        val transport = FakeTransport(
            DesktopNativeExamHttpResponse(200, """{"status":"accepted","serverRevision":4}"""),
        )
        val api = DesktopNativeExamApi("https://example.supabase.co", "public-anon-key", session, transport)
        val payload = JSONObject()
            .put("userId", "learner-1")
            .put("attemptId", "22222222-2222-4222-8222-222222222222")
            .put("status", "active")
            .put("answersJson", """{"q1":"answer"}""")

        val response = api.syncAttemptCas(
            learnerId = "learner-1",
            attemptId = "22222222-2222-4222-8222-222222222222",
            baseServerRevision = 3,
            operationId = "33333333-3333-4333-8333-333333333333",
            deviceId = "windows-install-1",
            status = "active",
            payload = payload,
        )

        assertEquals("accepted", response.getString("status"))
        assertEquals(4L, response.getLong("serverRevision"))
        assertTrue(transport.uri.single().path.endsWith("/rest/v1/rpc/sync_exam_attempt_cas"))
        val body = JSONObject(transport.bodies.single())
        assertEquals(3L, body.getLong("p_base_server_revision"))
        assertEquals("33333333-3333-4333-8333-333333333333", body.getString("p_operation_id"))
        assertEquals(payload.toString(), body.getJSONObject("p_payload").toString())
    }

    @Test
    fun cloudAttemptDiscoveryUsesAuthenticatedOwnerScopedRpcAndRefreshesOnce() = runBlocking {
        val session = FakeSession()
        val rows = JSONArray().put(
            JSONObject()
                .put("attempt_id", "attempt-cloud")
                .put("server_revision", 7)
                .put("status", "active")
                .put("updated_at", "2026-12-28T09:00:00Z")
                .put("payload", JSONObject().put("subject", "Mathematics"))
        ).toString()
        val transport = FakeTransport(
            DesktopNativeExamHttpResponse(401, """{"message":"expired"}"""),
            DesktopNativeExamHttpResponse(200, rows),
        )
        val api = DesktopNativeExamApi("https://example.supabase.co", "public-anon-key", session, transport)

        val result = api.loadMyExamAttemptSnapshots("learner-1")

        assertEquals(1, result.length())
        assertEquals("attempt-cloud", result.getJSONObject(0).getString("attempt_id"))
        assertEquals(1, session.refreshCount)
        assertEquals(listOf("access-1", "access-2"), transport.tokens)
        assertTrue(transport.uri.all { it.path.endsWith("/rest/v1/rpc/get_my_exam_attempts") })
        assertEquals("{}", transport.bodies.last())
    }

    private fun paperResponse(): String {
        val questions = JSONArray()
        repeat(5) { index ->
            questions.put(
                JSONObject()
                    .put("id", "q$index")
                    .put("type", "short_answer")
                    .put("question", "Explain the mathematical method used to solve this problem number $index.")
                    .put("marks", 2)
                    .put("modelAnswer", "A sufficiently detailed model answer.")
                    .put("markingCriteria", "Award marks for correct method and result.")
            )
        }
        return JSONObject()
            .put("paperId", "11111111-1111-4111-8111-111111111111")
            .put("exam", JSONObject().put("durationMinutes", 30).put("questions", questions))
            .toString()
    }

    private fun markedResponse(): String {
        val result = JSONObject()
            .put("questionId", "q1")
            .put("score", 2)
            .put("maxMarks", 2)
            .put("feedback", "Your method and final answer are correct.")
        val report = JSONObject()
            .put("results", JSONArray().put(result))
            .put("totalScore", 2)
            .put("totalMaxMarks", 2)
            .put("percentage", 100)
            .put("overallFeedback", "A clear and correct response demonstrating the expected method.")
        return JSONObject().put("report", report).put("evidenceRecorded", true).toString()
    }

    private class FakeSession : DesktopProgressSession {
        var refreshCount = 0
        override suspend fun accessTokenFor(learnerId: String): String? =
            if (learnerId == "learner-1") "access-1" else null

        override suspend fun refreshAfterUnauthorized(learnerId: String, rejectedAccessToken: String): String? {
            refreshCount++
            return if (learnerId == "learner-1" && rejectedAccessToken == "access-1") "access-2" else null
        }
    }

    private class FakeTransport(vararg responses: DesktopNativeExamHttpResponse) : DesktopNativeExamTransport {
        private val queued = responses.toMutableList()
        val uri = mutableListOf<URI>()
        val anonKeys = mutableListOf<String>()
        val tokens = mutableListOf<String>()
        val bodies = mutableListOf<String>()

        override fun post(uri: URI, anonKey: String, accessToken: String, body: String): DesktopNativeExamHttpResponse {
            this.uri += uri
            anonKeys += anonKey
            tokens += accessToken
            bodies += body
            return queued.removeAt(0)
        }
    }
}
