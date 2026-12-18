package com.shadecode.student.desktop.auth

import com.shadecode.student.NativeSubjectMatcherShared
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopLesson
import com.shadecode.student.desktop.storage.DesktopSubject
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.time.Instant

data class DesktopLearnerProfile(
    val id: String,
    val email: String,
    val displayName: String,
    val studyLevel: String,
    val subjects: List<String>,
    val onboardingCompleted: Boolean,
)

data class DesktopLearningSnapshot(
    val profile: DesktopLearnerProfile,
    val subjects: List<DesktopSubject>,
    val lessonCount: Int,
)

/** Authenticated, RLS-governed read path for the learner's existing Supabase content. */
class SupabaseLearningClient(
    private val config: DesktopAppConfig,
    private val session: DesktopAuthSession,
    private val connectTimeoutMs: Int = 10_000,
    private val readTimeoutMs: Int = 12_000,
) {
    fun refreshLocalSnapshot(database: DesktopDatabase): DesktopLearningSnapshot {
        val profile = loadProfile()
        // A transient plan/progress request must not block access to cached lessons.
        runCatching { syncStudyPlanCalendar(database) }
        val subjects = loadSubjects(profile)
        // An incomplete profile or empty server response must never erase a
        // learner's only offline copy of their subjects and lessons.
        if (subjects.isNotEmpty()) database.replaceSubjectsSnapshot(subjects)
        val availableSubjects = database.subjects()
        var lessonCount = 0
        availableSubjects.forEach { subject ->
            val lessons = loadLessons(subject.id)
            if (lessons.isNotEmpty()) database.replaceRemoteLessonsForSubject(subject.id, lessons)
            lessonCount += database.lessonsForSubject(subject.id).size
        }
        return DesktopLearningSnapshot(profile, availableSubjects, lessonCount)
    }


    /**
     * Reconcile the active plan into the local calendar. Study-plan sessions
     * have dates but no start times, so they are deliberately stored as all-day
     * events rather than inventing clock times.
     */
    private fun syncStudyPlanCalendar(database: DesktopDatabase) {
        val planRows = JSONArray(request(
            "GET",
            "/rest/v1/study_plans?select=id,plan&user_id=eq.${enc(session.userId)}&is_active=eq.true&order=created_at.desc&limit=1",
        ))
        if (planRows.length() == 0) {
            database.replaceStudyPlanCalendarEvents(emptyList())
            return
        }
        val row = planRows.getJSONObject(0)
        val plan = row.optJSONObject("plan") ?: run {
            database.replaceStudyPlanCalendarEvents(emptyList())
            return
        }
        val planId = plan.optString("id").ifBlank { row.optString("id") }
        if (planId.isBlank()) return
        val progressRows = JSONArray(request(
            "GET",
            "/rest/v1/study_plan_progress?select=completed_session_ids&user_id=eq.${enc(session.userId)}&plan_id=eq.${enc(planId)}&limit=1",
        ))
        val completed = mutableSetOf<String>()
        if (progressRows.length() > 0) {
            val ids = progressRows.getJSONObject(0).optJSONArray("completed_session_ids")
            if (ids != null) for (index in 0 until ids.length()) completed += ids.optString(index)
        }
        val zone = java.time.ZoneId.systemDefault()
        val events = mutableListOf<com.shadecode.student.desktop.storage.DesktopCalendarEvent>()
        val weeks = plan.optJSONArray("weeklySchedules") ?: JSONArray()
        for (weekIndex in 0 until weeks.length()) {
            val sessions = weeks.optJSONObject(weekIndex)?.optJSONArray("sessions") ?: continue
            for (sessionIndex in 0 until sessions.length()) {
                val item = sessions.optJSONObject(sessionIndex) ?: continue
                val sessionId = item.optString("id").trim()
                val date = runCatching { java.time.LocalDate.parse(item.optString("date").take(10)) }.getOrNull() ?: continue
                val subject = item.optString("subject").trim()
                val topic = item.optString("topic").trim()
                val duration = item.optInt("durationMinutes", 0)
                if (sessionId.isBlank() || subject.isBlank() || duration !in 1..1440) continue
                val start = date.atStartOfDay(zone).toInstant().toEpochMilli()
                val end = date.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
                val done = item.optBoolean("completed", false) || sessionId in completed
                events += com.shadecode.student.desktop.storage.DesktopCalendarEvent(
                    id = "study-plan:$planId:$sessionId",
                    source = "study_plan",
                    externalId = "$planId:$sessionId",
                    title = subject + if (topic.isBlank()) " study session" else " · $topic",
                    description = "${duration} minutes · ${item.optString("type").ifBlank { "learn" }} · " +
                        if (done) "Completed" else "Planned",
                    startAt = start,
                    endAt = end,
                    allDay = true,
                    timeZoneId = zone.id,
                    updatedAt = Instant.now().toEpochMilli(),
                )
            }
        }
        database.replaceStudyPlanCalendarEvents(events)
    }

    /** Drain understood progress operations and acknowledge only confirmed server writes. */
    fun syncPendingProgress(database: DesktopDatabase, limit: Int = 50): Int {
        var synced = 0
        database.pendingSync(limit).forEach { operation ->
            if (operation.accountId != session.userId || operation.operation != "lesson_progress") return@forEach
            val payload = runCatching { JSONObject(operation.payload) }.getOrNull() ?: return@forEach
            val lessonId = payload.optString("lessonId")
            if (!lessonId.matches(Regex("[0-9a-fA-F-]{36}"))) return@forEach
            val requested = payload.optDouble("progress", -1.0)
            if (requested !in 0.0..1.0) return@forEach
            val percentage = (requested * 100.0).toInt().coerceIn(0, 100)
            val response = request(
                "PATCH",
                "/rest/v1/learn_lessons?id=eq.${enc(lessonId)}&user_id=eq.${enc(session.userId)}",
                JSONObject().put("progress", percentage).toString(),
                "return=representation",
            )
            if (JSONArray(response).length() > 0) {
                database.acknowledgeSync(operation.operationId)
                synced++
            }
        }
        return synced
    }

    fun loadProfile(): DesktopLearnerProfile {
        val query = "/rest/v1/profiles?select=id,display_name,study_level,subjects,onboarding_completed&id=eq.${enc(session.userId)}&limit=1"
        val rows = JSONArray(request("GET", query))
        if (rows.length() == 0) {
            return DesktopLearnerProfile(session.userId, session.email, "Student", "upper-secondary", emptyList(), false)
        }
        val row = rows.getJSONObject(0)
        val subjectRows = row.optJSONArray("subjects") ?: JSONArray()
        val subjects = buildList {
            for (i in 0 until subjectRows.length()) {
                subjectRows.optString(i).trim().takeIf(String::isNotBlank)?.let(::add)
            }
        }
        return DesktopLearnerProfile(
            id = row.optString("id").ifBlank { session.userId },
            email = session.email,
            displayName = row.optString("display_name").ifBlank { "Student" },
            studyLevel = row.optString("study_level").ifBlank { "upper-secondary" },
            subjects = subjects,
            onboardingCompleted = row.optBoolean("onboarding_completed", false),
        )
    }

    private fun loadSubjects(profile: DesktopLearnerProfile): List<DesktopSubject> {
        if (profile.subjects.isEmpty()) return emptyList()
        val rows = JSONArray(request(
            "GET", "/rest/v1/subjects?select=id,name&user_id=eq.${enc(session.userId)}&order=name.asc",
        ))
        val allowed = profile.subjects.flatMap { code ->
            val normalized = code.trim().lowercase().replace('_', '-')
            val aliases = when (normalized) {
                "maths", "math" -> listOf("mathematics", "maths", "math")
                "computer-science", "coding" -> listOf("computer science", "computer-science", "coding")
                else -> listOf(code, code.replace('-', ' '))
            }
            aliases.map(NativeSubjectMatcherShared::key)
        }.toSet()
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                val id = row.optString("id").trim()
                val name = row.optString("name").trim()
                if (id.isBlank() || name.isBlank() || name.equals("general", true)) continue
                val key = NativeSubjectMatcherShared.key(name)
                if (key !in allowed) continue
                add(DesktopSubject(id, name, key, Instant.now().epochSecond))
            }
        }
    }

    private fun loadLessons(subjectId: String): List<DesktopLesson> {
        val query = "/rest/v1/learn_lessons?select=id,subject_id,topic,title,description,difficulty,blocks,progress,updated_at" +
            "&user_id=eq.${enc(session.userId)}&subject_id=eq.${enc(subjectId)}&order=updated_at.desc&limit=100"
        val rows = JSONArray(request("GET", query))
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                val blocks = row.opt("blocks")?.toString() ?: "[]"
                if (!hasReadableBlocks(blocks)) continue
                val rawProgress = row.optDouble("progress", 0.0)
                val progress = (if (rawProgress > 1.0) rawProgress / 100.0 else rawProgress)
                    .toFloat().coerceIn(0f, 1f)
                add(
                    DesktopLesson(
                        id = row.optString("id"),
                        subjectId = row.optString("subject_id"),
                        topic = row.optString("topic"),
                        title = row.optString("title").ifBlank { row.optString("topic") },
                        description = row.optString("description"),
                        difficulty = row.optString("difficulty").ifBlank { "standard" },
                        blocksJson = blocks,
                        progress = progress,
                        updatedAt = runCatching { Instant.parse(row.optString("updated_at")).epochSecond }
                            .getOrDefault(Instant.now().epochSecond),
                    ),
                )
            }
        }
    }

    private fun hasReadableBlocks(json: String): Boolean = runCatching {
        val blocks = JSONArray(json)
        (0 until blocks.length()).any { index ->
            val block = blocks.optJSONObject(index) ?: return@any false
            listOf("content", "text", "body", "explanation", "description", "formula", "equation")
                .any { block.optString(it).isNotBlank() } ||
                block.optJSONArray("steps")?.length()?.let { it > 0 } == true
        }
    }.getOrDefault(false)

    private fun request(method: String, path: String, body: String? = null, prefer: String? = null): String {
        val client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofMillis(connectTimeoutMs.toLong()))
            .build()
        val builder = HttpRequest.newBuilder(URI.create(config.supabaseUrl.trimEnd('/') + path))
            .timeout(Duration.ofMillis(readTimeoutMs.toLong()))
            .header("apikey", config.supabaseAnonKey)
            .header("Authorization", "Bearer ${session.accessToken}")
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
        prefer?.let { builder.header("Prefer", it) }
        val publisher = body?.let(HttpRequest.BodyPublishers::ofString) ?: HttpRequest.BodyPublishers.noBody()
        val request = builder.method(method, publisher).build()
        val response = try {
            client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
        } catch (interrupted: InterruptedException) {
            Thread.currentThread().interrupt()
            throw IllegalStateException("Learner data sync was interrupted.", interrupted)
        }
        if (response.statusCode() !in 200..299) {
            val message = runCatching {
                val error = JSONObject(response.body())
                error.optString("message").ifBlank { error.optString("hint") }
            }.getOrNull()
            throw IllegalStateException(message?.takeIf(String::isNotBlank) ?: "Could not load learner data (${response.statusCode()}).")
        }
        return response.body()
    }

    private fun enc(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8)
}
