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

    /** Generate a curriculum-gated lesson through the same cloud Cortex service used by Android. */
    fun generateLesson(subjectId: String, subject: String, topic: String): DesktopLesson {
        val cleanTopic = topic.trim().take(300)
        require(cleanTopic.isNotBlank()) { "Enter a lesson topic." }
        val profile = loadProfile()
        val generationId = java.util.UUID.randomUUID().toString()
        val payload = JSONObject()
            .put("id", generationId)
            .put("subjectId", subjectId)
            .put("subject", subject)
            .put("topic", cleanTopic)
            .put("level", profile.studyLevel.ifBlank { "student" })
            .put("prompt", "Teach $cleanTopic clearly and practically.")
        val response = JSONObject(request(
            "POST",
            "/functions/v1/native-learn-generate",
            payload.toString(),
            timeoutMs = 75_000,
        ))
        check(response.optString("id") == generationId) { "The learning service returned a mismatched lesson ID." }
        check(response.optString("subjectId") == subjectId) { "The learning service returned a lesson for a different subject." }
        val blocks = response.optJSONArray("blocks")
            ?: throw IllegalStateException("The learning service returned no lesson content.")
        check(blocks.length() >= 8) { "The generated lesson did not pass the minimum teaching-content check." }
        val readable = (0 until blocks.length()).count { index ->
            val block = blocks.optJSONObject(index) ?: return@count false
            block.optString("content").isNotBlank()
        }
        check(readable >= 8) { "The generated lesson contains too little readable teaching content." }
        return DesktopLesson(
            id = generationId,
            subjectId = subjectId,
            topic = response.optString("topic").ifBlank { cleanTopic }.take(500),
            title = response.optString("title").ifBlank { cleanTopic }.take(255),
            description = response.optString("description").ifBlank { "A Cortex lesson on $cleanTopic" }.take(1000),
            difficulty = response.optString("difficulty").ifBlank { "medium" }.take(40),
            blocksJson = blocks.toString(),
            progress = 0f,
            updatedAt = Instant.now().epochSecond,
        )
    }

    fun loadCortexInsights(limit: Int = 10): List<DesktopCortexInsight> {
        val rows = JSONArray(request(
            "GET",
            "/rest/v1/cortex_insights?select=id,insight,created_at&user_id=eq.${enc(session.userId)}&order=created_at.desc&limit=${limit.coerceIn(1, 20)}",
        ))
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.optJSONObject(i) ?: continue
                val insight = row.optString("insight").trim()
                if (insight.isNotBlank()) add(DesktopCortexInsight(
                    id = row.optString("id", "cortex-insight-$i"),
                    text = insight,
                    createdAt = row.optString("created_at"),
                ))
            }
        }
    }

    fun loadRecentPracticeActivity(limit: Int = 6): List<DesktopPracticeActivity> {
        val rows = JSONArray(request(
            "GET",
            "/rest/v1/learner_brain_events?select=id,subject,metadata,created_at&user_id=eq.${enc(session.userId)}&event_type=eq.past_paper_completed&order=created_at.desc&limit=${limit.coerceIn(1, 20)}",
        ))
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.optJSONObject(i) ?: continue
                val metadata = row.optJSONObject("metadata") ?: JSONObject()
                add(DesktopPracticeActivity(
                    id = row.optString("id", "practice-$i"),
                    subject = row.optString("subject"),
                    board = metadata.optString("board"),
                    level = metadata.optString("level"),
                    year = metadata.optInt("year"),
                    paperNumber = metadata.optInt("paper_number"),
                    durationMinutes = metadata.optInt("duration_seconds") / 60,
                    createdAt = row.optString("created_at"),
                ))
            }
        }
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

    /** Update only profile fields already read by this authenticated learner client. */
    fun updateProfile(displayName: String, studyLevel: String, subjects: List<String>): DesktopLearnerProfile {
        val cleanName = displayName.trim().take(80)
        val cleanLevel = studyLevel.trim().take(80)
        val cleanSubjects = subjects.map { it.trim().take(80) }.filter { it.isNotBlank() }.distinct().take(30)
        require(cleanName.isNotBlank()) { "Enter a display name." }
        require(cleanLevel.isNotBlank()) { "Enter a study level." }
        val payload = JSONObject()
            .put("display_name", cleanName)
            .put("study_level", cleanLevel)
            .put("subjects", JSONArray(cleanSubjects))
        val response = JSONArray(request(
            "PATCH",
            "/rest/v1/profiles?id=eq.${enc(session.userId)}",
            payload.toString(),
            "return=representation",
        ))
        check(response.length() > 0) { "No profile row was updated. Complete account onboarding first, then try again." }
        return loadProfile()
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

    private fun request(method: String, path: String, body: String? = null, prefer: String? = null, timeoutMs: Int = readTimeoutMs): String {
        val client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofMillis(connectTimeoutMs.toLong()))
            .build()
        val builder = HttpRequest.newBuilder(URI.create(config.supabaseUrl.trimEnd('/') + path))
            .timeout(Duration.ofMillis(timeoutMs.coerceIn(1_000, 90_000).toLong()))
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


data class DesktopCortexInsight(val id: String, val text: String, val createdAt: String)

data class DesktopPracticeActivity(
    val id: String,
    val subject: String,
    val board: String,
    val level: String,
    val year: Int,
    val paperNumber: Int,
    val durationMinutes: Int,
    val createdAt: String,
)
