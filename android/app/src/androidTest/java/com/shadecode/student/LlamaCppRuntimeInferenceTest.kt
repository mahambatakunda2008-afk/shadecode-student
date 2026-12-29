package com.shadecode.student

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Opt-in end-to-end test for the real GGUF + llama.cpp path.
 *
 * The normal Android CI suite deliberately does not download a model. Run this
 * test only after placing the checksum-verified Gemma fixture in the app's
 * private cortex-models directory and setting the instrumentation argument.
 */
@RunWith(AndroidJUnit4::class)
class LlamaCppRuntimeInferenceTest {
    @Test
    fun verifiedGemmaModelLoadsGeneratesAndServesASecondRequest() = runBlocking {
        val arguments = InstrumentationRegistry.getArguments()
        assumeTrue(
            "GGUF integration is opt-in; set cortex_gguf_integration=true to run.",
            arguments.getString("cortex_gguf_integration") == "true",
        )

        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val model = NativeLocalModelCatalog.models.first { it.id == "gemma-3-270m-it-q4" }
        val manager = NativeLocalModelManager(context)
        assertTrue(
            "The checksum-verified Gemma GGUF must be installed in app-private storage.",
            manager.isInstalled(model),
        )

        val runtime = LlamaCppRuntime(context)
        try {
            assertTrue("llama.cpp must load the installed GGUF model.", runtime.isReady(model.id))

            val first = withTimeout(120_000) {
                runtime.generate(
                    model.id,
                    "Explain photosynthesis to a secondary-school student in one clear sentence.",
                    64,
                )
            }
            assertNotNull("The first real GGUF inference must return text.", first)
            assertTrue("The first inference must return useful non-empty text.", first.orEmpty().length >= 12)

            // A second request catches stale KV/sampler state and verifies that
            // a successfully loaded process-wide model can be reused.
            val second = withTimeout(120_000) {
                runtime.generate(
                    model.id,
                    "What is the purpose of the mitochondrion? Answer briefly.",
                    64,
                )
            }
            assertNotNull("A second inference must succeed without reloading the model.", second)
            assertTrue("The second inference must return useful non-empty text.", second.orEmpty().length >= 12)
        } finally {
            runtime.close()
        }
    }
}
