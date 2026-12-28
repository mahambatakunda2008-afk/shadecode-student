package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.time.Duration

internal data class DesktopNativeExamHttpResponse(val status: Int, val body: String)

internal fun interface DesktopNativeExamTransport {
    fun post(uri: URI, anonKey: String, accessToken: String, body: String): DesktopNativeExamHttpResponse
}

internal class JdkDesktopNativeExamTransport : DesktopNativeExamTransport {
    private val client = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(10))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build()

    override fun post(uri: URI, anonKey: String, accessToken: String, body: String): DesktopNativeExamHttpResponse {
        val request = HttpRequest.newBuilder(uri)
            .timeout(Duration.ofSeconds(75))
            .header("apikey", anonKey)
            .header("Authorization", "Bearer $accessToken")
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
            .build()
        val response = client.send(request, HttpResponse.BodyHandlers.ofInputStream())
        val bytes = response.body().use { input -> input.readNBytes(MAX_RESPONSE_BYTES + 1) }
        require(bytes.size <= MAX_RESPONSE_BYTES) { "Exam service response exceeded its size limit." }
        return DesktopNativeExamHttpResponse(response.statusCode(), bytes.toString(StandardCharsets.UTF_8))
    }

    private companion object { const val MAX_RESPONSE_BYTES = 1_000_000 }
}

