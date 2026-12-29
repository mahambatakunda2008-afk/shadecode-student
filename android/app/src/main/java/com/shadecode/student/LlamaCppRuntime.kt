package com.shadecode.student

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean

/** Real GGUF runtime backed by llama.cpp through JNI. */
class LlamaCppRuntime(context: Context) : NativeLocalModelRuntime {
    private val modelManager = NativeLocalModelManager(context.applicationContext)

    private val closed = AtomicBoolean(false)

    init {
        System.loadLibrary("shadecode_cortex_native")
        nativeCoordinator.acquire()
    }

    override suspend fun installedModels(): List<NativeLocalModelSpec> = withContext(Dispatchers.IO) {
        NativeLocalModelCatalog.models.filter { it.enabled && modelManager.isInstalled(it) }
    }

    override suspend fun isReady(modelId: String): Boolean = withContext(Dispatchers.IO) {
        val job = currentCoroutineContext()[Job] ?: return@withContext false
        if (closed.get() || !job.isActive) return@withContext false
        val model = NativeLocalModelCatalog.models.firstOrNull { it.id == modelId && it.enabled } ?: return@withContext false
        if (!modelManager.isInstalled(model)) return@withContext false
        if (!modelManager.gemmaDeviceReadiness().supported) return@withContext false
        val modelPath = modelManager.modelFile(model).absolutePath
        nativeCoordinator.withLockIf({ !closed.get() && job.isActive }) {
            ensureNativeModelLoaded(modelPath)
        } ?: false
    }

    override suspend fun generate(modelId: String, prompt: String, maxTokens: Int): String? = withContext(Dispatchers.Default) {
        val job = currentCoroutineContext()[Job] ?: return@withContext null
        if (closed.get() || !job.isActive) return@withContext null
        val model = NativeLocalModelCatalog.models.firstOrNull { it.id == modelId && it.enabled } ?: return@withContext null
        if (!modelManager.isInstalled(model)) return@withContext null
        if (!modelManager.gemmaDeviceReadiness().supported) return@withContext null
        val modelPath = modelManager.modelFile(model).absolutePath
        nativeCoordinator.withLockIf({ !closed.get() && job.isActive }) {
            if (!ensureNativeModelLoaded(modelPath)) return@withLockIf null
            nativeGenerate(formatGemmaPrompt(prompt, MAX_PROMPT_CHARS), maxTokens.coerceIn(16, 512))
                ?.trim()
                ?.takeIf { it.isNotBlank() }
        }
    }

    override suspend fun unload(modelId: String) = withContext(Dispatchers.IO) {
        val job = currentCoroutineContext()[Job] ?: return@withContext
        if (closed.get() || !job.isActive) return@withContext
        nativeCoordinator.withLockIf({ !closed.get() && job.isActive }) {
            // Another live wrapper may still be between isReady() and generate().
            if (nativeCoordinator.shouldUnloadSharedRuntime() && nativeIsLoaded()) {
                nativeCoordinator.clearLoadedModel()
                nativeUnload()
            }
        }
        Unit
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        // Final release takes the same coordinator lock as generation. It waits
        // for in-flight JNI work without blocking Compose disposal / the UI thread.
        Thread({
            nativeCoordinator.release {
                if (nativeIsLoaded()) nativeUnload()
            }
        }, "cortex-native-unload").start()
    }

    /** Must be called while holding the coordinator lock. */
    private fun ensureNativeModelLoaded(modelPath: String): Boolean {
        val isLoaded = nativeIsLoaded()
        if (nativeCoordinator.shouldReuseLoadedModel(isLoaded, modelPath)) return true

        // The JNI runtime is process-global. Never silently serve model A for a
        // request targeting model B, even if a future catalog enables both.
        if (isLoaded) nativeUnload()
        nativeCoordinator.clearLoadedModel()

        if (!nativeLoad(modelPath)) return false
        nativeCoordinator.markModelLoaded(modelPath)
        return true
    }

    private external fun nativeLoad(path: String): Boolean
    private external fun nativeIsLoaded(): Boolean
    private external fun nativeGenerate(prompt: String, maxTokens: Int): String?
    private external fun nativeUnload()

    companion object {
        // JNI owns one process-wide llama.cpp model/context, even if the UI creates
        // multiple runtime wrappers. Every native call and final release uses this gate.
        private val nativeCoordinator = NativeRuntimeCoordinator()
        private const val MAX_PROMPT_CHARS = 12_000
    }
}
