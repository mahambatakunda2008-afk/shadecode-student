package com.shadecode.student

import android.app.ActivityManager
import android.content.Context

/**
 * Local-first companion chat runtime.
 *
 * It tries an installed, supported GGUF model first, then the device's ML Kit
 * GenAI Prompt model. It never silently falls back to cloud inference. A null
 * result means no supported local model could answer; the caller can then
 * offer an authenticated remote route or explain that connectivity is needed.
 */
class NativeCortexChatOrchestrator(
    private val local: NativeCortex = NativeCortex(),
    private val gguf: NativeLocalModelRuntime = LlamaCppRuntime(NativeRuntimeContext.require()),
) {
    suspend fun reply(request: NativeCortexChatRequest): NativeCortexChatResponse? {
        request.validate()
        val spec = NativeLocalModelCatalog.recommendedFor(availableRamMb())
        if (spec != null && gguf.isReady(spec.id)) {
            val text = runCatching {
                gguf.generate(spec.id, buildNativeCortexChatPrompt(request), MAX_LOCAL_REPLY_TOKENS)
                    ?.trim()?.takeIf { it.isNotBlank() && it.length <= MAX_REPLY_CHARS }
            }.getOrNull()
            if (text != null) {
                return NativeCortexChatResponse(
                    requestId = request.requestId,
                    reply = text,
                    mode = NativeCortexExecutionMode.LOCAL,
                    provider = "llama.cpp",
                    model = spec.id,
                    offline = true,
                )
            }
        }

        val nanoReply = local.generateChatReply(request) ?: return null
        return NativeCortexChatResponse(
            requestId = request.requestId,
            reply = nanoReply,
            mode = NativeCortexExecutionMode.LOCAL,
            provider = "google-mlkit-genai",
            model = "on-device-prompt",
            offline = true,
        )
    }

    fun close() {
        gguf.close()
        local.close()
    }

    private fun availableRamMb(): Int {
        val context = NativeRuntimeContext.require()
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return 0
        val memory = ActivityManager.MemoryInfo()
        manager.getMemoryInfo(memory)
        return (memory.totalMem / (1024L * 1024L)).toInt()
    }

    companion object {
        private const val MAX_LOCAL_REPLY_TOKENS = 900
        private const val MAX_REPLY_CHARS = 30_000
    }
}
