package com.shadecode.student.desktop

import com.shadecode.student.core.CachedLesson
import com.shadecode.student.core.LearnerIdentity
import com.shadecode.student.core.LocalLearningStore
import com.shadecode.student.core.LearningProgress
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URI
import java.net.URLEncoder
import java.net.URL
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.nio.charset.StandardCharsets

internal data class DesktopSupabaseConfiguration(
    val url: String,
    val anonKey: String,
) {
    companion object {
        fun load(
            environment: Map<String, String> = System.getenv(),
            packaged: Map<String, String> = loadPackaged(),
        ): DesktopSupabaseConfiguration = DesktopSupabaseConfiguration(
            url = environment["NEXT_PUBLIC_SUPABASE_URL"]?.takeIf { it.isNotBlank() }
                ?: packaged["supabase.url"].orEmpty(),
            anonKey = environment["NEXT_PUBLIC_SUPABASE_ANON_KEY"]?.takeIf { it.isNotBlank() }
                ?: packaged["supabase.anonKey"].orEmpty(),
        )

        private fun loadPackaged(): Map<String, String> {
            val properties = java.util.Properties()
            DesktopSupabaseConfiguration::class.java
                .getResourceAsStream("/shadecode-supabase.properties")
                ?.use { stream -> properties.load(stream) }
            return mapOf(
                "supabase.url" to properties.getProperty("supabase.url").orEmpty(),
                "supabase.anonKey" to properties.getProperty("supabase.anonKey").orEmpty(),
            )
        }
    }
}

internal data class DesktopLearnerProfile(
    val learner: LearnerIdentity,
    val studyLevel: String,
    val subjects: List<DesktopSubject>,
    val onboardingCompleted: Boolean,
)

internal data class DesktopSubject(
    val id: String,
    val name: String,
)

internal data class DesktopLesson(
    val id: String,
    val subjectId: String,
    val subjectName: String,
    val title: String,
    val topic: String,
    val description: String,
    val difficulty: String,
    val progress: Float,
    val blocksJson: String,
    val contentVersion: String,
)

internal data class DesktopLearningWorkspace(
    val profile: DesktopLearnerProfile,
    val lessons: List<DesktopLesson>,
    val cachedLessonCount: Int,
)

/**
 * Reads only learner-owned Supabase rows with the signed-in user's access token.
 * The anon key is a public client key; all row access remains subject to RLS.
 */
internal data class DesktopProgressHttpResponse(val status: Int, val body: String)

internal fun interface DesktopProgressTransport {
    fun patch(uri: URI, anonKey: String, accessToken: String, body: String): DesktopProgressHttpResponse
}

