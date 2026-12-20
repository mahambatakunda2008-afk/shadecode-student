package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/**
 * Native-first Cortex lesson generation. Requests go directly to the authenticated
 * Supabase Edge Function, never through a hosted Next.js deployment URL.
 */
class NativeCloudCortex(
    private val supabaseUrl: String = BuildConfig.SUPABASE_URL,
    private val anonKey: String = BuildConfig.SUPABASE_ANON_KEY,
    private val nativeApi: NativeApi = NativeApi(),
) {
    suspend fun generateLesson(
        session: NativeSession,
        subjectId: String,
        subject: String,
        topic: String,
        level: String,
    ): NativeLessonEntity? {
        val configuredSupabaseUrl = supabaseUrl.trim().trimEnd('/')
        if (!configuredSupabaseUrl.startsWith("https://") || anonKey.isBlank()) return null

        val generationId = UUID.randomUUID().toString()
        // Cross-device context is an enhancement. A memory outage must never block lesson generation.
        val learnerMemory = runCatching { nativeApi.loadLearnerMemoryContext(session, subject, topic) }.getOrDefault("")
        if (learnerMemory.isNotBlank()) {
            runCatching {
                NativeStore(NativeRuntimeContext.require())
                    .saveLearnerMemoryContext(session.userId, subject, topic, learnerMemory)
            }
        }
        val connection = (URL("$configuredSupabaseUrl/functions/v1/native-learn-generate").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 6000
            readTimeout = 70000
            doOutput = true
            setRequestProperty("Authorization", "Bearer ${session.accessToken}")
            setRequestProperty("apikey", anonKey)
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Accept", "application/json")
        }

        return try {
            val request = JSONObject()
                .put("contractVersion", 1)
                .put("id", generationId)
                .put("subjectId", subjectId)
                .put("subject", subject)
                .put("topic", topic)
                .put("level", level.ifBlank { "student" })
                .put("prompt", "Teach $topic clearly and practically.")
                .put("learnerMemory", learnerMemory.take(1800))

            connection.outputStream.use { it.write(request.toString().toByteArray(Charsets.UTF_8)) }
            val responseCode = connection.responseCode
            val stream = if (responseCode in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: return null
            val response = JSONObject(body)
            val recovered = responseCode !in 200..299
            val value = if (recovered) response.optJSONObject("recoverableLesson") ?: return null else response
            val id = value.optString("id").trim()
            val title = value.optString("title").trim().ifBlank { topic }
            val blocks = value.optJSONArray("blocks") ?: return null
            if (id != generationId || blocks.length() < 8) return null
            if (value.optString("subjectId").isNotBlank() && value.optString("subjectId") != subjectId) return null

            val normalizedBlocks = normalizeBlocks(blocks)
            if (!nativeGeneratedLessonHasMinimumContent(normalizedBlocks)) return null

            NativeLessonEntity(
                id = id,
                subjectId = subjectId,
                topic = value.optString("topic").ifBlank { topic }.take(500),
                title = title.take(255),
                description = if (recovered) "Cloud save failed. This generated lesson is preserved on this device and queued for recovery." else value.optString("description").ifBlank { "A Cortex lesson on ${topic.trim()}" }.take(1000),
                difficulty = value.optString("difficulty").ifBlank { "medium" },
                blocksJson = normalizedBlocks,
                progress = 0f,
            )
        } catch (_: Exception) {
            null
        } finally {
            connection.disconnect()
        }
    }

    private fun normalizeOptions(value: Any?): JSONArray? {
        val source = value as? JSONArray ?: return null
        val normalized = JSONArray()
        for (index in 0 until minOf(source.length(), 8)) {
            val option = source.opt(index) as? String ?: continue
            option.trim().takeIf { it.isNotBlank() }?.take(500)?.let(normalized::put)
        }
        return normalized.takeIf { it.length() > 0 }
    }

    internal fun normalizeBlocks(blocks: JSONArray): String {
        val normalized = JSONArray()
        for (index in 0 until blocks.length()) {
            val block = blocks.optJSONObject(index) ?: continue
            val content = block.optString("content").trim()
            if (content.isBlank()) continue
            val out = JSONObject()
                .put("type", block.optString("type").trim().ifBlank { "concept" })
                .put("content", content)
            block.optString("title").trim().takeIf { it.isNotBlank() }?.let { out.put("title", it) }
            block.optString("formula").trim().takeIf { it.isNotBlank() }?.let { out.put("formula", it) }
            val steps = block.optJSONArray("steps")
            if (steps != null) {
                val normalizedSteps = JSONArray()
                for (stepIndex in 0 until minOf(steps.length(), 16)) {
                    steps.optString(stepIndex).trim().takeIf { it.isNotBlank() }?.let(normalizedSteps::put)
                }
                if (normalizedSteps.length() > 0) out.put("steps", normalizedSteps)
            }
            block.optString("step").trim().takeIf { it.isNotBlank() }?.let { out.put("step", it) }
            block.optJSONObject("example")?.let { example ->
                val normalizedExample = JSONObject()
                listOf("question", "prompt", "answer", "solution", "reasoning").forEach { key ->
                    example.optString(key).trim().takeIf { it.isNotBlank() }?.let { normalizedExample.put(key, it) }
                }
                normalizeOptions(example.opt("options"))?.let { normalizedExample.put("options", it) }
                if (normalizedExample.length() > 0) out.put("example", normalizedExample)
            }
            normalizeOptions(block.opt("options"))?.let { out.put("options", it) }
            listOf("question", "prompt", "answer", "correctAnswer", "explanation", "reasoning", "solution").forEach { key ->
                block.optString(key).trim().takeIf { it.isNotBlank() }?.let { out.put(key, it.take(if (key == "question" || key == "prompt") 2000 else 3000)) }
            }
            normalized.put(out)
        }
        return normalized.toString()
    }
}