/** Windows adapter for the canonical native-exam-sim Edge Function. */
internal class DesktopNativeExamApi(
    baseUrl: String,
    private val anonKey: String,
    private val sessions: DesktopProgressSession,
    private val transport: DesktopNativeExamTransport = JdkDesktopNativeExamTransport(),
) {
    private val normalizedBaseUrl: String

    init {
        val uri = runCatching { URI(baseUrl.trim().trimEnd('/')) }.getOrNull()
        require(
            uri != null && uri.scheme == "https" && !uri.host.isNullOrBlank() &&
                uri.rawUserInfo == null && uri.rawQuery == null && uri.rawFragment == null &&
                (uri.rawPath.isNullOrEmpty() || uri.rawPath == "/") &&
                anonKey.isNotBlank() && !anonKey.contains('\r') && !anonKey.contains('\n')
        ) { "Invalid public Supabase configuration." }
        normalizedBaseUrl = uri.toASCIIString()
    }

    suspend fun generate(
        learnerId: String,
        subject: String,
        subjectId: String,
        questionCount: Int = 10,
        difficulty: String = "medium",
        topics: List<String> = emptyList(),
        learningMode: String = "cortex",
    ): JSONObject = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank() && subject.isNotBlank() && subjectId.isNotBlank())
        require(questionCount in 5..20)
        require(difficulty in setOf("easy", "medium", "hard"))
        require(learningMode in setOf("cortex", "classic"))
        require(topics.size <= 12 && topics.all { it.isNotBlank() && it.length <= 120 })
        val body = JSONObject()
            .put("subject", subject.trim().take(120))
            .put("subjectId", subjectId.trim().take(80))
            .put("questionCount", questionCount)
            .put("difficulty", difficulty)
            .put("topics", org.json.JSONArray(topics))
            .put("learningMode", learningMode)
        val response = post("/functions/v1/native-exam-sim/generate", learnerId, body)
        validatePaper(response, questionCount)
        response
    }

    suspend fun mark(
        learnerId: String,
        subject: String,
        subjectId: String,
        paperId: String,
        attemptId: String,
        answers: JSONObject,
        timeTakenSeconds: Int,
    ): JSONObject = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank() && subject.isNotBlank() && subjectId.isNotBlank())
        require(UUID_PATTERN.matches(paperId)) { "A secured exam paper is required." }
        require(UUID_PATTERN.matches(attemptId)) { "A stable exam attempt identity is required." }
        require(answers.length() <= 20) { "Too many answer entries." }
        val body = JSONObject()
            .put("subject", subject.trim().take(120))
            .put("subjectId", subjectId.trim().take(80))
            .put("paperId", paperId)
            .put("attemptId", attemptId)
            .put("answers", answers)
            .put("timeTakenSeconds", timeTakenSeconds.coerceIn(0, 14_400))
        val response = post("/functions/v1/native-exam-sim/mark", learnerId, body)
        val report = response.optJSONObject("report")
            ?: throw IllegalStateException("Cortex did not return a final marking report.")
        require(response.optBoolean("evidenceRecorded")) {
            "The marking report was not securely recorded. Keep the attempt saved and retry submission."
        }
        validateReport(report)
        response
    }

    /**
     * Submit one immutable, durably staged attempt snapshot through the server CAS RPC.
     * Callers must persist operationId, baseServerRevision and payload before invoking this method.
     */
    suspend fun syncAttemptCas(
        learnerId: String,
        attemptId: String,
        baseServerRevision: Long,
        operationId: String,
        deviceId: String,
        status: String,
        payload: JSONObject,
    ): JSONObject = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank() && attemptId.isNotBlank() && attemptId.length <= 200)
        require(baseServerRevision >= 0L)
        require(runCatching { java.util.UUID.fromString(operationId).toString().equals(operationId, ignoreCase = true) }.getOrDefault(false)) {
            "A durable UUID operation ID is required."
        }
        require(deviceId.isNotBlank() && deviceId.length <= 200)
        require(status == "active" || status == "submitted")
        require(payload.optString("attemptId") == attemptId)
        require(payload.optString("userId") == learnerId)
        require(payload.optString("status") == status)
        val body = JSONObject()
            .put("p_attempt_id", attemptId)
            .put("p_base_server_revision", baseServerRevision)
            .put("p_operation_id", operationId)
            .put("p_device_id", deviceId)
            .put("p_status", status)
            .put("p_payload", payload)
        val response = post("/rest/v1/rpc/sync_exam_attempt_cas", learnerId, body)
        when (response.optString("status")) {
            "accepted", "already-applied" -> require(response.optLong("serverRevision", -1L) > baseServerRevision) {
                "The sync service returned an invalid accepted revision."
            }
            "conflict" -> require(response.optLong("serverRevision", -1L) >= 0L) {
                "The sync service returned an invalid conflict revision."
            }
            else -> throw IllegalStateException("The sync service returned an unrecognised response.")
        }
        response
    }

    /** Load at most 100 owner-scoped cloud snapshots through the authenticated RPC. */
    suspend fun loadMyExamAttemptSnapshots(learnerId: String): org.json.JSONArray = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank())
        val body = "{}"
        val token = sessions.accessTokenFor(learnerId)
            ?: throw IllegalStateException("Your session has expired. Sign in again.")
        fun send(accessToken: String) = transport.post(
            URI.create(normalizedBaseUrl + "/rest/v1/rpc/get_my_exam_attempts"),
            anonKey, accessToken, body,
        )
        val first = send(token)
        val result = if (first.status == 401) {
            val refreshed = sessions.refreshAfterUnauthorized(learnerId, token)
                ?: throw IllegalStateException("Your session could not be refreshed. Sign in again.")
            send(refreshed)
        } else first
        if (result.status !in 200..299) {
            val message = runCatching { JSONObject(result.body).optString("message") }.getOrNull()
            throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "Cloud attempt discovery failed (${result.status}).")
        }
        runCatching { org.json.JSONArray(result.body) }
            .getOrElse { throw IllegalStateException("Cloud attempt service returned an invalid snapshot list.") }
    }

    private suspend fun post(path: String, learnerId: String, body: JSONObject): JSONObject {
        val encoded = body.toString()
        require(encoded.toByteArray(StandardCharsets.UTF_8).size <= MAX_REQUEST_BYTES) {
            "Exam request exceeds the 900 KB limit."
        }
        val firstToken = sessions.accessTokenFor(learnerId)
            ?: throw IllegalStateException("Your session has expired. Sign in again.")
        val first = transport.post(URI.create(normalizedBaseUrl + path), anonKey, firstToken, encoded)
        val result = if (first.status == 401) {
            val refreshed = sessions.refreshAfterUnauthorized(learnerId, firstToken)
                ?: throw IllegalStateException("Your session could not be refreshed. Sign in again.")
            transport.post(URI.create(normalizedBaseUrl + path), anonKey, refreshed, encoded)
        } else first
        if (result.status !in 200..299) {
            val message = runCatching { JSONObject(result.body).optString("error") }.getOrNull()
            throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "Exam service request failed (${result.status}).")
        }
        return runCatching { JSONObject(result.body) }
            .getOrElse { throw IllegalStateException("Exam service returned an invalid response.") }
    }

    private fun validatePaper(response: JSONObject, expectedCount: Int) {
        require(UUID_PATTERN.matches(response.optString("paperId"))) { "The exam paper was not securely saved." }
        val exam = response.optJSONObject("exam")
            ?: throw IllegalStateException("Cortex returned no exam paper.")
        val questions = exam.optJSONArray("questions")
            ?: throw IllegalStateException("Cortex returned no exam questions.")
        require(questions.length() == expectedCount) { "The generated paper has an unexpected number of questions." }
        for (index in 0 until questions.length()) {
            val question = questions.optJSONObject(index)
                ?: throw IllegalStateException("The generated paper contains an invalid question.")
            require(question.optString("id").isNotBlank() && question.optString("question").length >= 24)
            require(question.optDouble("marks", -1.0) > 0.0)
            require(question.optString("modelAnswer").length >= 10)
            require(question.optString("markingCriteria").length >= 10)
            if (question.optString("type") == "multiple_choice") {
                val options = question.optJSONArray("options")
                require(options != null && options.length() == 4)
                require(question.optInt("correctOptionIndex", -1) in 0..3)
            }
        }
        require(exam.optInt("durationMinutes", 0) in 5..240)
    }

    private fun validateReport(report: JSONObject) {
        val results = report.optJSONArray("results")
            ?: throw IllegalStateException("The marking report is incomplete.")
        require(results.length() in 1..20)
        val totalMax = report.optDouble("totalMaxMarks", 0.0)
        val totalScore = report.optDouble("totalScore", -1.0)
        val percentage = report.optDouble("percentage", -1.0)
        require(totalMax > 0.0 && totalScore in 0.0..totalMax)
        require(percentage in 0.0..100.0)
        require(report.optString("overallFeedback").length >= 20)
        val seen = mutableSetOf<String>()
        var summedScore = 0.0
        var summedMax = 0.0
        for (index in 0 until results.length()) {
            val result = results.optJSONObject(index)
                ?: throw IllegalStateException("The marking report contains an invalid result.")
            val questionId = result.optString("questionId")
            val score = result.optDouble("score", -1.0)
            val maxMarks = result.optDouble("maxMarks", 0.0)
            require(questionId.isNotBlank() && seen.add(questionId))
            require(maxMarks > 0.0 && score in 0.0..maxMarks)
            require(result.optString("feedback").length >= 10)
            summedScore += score
            summedMax += maxMarks
        }
        require(kotlin.math.abs(summedScore - totalScore) < 0.01)
        require(kotlin.math.abs(summedMax - totalMax) < 0.01)
        require(kotlin.math.abs(kotlin.math.round(summedScore / summedMax * 100.0) - percentage) < 0.01)
    }

    private companion object {
        const val MAX_REQUEST_BYTES = 900_000
        val UUID_PATTERN = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")
    }
}