internal class JdkDesktopProgressTransport : DesktopProgressTransport {
    override fun patch(
        uri: URI,
        anonKey: String,
        accessToken: String,
        body: String,
    ): DesktopProgressHttpResponse {
        val request = HttpRequest.newBuilder(uri)
            .timeout(Duration.ofSeconds(15))
            .header("apikey", anonKey)
            .header("Authorization", "Bearer $accessToken")
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .header("Prefer", "return=representation")
            .method("PATCH", HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
            .build()
        val response = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build()
            .send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
        return DesktopProgressHttpResponse(response.statusCode(), response.body())
    }
}

internal class SupabaseDesktopLearningRepository(
    private val baseUrl: String,
    private val anonKey: String,
    private val sessions: DesktopProgressSession,
    private val localStore: LocalLearningStore,
    private val progressTransport: DesktopProgressTransport = JdkDesktopProgressTransport(),
) {
    private val normalizedBaseUrl: String

    init {
        val uri = runCatching { URI(baseUrl.trim().trimEnd('/')) }.getOrNull()
        require(
            uri != null && uri.scheme == "https" && !uri.host.isNullOrBlank() &&
                uri.rawUserInfo == null && uri.rawQuery == null && uri.rawFragment == null &&
                (uri.rawPath.isNullOrEmpty() || uri.rawPath == "/") &&
                anonKey.isNotBlank() && !anonKey.contains('\r') && !anonKey.contains('\n')
        ) { "Invalid public Supabase configuration" }
        normalizedBaseUrl = uri.toASCIIString()
    }

    suspend fun loadWorkspace(learnerId: String): DesktopLearningWorkspace = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        val profileRows = JSONArray(get(
            "/rest/v1/profiles?select=id,display_name,study_level,subjects,onboarding_completed&id=eq.${encode(learnerId)}&limit=1",
            learnerId,
        ))
        require(profileRows.length() == 1) { "Your learner profile is not ready yet. Complete onboarding first." }
        val profileRow = profileRows.getJSONObject(0)
        require(profileRow.optString("id") == learnerId) { "Learner identity mismatch" }
        val subjectNames = profileRow.optJSONArray("subjects").toStringList()
        val studyLevel = profileRow.optString("study_level").ifBlank { "upper-secondary" }
        val activeSubjectKeys = subjectNames.flatMap { subjectAliases(it, studyLevel) }
            .map(::normalizeSubjectKey).toSet()
        val subjectRows = JSONArray(get(
            "/rest/v1/subjects?select=id,name&user_id=eq.${encode(learnerId)}&order=name.asc",
            learnerId,
        ))
        val subjects = buildList {
            for (index in 0 until subjectRows.length()) {
                val row = subjectRows.getJSONObject(index)
                val subjectId = row.optString("id")
                val name = row.optString("name").trim()
                if (
                    name.isNotBlank() &&
                    !name.equals("general", ignoreCase = true) &&
                    normalizeSubjectKey(name) in activeSubjectKeys
                ) {
                    if (subjectId.isNotBlank()) add(DesktopSubject(subjectId, name))
                }
            }
        }
        val lessons = mutableListOf<DesktopLesson>()
        var cachedCount = 0
        for (subject in subjects) {
            val rows = JSONArray(get(
                "/rest/v1/learn_lessons?select=id,subject_id,topic,title,description,difficulty,blocks,progress,updated_at&user_id=eq.${encode(learnerId)}&subject_id=eq.${encode(subject.id)}&order=updated_at.desc&limit=100",
                learnerId,
            ))
            for (index in 0 until rows.length()) {
                val row = rows.getJSONObject(index)
                if (row.optString("subject_id") != subject.id) continue
                val blocks = row.opt("blocks")?.toString() ?: "[]"
                if (!hasReadableBlocks(blocks)) continue
                val id = row.getString("id")
                val title = row.optString("title").ifBlank { row.optString("topic").ifBlank { "Untitled lesson" } }
                val version = row.optString("updated_at").takeIf { it.isNotBlank() && it != "null" } ?: "v1"
                lessons += DesktopLesson(
                    id = id,
                    subjectId = subject.id,
                    subjectName = subject.name,
                    title = title,
                    topic = row.optString("topic"),
                    description = row.optString("description"),
                    difficulty = row.optString("difficulty").ifBlank { "standard" },
                    progress = row.optDouble("progress", 0.0).let { raw ->
                        val finite = raw.takeIf { it.isFinite() } ?: 0.0
                        (if (finite > 1.0) finite / 100.0 else finite).toFloat().coerceIn(0f, 1f)
                    },
                    blocksJson = blocks,
                    contentVersion = version,
                )
                // A full disk must not make an otherwise successful online lesson load fail.
                val cached = runCatching {
                    localStore.saveLesson(
                        CachedLesson(learnerId, id, title, blocks, version, System.currentTimeMillis(), subject.id),
                    )
                }.isSuccess
                if (cached) cachedCount++
            }
        }
        val learner = LearnerIdentity(
            learnerId,
            profileRow.optString("display_name").ifBlank { "Student" },
        )
        DesktopLearningWorkspace(
            DesktopLearnerProfile(
                learner = learner,
                studyLevel = studyLevel,
                subjects = subjects,
                onboardingCompleted = profileRow.optBoolean("onboarding_completed", false),
            ),
            lessons,
            cachedCount,
        )
    }

    /**
     * Deliver the durable local queue in revision order. A row is acknowledged only
     * after PostgREST returns exactly the learner/lesson row and a progress value
     * at least as high as the uploaded snapshot. Any failure leaves it pending.
     */
    suspend fun syncPendingProgress(learnerId: String): Int = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        var acknowledged = 0
        while (true) {
            // Re-read after every acknowledgement. A newer local revision may replace
            // the queued snapshot while the previous revision is in flight.
            val snapshot = localStore.listPendingProgress(learnerId).firstOrNull() ?: break
            try {
                val firstToken = sessions.accessTokenFor(learnerId) ?: break
                var response = patchProgress(snapshot, firstToken)
                if (response.status == HttpURLConnection.HTTP_UNAUTHORIZED) {
                    val refreshed = sessions.refreshAfterUnauthorized(learnerId, firstToken) ?: break
                    response = patchProgress(snapshot, refreshed)
                }
                if (response.status !in 200..299) break
                val rows = JSONArray(response.body)
                if (rows.length() != 1) break
                val row = rows.getJSONObject(0)
                val returnedProgress = row.optDouble("progress", Double.NaN)
                val returnedFraction = if (returnedProgress > 1.0) returnedProgress / 100.0 else returnedProgress
                val uploadedFraction = snapshot.progress.toDouble()
                if (
                    row.optString("id") != snapshot.lessonId ||
                    row.optString("user_id") != learnerId ||
                    !returnedFraction.isFinite() ||
                    returnedFraction + 0.000001 < uploadedFraction
                ) break
                // Revision compare prevents an in-flight upload from clearing newer local work.
                if (localStore.acknowledgeProgressSync(learnerId, snapshot.lessonId, snapshot.revision)) {
                    acknowledged++
                } else {
                    // A replacement revision is expected to be next. If the same revision
                    // is still at the head, stop rather than retrying it forever.
                    val current = localStore.listPendingProgress(learnerId).firstOrNull()
                    if (current?.lessonId == snapshot.lessonId && current.revision == snapshot.revision) break
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Offline or malformed responses are retried on the next sync.
                break
            }
        }
        acknowledged
    }

