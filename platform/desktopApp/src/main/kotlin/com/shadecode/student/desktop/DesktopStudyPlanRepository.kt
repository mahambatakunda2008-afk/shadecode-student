package com.shadecode.student.desktop

import com.shadecode.student.core.StudyPlanProgressSnapshot
import com.shadecode.student.core.StudyPlanSnapshot
import com.shadecode.student.core.StudySession
import com.shadecode.student.core.StudySessionState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.time.LocalDate
import java.time.ZoneId
import java.time.Instant

internal data class StudyPlanHttpResponse(val status: Int, val body: String)

internal fun interface StudyPlanTransport {
    fun request(method: String, url: String, anonKey: String, accessToken: String, body: String?): StudyPlanHttpResponse
}

internal class JdkStudyPlanTransport : StudyPlanTransport {
    override fun request(
        method: String,
        url: String,
        anonKey: String,
        accessToken: String,
        body: String?,
    ): StudyPlanHttpResponse {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 10_000
            readTimeout = 15_000
            instanceFollowRedirects = false
            setRequestProperty("apikey", anonKey)
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Accept", "application/json")
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
        }
        return try {
            if (body != null) connection.outputStream.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val response = stream?.use { input ->
                val bytes = input.readNBytes(MAX_RESPONSE_BYTES + 1)
                require(bytes.size <= MAX_RESPONSE_BYTES) { "Study plan response exceeded its size limit." }
                bytes.toString(StandardCharsets.UTF_8)
            }.orEmpty()
            StudyPlanHttpResponse(status, response)
        } finally {
            connection.disconnect()
        }
    }

    private companion object { const val MAX_RESPONSE_BYTES = 4 * 1024 * 1024 }
}

/**
 * Native read-through study planner. The learner's active plan is cached locally;
 * completion facts are durable before the network is contacted. Remote writes use
 * the existing authenticated merge_study_plan_progress RPC and its RLS ownership checks.
 */
