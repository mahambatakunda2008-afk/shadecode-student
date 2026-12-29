package com.shadecode.student

import android.app.ActivityManager
import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Single Cortex generation entry point. */
class NativeCortexOrchestrator(
    private val local: NativeCortex = NativeCortex(),
    private val gguf: NativeLocalModelRuntime = LlamaCppRuntime(NativeRuntimeContext.require()),
    private val cloud: NativeCloudCortex = NativeCloudCortex(),
) {
    suspend fun generateLesson(
        session: NativeSession,
        subjectId: String,
        subject: String,
        topic: String,
        level: String,
        executionMode: NativeExecutionMode = NativeExecutionMode.AUTO,
    ): NativeLessonEntity? {
        // A recent account-scoped cloud-memory snapshot enriches offline teaching without requiring a connection.
        val learnerMemory = withContext(Dispatchers.IO) {
            runCatching {
                NativeStore(NativeRuntimeContext.require())
                    .readLearnerMemoryContext(session.userId, subject, topic)
            }.getOrDefault("")
        }

        val permission = NativeExecutionPolicy.permissions(executionMode)
        if (permission.mayUseLocal) {
            val model = NativeLocalModelCatalog.recommendedFor(availableRamMb())
            if (model != null && gguf.isReady(model.id)) {
                gguf.generate(model.id, buildLessonPrompt(subject, topic, level, learnerMemory), 420)
                    ?.let { parseLocalLesson(it, subjectId, topic) }
                    ?.let { return it }
            }
            local.generateLesson(subject, topic, level, learnerMemory)
                ?.let { return it.copy(subjectId = subjectId) }
        }

        // Strict local-only ends here. It must never quietly fall through to cloud.
        if (!permission.mayUseCloud) return null
        return withContext(Dispatchers.IO) {
            cloud.generateLesson(session, subjectId, subject, topic, level)
        }
    }

    suspend fun warmLocalModel(
        executionMode: NativeExecutionMode = NativeExecutionMode.AUTO,
    ): Boolean {
        // Warming a model is still local execution. Respect cloud-only before
        // probing model readiness or invoking either local runtime.
        if (!NativeExecutionPolicy.permissions(executionMode).mayUseLocal) return false
        val model = NativeLocalModelCatalog.recommendedFor(availableRamMb())
        if (model != null && gguf.isReady(model.id)) return true
        return local.warmup()
    }

    fun close() {
        gguf.close()
        local.close()
    }

    private fun buildLessonPrompt(subject: String, topic: String, level: String, learnerMemory: String): String = """
You are Cortex, Shadecode Student's offline teaching engine.
Teach $topic in $subject to a $level student.
${if (learnerMemory.isNotBlank()) "Learner context (private, provisional learning signals):\\n$learnerMemory\\nTreat these as hints, not proof of mastery." else ""}
Return ONLY JSON with this shape:
{"title":"specific title","description":"short description","difficulty":"intermediate","blocks":[{"type":"concept|definition|formula|example|checkpoint|misconception|application|practice|summary|tip","title":"heading","content":"substantive teaching content"}]}
Use 8-12 useful blocks. Teach understanding, not a generic summary. Include precise definitions, intuition, worked reasoning, common mistakes and practice. Use LaTeX for mathematics. Do not invent citations.
""".trimIndent()

    private fun parseLocalLesson(raw: String, subjectId: String, topic: String): NativeLessonEntity? {
        val start = raw.indexOf('{')
        val end = raw.lastIndexOf('}')
        if (start < 0 || end <= start) return null
        val json = runCatching { org.json.JSONObject(raw.substring(start, end + 1)) }.getOrNull() ?: return null
        val blocks = json.optJSONArray("blocks") ?: return null
        if (blocks.length() < 8) return null
        val normalized = org.json.JSONArray()
        for (i in 0 until blocks.length()) {
            val block = blocks.optJSONObject(i) ?: continue
            val type = block.optString("type").trim().lowercase()
            val content = block.optString("content").trim()
            if (type.isBlank() || content.length < 12) continue
            normalized.put(org.json.JSONObject().apply {
                put("type", type)
                block.optString("title").trim().takeIf { it.isNotBlank() }?.let { put("title", it) }
                put("content", content)
            })
        }
        if (normalized.length() < 8) return null
        return NativeLessonEntity(
            "local:gguf:${java.util.UUID.randomUUID()}",
            subjectId,
            topic.take(500),
            json.optString("title").ifBlank { topic }.take(255),
            json.optString("description").take(1000),
            json.optString("difficulty").ifBlank { "intermediate" }.take(40),
            normalized.toString(),
            0f,
        )
    }

    /**
     * Runtime.maxMemory() is only the app's Java heap cap, not device RAM.
     * Using it here incorrectly hides every multi-hundred-MB local model on
     * ordinary phones, even when the device has enough physical memory.
     */
    private fun availableRamMb(): Int {
        val context = NativeRuntimeContext.require()
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return 0
        val memory = ActivityManager.MemoryInfo()
        manager.getMemoryInfo(memory)
        return (memory.totalMem / (1024L * 1024L)).toInt()
    }
}