    private fun patchProgress(snapshot: LearningProgress, accessToken: String): DesktopProgressHttpResponse {
        val path = "/rest/v1/learn_lessons?id=eq.${encode(snapshot.lessonId)}&user_id=eq.${encode(snapshot.learnerId)}"
        val body = org.json.JSONObject()
            .put("progress", kotlin.math.round(snapshot.progress * 100f).toInt())
            .toString()
        return progressTransport.patch(
            URI.create(normalizedBaseUrl + path),
            anonKey,
            accessToken,
            body,
        )
    }

    private suspend fun get(path: String, learnerId: String): String {
        val firstToken = sessions.accessTokenFor(learnerId)
            ?: throw IllegalStateException("Your session has expired. Sign in again.")
        val first = request(path, firstToken)
        if (first.status != HttpURLConnection.HTTP_UNAUTHORIZED) {
            if (first.status !in 200..299) throw IllegalStateException("Learning data request failed (${first.status}).")
            return first.body
        }
        val refreshed = sessions.refreshAfterUnauthorized(learnerId, firstToken)
            ?: throw IllegalStateException("Could not refresh the sign-in session. Retry the request or sign in again.")
        val retry = request(path, refreshed)
        if (retry.status !in 200..299) {
            throw IllegalStateException(
                if (retry.status == HttpURLConnection.HTTP_UNAUTHORIZED) "Your session could not be refreshed. Sign in again."
                else "Learning data request failed (${retry.status}).",
            )
        }
        return retry.body
    }

    private fun request(path: String, accessToken: String): HttpResult {
        val connection = (URL(normalizedBaseUrl + path).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 10_000
            readTimeout = 15_000
            instanceFollowRedirects = false
            setRequestProperty("apikey", anonKey)
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Accept", "application/json")
        }
        return try {
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.use { input ->
                val bytes = input.readNBytes(MAX_RESPONSE_BYTES + 1)
                require(bytes.size <= MAX_RESPONSE_BYTES) { "Learning response exceeded its size limit." }
                bytes.toString(StandardCharsets.UTF_8)
            }.orEmpty()
            HttpResult(status, body)
        } finally {
            connection.disconnect()
        }
    }

    private fun subjectAliases(value: String, studyLevel: String): List<String> {
        val normalized = value.trim().lowercase()
        return when (normalized.replace('_', '-')) {
            "maths", "mathematics" -> listOf(value, "Mathematics", "Maths")
            "computer-science", "computer science", "coding" ->
                listOf(value, "Computer Science", "computer-science", "coding")
            "english" -> if (studyLevel.equals("a-level", ignoreCase = true)) {
                listOf(value, "English Language")
            } else {
                listOf(value, "English")
            }
            "business" -> if (studyLevel.equals("lower-secondary", ignoreCase = true)) {
                listOf(value, "Business Studies")
            } else {
                listOf(value, "Business")
            }
            else -> listOf(value)
        }
    }

    private fun normalizeSubjectKey(value: String): String =
        value.lowercase().filter(Char::isLetterOrDigit)

    private fun hasReadableBlocks(raw: String): Boolean = runCatching {
        val blocks = JSONArray(raw)
        // Preserve new and legacy block types. A non-empty object is content;
        // rendering support can evolve independently without hiding valid lessons.
        (0 until blocks.length()).any { index ->
            val block = blocks.optJSONObject(index)
            block != null && block.length() > 0
        }
    }.getOrDefault(false)

    private fun JSONArray?.toStringList(): List<String> {
        if (this == null) return emptyList()
        return (0 until length()).mapNotNull { index ->
            optString(index).trim().takeIf { it.isNotBlank() }
        }
    }

    private fun encode(value: String): String =
        URLEncoder.encode(value, StandardCharsets.UTF_8)

    private data class HttpResult(val status: Int, val body: String)

    private companion object {
        const val MAX_RESPONSE_BYTES = 8 * 1024 * 1024
    }
}