internal class DesktopStudyPlanRepository(
    private val baseUrl: String,
    private val anonKey: String,
    private val sessions: DesktopProgressSession,
    private val store: FileStudyPlanStore,
    private val transport: StudyPlanTransport = JdkStudyPlanTransport(),
    private val zoneId: ZoneId = ZoneId.systemDefault(),
) {
    private val rootUrl = baseUrl.trimEnd('/')

    suspend fun loadPlan(learnerId: String): StudyPlanSnapshot? = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank())
        val token = runCatching { sessions.accessTokenFor(learnerId) }.getOrNull()
            ?: return@withContext store.readPlan(learnerId)
        val response = runCatching { transport.request(
            "GET",
            "$rootUrl/rest/v1/study_plans?select=id,plan,updated_at&user_id=eq.${encode(learnerId)}&is_active=eq.true&order=updated_at.desc&limit=1",
            anonKey,
            token,
            null,
        ) }.getOrElse { return@withContext store.readPlan(learnerId) }
        if (response.status == HttpURLConnection.HTTP_UNAUTHORIZED) {
            val refreshed = runCatching { sessions.refreshAfterUnauthorized(learnerId, token) }.getOrNull()
                ?: return@withContext store.readPlan(learnerId)
            return@withContext loadPlanWithToken(learnerId, refreshed)
        }
        if (response.status !in 200..299) return@withContext store.readPlan(learnerId)
        val rows = JSONArray(response.body)
        if (rows.length() == 0) return@withContext store.readPlan(learnerId)
        val row = rows.getJSONObject(0)
        val plan = parsePlan(row.getJSONObject("plan"), learnerId)
        require(row.optString("id") == plan.id) { "Study plan identity mismatch" }
        store.savePlan(plan)
        val remoteProgress = loadRemoteProgress(learnerId, plan.id, token)
        if (remoteProgress != null) store.saveProgress(remoteProgress)
        val mergedProgress = store.readProgress(learnerId, plan.id)
        if (mergedProgress != null) {
            val mergedPlan = applyProgress(plan, mergedProgress)
            store.savePlan(mergedPlan)
            // Retry durable offline completions whenever the learner reconnects and opens the planner.
            runCatching { syncProgress(learnerId, mergedProgress) }
            return@withContext mergedPlan
        }
        plan
    }

    suspend fun completeSession(
        learnerId: String,
        planId: String,
        sessionId: String,
        actualDurationMinutes: Int?,
        completedAtEpochMillis: Long = System.currentTimeMillis(),
    ): StudyPlanSnapshot = withContext(Dispatchers.IO) {
        require(actualDurationMinutes == null || actualDurationMinutes in 1..1440)
        val plan = store.readPlan(learnerId)?.takeIf { it.id == planId }
            ?: throw IllegalStateException("Load your study plan before completing a session.")
        val session = plan.sessions.firstOrNull { it.id == sessionId }
            ?: throw IllegalArgumentException("That session is not part of your study plan.")
        val existing = store.readProgress(learnerId, planId) ?: emptyProgress(learnerId, planId)
        val progress = existing.copy(
            completedSessionIds = existing.completedSessionIds + sessionId,
            completedAtEpochMillisBySession = existing.completedAtEpochMillisBySession +
                (sessionId to completedAtEpochMillis),
            actualDurationMinutesBySession = if (actualDurationMinutes == null) {
                existing.actualDurationMinutesBySession
            } else existing.actualDurationMinutesBySession + (sessionId to actualDurationMinutes),
            revision = existing.revision + 1,
            updatedAtEpochMillis = completedAtEpochMillis,
        )
        store.saveProgress(progress)
        val updatedPlan = plan.copy(
            sessions = plan.sessions.map {
                if (it.id == sessionId) it.copy(
                    state = StudySessionState.COMPLETED,
                    completedAtEpochMillis = completedAtEpochMillis,
                    actualDurationMinutes = actualDurationMinutes ?: it.actualDurationMinutes,
                ) else it
            },
            revision = plan.revision + 1,
            updatedAtEpochMillis = completedAtEpochMillis,
        )
        store.savePlan(updatedPlan)
        runCatching { syncProgress(learnerId, progress) }
        updatedPlan
    }

    suspend fun syncPendingProgress(learnerId: String): Boolean {
        val plan = store.readPlan(learnerId) ?: return false
        val progress = store.readProgress(learnerId, plan.id) ?: return true
        if (progress.completedSessionIds.isEmpty()) return true
        return syncProgress(learnerId, progress)
    }

    suspend fun syncProgress(learnerId: String, snapshot: StudyPlanProgressSnapshot): Boolean =
        withContext(Dispatchers.IO) {
            val firstToken = sessions.accessTokenFor(learnerId) ?: return@withContext false
            val body = JSONObject()
                .put("p_plan_id", snapshot.planId)
                .put("p_completed_session_ids", JSONArray(snapshot.completedSessionIds.toList()))
                .put("p_actual_duration_minutes_by_session", JSONObject().apply {
                    snapshot.actualDurationMinutesBySession.forEach { (id, value) -> put(id, value) }
                })
                .put("p_completed_at_by_session", JSONObject().apply {
                    snapshot.completedAtEpochMillisBySession.forEach { (id, value) ->
                        put(id, Instant.ofEpochMilli(value).toString())
                    }
                })
                .toString()
            var response = transport.request(
                "POST", "$rootUrl/rest/v1/rpc/merge_study_plan_progress",
                anonKey, firstToken, body,
            )
            if (response.status == HttpURLConnection.HTTP_UNAUTHORIZED) {
                val refreshed = sessions.refreshAfterUnauthorized(learnerId, firstToken) ?: return@withContext false
                response = transport.request(
                    "POST", "$rootUrl/rest/v1/rpc/merge_study_plan_progress",
                    anonKey, refreshed, body,
                )
            }
            response.status in 200..299
        }

    private suspend fun loadPlanWithToken(learnerId: String, token: String): StudyPlanSnapshot? {
        val response = runCatching { transport.request(
            "GET",
            "$rootUrl/rest/v1/study_plans?select=id,plan,updated_at&user_id=eq.${encode(learnerId)}&is_active=eq.true&order=updated_at.desc&limit=1",
            anonKey, token, null,
        ) }.getOrNull() ?: return store.readPlan(learnerId)
        if (response.status !in 200..299) return store.readPlan(learnerId)
        val rows = JSONArray(response.body)
        if (rows.length() == 0) return null
        val row = rows.getJSONObject(0)
        val plan = parsePlan(row.getJSONObject("plan"), learnerId)
        require(row.optString("id") == plan.id)
        store.savePlan(plan)
        return plan
    }

    private fun loadRemoteProgress(
        learnerId: String,
        planId: String,
        token: String,
    ): StudyPlanProgressSnapshot? {
        val response = runCatching { transport.request(
            "GET",
            "$rootUrl/rest/v1/study_plan_progress?select=plan_id,completed_session_ids,actual_duration_minutes_by_session,completed_at_by_session,updated_at&user_id=eq.${encode(learnerId)}&plan_id=eq.${encode(planId)}&limit=1",
            anonKey, token, null,
        ) }.getOrNull() ?: return null
        if (response.status !in 200..299) return null
        val rows = JSONArray(response.body)
        if (rows.length() == 0) return null
        val row = rows.getJSONObject(0)
        val completedArray = row.optJSONArray("completed_session_ids") ?: JSONArray()
        val completed = (0 until completedArray.length()).map { completedArray.getString(it) }.toSet()
        val durationJson = row.optJSONObject("actual_duration_minutes_by_session") ?: JSONObject()
        val durations = durationJson.keys().asSequence().associateWith { durationJson.getInt(it) }
        val timestampJson = row.optJSONObject("completed_at_by_session") ?: JSONObject()
        val timestamps = timestampJson.keys().asSequence().mapNotNull { key ->
            runCatching { key to Instant.parse(timestampJson.getString(key)).toEpochMilli() }.getOrNull()
        }.toMap()
        return StudyPlanProgressSnapshot(
            learnerId, planId, completed, timestamps, durations, 0,
            runCatching { Instant.parse(row.getString("updated_at")).toEpochMilli() }.getOrDefault(0L),
        )
    }

    private fun parsePlan(json: JSONObject, learnerId: String): StudyPlanSnapshot {
        require(json.optString("userId") == learnerId) { "Study plan belongs to another learner." }
        val planId = json.getString("id")
        val schedules = json.optJSONArray("weeklySchedules") ?: JSONArray()
        val sessions = mutableListOf<StudySession>()
        for (weekIndex in 0 until schedules.length()) {
            val week = schedules.getJSONObject(weekIndex)
            val weekSessions = week.optJSONArray("sessions") ?: JSONArray()
            for (index in 0 until weekSessions.length()) {
                val item = weekSessions.getJSONObject(index)
                val date = item.optString("date")
                val instant = runCatching {
                    Instant.parse(date).toEpochMilli()
                }.getOrElse {
                    LocalDate.parse(date.take(10)).atStartOfDay(zoneId).toInstant().toEpochMilli()
                }
                val id = item.getString("id")
                val completed = item.optBoolean("completed", false)
                val completedAt = item.optString("completedAt").takeIf { it.isNotBlank() && it != "null" }
                    ?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
                sessions += StudySession(
                    id = id,
                    learnerId = learnerId,
                    planId = planId,
                    title = item.optString("topic").ifBlank { item.optString("subject") + " study" },
                    subject = item.getString("subject"),
                    topic = item.optString("topic").takeIf { it.isNotBlank() },
                    startsAtEpochMillis = instant,
                    durationMinutes = item.getInt("durationMinutes").coerceIn(1, 1440),
                    state = if (completed) StudySessionState.COMPLETED else StudySessionState.SCHEDULED,
                    completedAtEpochMillis = completedAt,
                    actualDurationMinutes = item.optInt("actualDurationMinutes", 0).takeIf { it in 1..1440 },
                )
            }
        }
        val completedIds = sessions.filter { it.state == StudySessionState.COMPLETED }.map { it.id }.toSet()
        val timestamps = sessions.mapNotNull { session ->
            session.completedAtEpochMillis?.let { session.id to it }
        }.toMap()
        val durations = sessions.mapNotNull { session ->
            session.actualDurationMinutes?.let { session.id to it }
        }.toMap()
        return StudyPlanSnapshot(
            id = planId,
            learnerId = learnerId,
            title = "Your study plan",
            timeZoneId = runCatching { zoneId.id }.getOrDefault("UTC"),
            revision = 0,
            updatedAtEpochMillis = runCatching { Instant.parse(json.optString("updatedAt")).toEpochMilli() }
                .getOrDefault(System.currentTimeMillis()),
            sessions = sessions,
        ).also {
            if (completedIds.isNotEmpty()) {
                // Existing completion facts are represented in the plan snapshot; progress row is merged separately.
            }
        }
    }

    private fun applyProgress(plan: StudyPlanSnapshot, progress: StudyPlanProgressSnapshot): StudyPlanSnapshot =
        plan.copy(sessions = plan.sessions.map { session ->
            if (session.id !in progress.completedSessionIds) session else session.copy(
                state = StudySessionState.COMPLETED,
                completedAtEpochMillis = progress.completedAtEpochMillisBySession[session.id]
                    ?: session.completedAtEpochMillis,
                actualDurationMinutes = progress.actualDurationMinutesBySession[session.id]
                    ?: session.actualDurationMinutes,
            )
        })

    private fun emptyProgress(learnerId: String, planId: String) = StudyPlanProgressSnapshot(
        learnerId, planId, emptySet(), emptyMap(), emptyMap(), 0, 0,
    )

    private fun encode(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8)
}
