package com.shadecode.student.desktop.auth

import com.shadecode.student.NativeSubjectMatcherShared
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopLesson
import com.shadecode.student.desktop.storage.DesktopSubject
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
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
        database.replaceSubjectsSnapshot(subjects)
        var lessonCount = 0
        subjects.forEach { subject ->
            val lessons = loadLessons(subject.id)
            database.replaceRemoteLessonsForSubject(subject.id, lessons)
            lessonCount += lessons.size
        }
        return DesktopLearningSnapshot(profile, subjects, lessonCount)
    }

    fun loadProfile(): DesktopLearnerProfile {
        val query = "/rest/v1/profiles?select=id,display_name,study_level,subjects,onboarding_completed&id=eq.${enc(session.userId)}&limit=1"
        val rows = JSONArray(request(query))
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
            "/rest/v1/subjects?select=id,name&user_id=eq.${enc(session.userId)}&order=name.asc",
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
        val rows = JSONArray(request(query))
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

    private fun request(path: String): String {
        val connection = (URL(config.supabaseUrl.trimEnd('/') + path).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            setRequestProperty("apikey", config.supabaseAnonKey)
            setRequestProperty("Authorization", "Bearer ${session.accessToken}")
            setRequestProperty("Accept", "application/json")
        }
        try {
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val payload = stream?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                val message = runCatching {
                    val error = JSONObject(payload)
                    error.optString("message").ifBlank { error.optString("hint") }
                }.getOrNull()
                throw IllegalStateException(message?.takeIf(String::isNotBlank) ?: "Could not load learner data ($code).")
            }
            return payload
        } finally {
            connection.disconnect()
        }
    }

    private fun enc(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8)
}
