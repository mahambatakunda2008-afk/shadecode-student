package com.shadecode.student

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean

/** Real GGUF runtime backed by llama.cpp through JNI. */
class LlamaCppRuntime(context: Context) : NativeLocalModelRuntime {
    private val modelManager = NativeLocalModelManager(context.applicationContext)

    private val closed = AtomicBoolean(false)

    init {
        System.loadLibrary("shadecode_cortex_native")
        synchronized(nativeLock) { activeRuntimes++ }
    }

    override suspend fun installedModels(): List<NativeLocalModelSpec> = withContext(Dispatchers.IO) {
        NativeLocalModelCatalog.models.filter { it.enabled && modelManager.isInstalled(it) }
    }

    override suspend fun isReady(modelId: String): Boolean = withContext(Dispatchers.IO) {
        if (closed.get()) return@withContext false
        val model = NativeLocalModelCatalog.models.firstOrNull { it.id == modelId && it.enabled } ?: return@withContext false
        if (!modelManager.isInstalled(model)) return@withContext false
        if (!modelManager.gemmaDeviceReadiness().supported) return@withContext false
        val modelPath = modelManager.modelFile(model).absolutePath
        synchronized(nativeLock) {
            !closed.get() && ensureNativeModelLoaded(modelPath)
        }
    }

    override suspend fun generate(modelId: String, prompt: String, maxTokens: Int): String? = withContext(Dispatchers.Default) {
        if (closed.get()) return@withContext null
        val model = NativeLocalModelCatalog.models.firstOrNull { it.id == modelId && it.enabled } ?: return@withContext null
        if (!modelManager.isInstalled(model)) return@withContext null
        if (!modelManager.gemmaDeviceReadiness().supported) return@withContext null
        val modelPath = modelManager.modelFile(model).absolutePath
        synchronized(nativeLock) {
            if (closed.get()) return@synchronized null
            if (!ensureNativeModelLoaded(modelPath)) return@synchronized null
            nativeGenerate(formatGemmaPrompt(prompt, MAX_PROMPT_CHARS), maxTokens.coerceIn(16, 512))
                ?.trim()
                ?.takeIf { it.isNotBlank() }
        }
    }

    override suspend fun unload(modelId: String) = withContext(Dispatchers.IO) {
        if (closed.get()) return@withContext
        synchronized(nativeLock) {
            if (closed.get()) return@withContext
            // JNI owns one process-wide model/context. A wrapper may release it
            // only when it is the final live wrapper; otherwise another screen
            // could lose its model between isReady() and generate().
            if (shouldUnloadSharedNativeRuntime(activeRuntimes) && nativeIsLoaded()) {
                nativeUnload()
                loadedModelPath = null
            }
        }
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        // llama_free() can take noticeable time for a 250 MB model. Do not block
        // Compose disposal / the UI thread while releasing native memory.
        Thread({
            synchronized(nativeLock) {
                activeRuntimes = (activeRuntimes - 1).coerceAtLeast(0)
                // A new Verify screen may have opened before this cleanup ran.
                // Keep the shared process runtime alive while any wrapper is active.
                if (activeRuntimes == 0) {
                    if (nativeIsLoaded()) nativeUnload()
                    loadedModelPath = null
                }
            }
        }, "cortex-native-unload").start()
    }

    /** Must be called while holding nativeLock. */
    private fun ensureNativeModelLoaded(modelPath: String): Boolean {
        val isLoaded = nativeIsLoaded()
        if (shouldReuseLoadedNativeModel(isLoaded, loadedModelPath, modelPath)) return true

        // The JNI runtime is process-global. Never silently serve model A for a
        // request targeting model B, even if a future catalog enables both.
        if (isLoaded) nativeUnload()
        loadedModelPath = null

        if (!nativeLoad(modelPath)) return false
        loadedModelPath = modelPath
        return true
    }

    private external fun nativeLoad(path: String): Boolean
    private external fun nativeIsLoaded(): Boolean
    private external fun nativeGenerate(prompt: String, maxTokens: Int): String?
    private external fun nativeUnload()

    companion object {
        // JNI owns one process-wide llama.cpp model/context, even if the UI creates
        // multiple runtime wrappers. The lock must therefore be process-wide too.
        private val nativeLock = Any()
        private var activeRuntimes = 0
        private var loadedModelPath: String? = null
        private const val MAX_PROMPT_CHARS = 12_000
    }
}

/** True only when unloading cannot invalidate another live runtime wrapper. */
internal fun shouldUnloadSharedNativeRuntime(activeRuntimes: Int): Boolean =
    activeRuntimes <= 1

/** Reuse the process-wide native model only when its identity is known and matches. */
internal fun shouldReuseLoadedNativeModel(
    isLoaded: Boolean,
    loadedModelPath: String?,
    requestedModelPath: String,
): Boolean = isLoaded && loadedModelPath == requestedModelPath
