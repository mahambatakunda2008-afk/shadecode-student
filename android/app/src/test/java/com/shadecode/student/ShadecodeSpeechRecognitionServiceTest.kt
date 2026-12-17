package com.shadecode.student

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechRecognitionServiceTest {
    private val supported = setOf(ShadecodeSpeechLanguage.SHONA, ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE)
    private val audio = ShadecodeSpeechAudioInput(byteArrayOf(0, 0, 1, 0), 16_000)
    private val request = ShadecodeSpeechRecognitionRequest(
        preferredLanguages = listOf(ShadecodeSpeechLanguage.SHONA),
    )

    private class FakeRecognizer(
        override val capabilities: ShadecodeSpeechRecognitionCapabilities,
        private val result: ShadecodeSpeechRecognitionOutcome,
    ) : ShadecodeSpeechRecognizer, ShadecodeSpeechEngineReadiness, ShadecodeSpeechRemoteDataRequirement {
        override val isReady = true
        override val remoteInput = ShadecodeSpeechRemoteInput.AUDIO
        var calls = 0
        override suspend fun recognize(
            audio: ShadecodeSpeechAudioInput,
            request: ShadecodeSpeechRecognitionRequest,
            partialResults: ShadecodeSpeechPartialResultListener?,
        ): ShadecodeSpeechRecognitionOutcome {
            calls += 1
            return result
        }
    }

    private fun capabilities(runtime: ShadecodeSpeechRecognitionRuntime) =
        ShadecodeSpeechRecognitionCapabilities(
            runtime = runtime,
            supportedLanguages = supported,
            supportsPartialResults = false,
            supportsWordTimestamps = false,
            supportsWordLanguageHypotheses = false,
        )

    private fun success(runtime: ShadecodeSpeechRecognitionRuntime) =
        ShadecodeSpeechRecognitionOutcome.Success(
            ShadecodeSpeechRecognitionResult(
                transcript = ShadecodeAudioTranscript(
                    spans = listOf(ShadecodeAudioSpan("Mhoro", 0L, 250L, null, null)),
                    mode = ShadecodeTranscriptMode.VERBATIM,
                ),
                runtime = runtime,
                engineId = "test-engine",
                wordLevelEvidenceAvailable = false,
            ),
        )

    @Test
    fun serviceInvokesLocalEngineAndReturnsValidatedTranscript() = runBlocking {
        val local = FakeRecognizer(
            capabilities(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE),
            success(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE),
        )
        val service = ShadecodeSpeechRecognitionService(listOf(local), { false })

        val result = service.recognize(audio, request)

        assertTrue(result is ShadecodeSpeechRecognitionOutcome.Success)
        assertEquals(1, local.calls)
    }

    @Test
    fun offlineRequestNeverInvokesRemoteEngine() = runBlocking {
        val remote = FakeRecognizer(
            capabilities(ShadecodeSpeechRecognitionRuntime.REMOTE),
            success(ShadecodeSpeechRecognitionRuntime.REMOTE),
        )
        val service = ShadecodeSpeechRecognitionService(listOf(remote), { true })

        val result = service.recognize(audio, request)

        assertEquals(
            ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.OfflineEngineUnavailable,
            ),
            result,
        )
        assertEquals(0, remote.calls)
    }

    @Test
    fun serviceRejectsProviderThatLiesAboutItsRuntime() = runBlocking {
        val local = FakeRecognizer(
            capabilities(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE),
            success(ShadecodeSpeechRecognitionRuntime.REMOTE),
        )
        val service = ShadecodeSpeechRecognitionService(listOf(local), { false })

        val result = service.recognize(audio, request)

        assertEquals(
            ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.EngineFailure(
                    "Recognition runtime did not match declared engine capabilities.",
                ),
            ),
            result,
        )
    }
    @Test
    fun localFailureRetriesOnlineOnlyWithExplicitAudioConsent() = runBlocking {
        val local = FakeRecognizer(
            capabilities(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE),
            ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.EngineFailure("local failure"),
            ),
        )
        val remote = FakeRecognizer(
            capabilities(ShadecodeSpeechRecognitionRuntime.REMOTE),
            success(ShadecodeSpeechRecognitionRuntime.REMOTE),
        )
        val consentedRequest = request.copy(
            requireOffline = false,
            allowOnlineEnhancement = true,
            allowAudioUpload = true,
        )
        val service = ShadecodeSpeechRecognitionService(listOf(local, remote), { true })

        val result = service.recognize(audio, consentedRequest)

        assertTrue(result is ShadecodeSpeechRecognitionOutcome.Success)
        assertEquals(1, local.calls)
        assertEquals(1, remote.calls)
        assertEquals(
            ShadecodeSpeechRecognitionRuntime.REMOTE,
            (result as ShadecodeSpeechRecognitionOutcome.Success).result.runtime,
        )
    }

    @Test
    fun localFailureNeverUploadsWithoutAudioConsent() = runBlocking {
        val local = FakeRecognizer(
            capabilities(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE),
            ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.EngineFailure("local failure"),
            ),
        )
        val remote = FakeRecognizer(
            capabilities(ShadecodeSpeechRecognitionRuntime.REMOTE),
            success(ShadecodeSpeechRecognitionRuntime.REMOTE),
        )
        val service = ShadecodeSpeechRecognitionService(listOf(local, remote), { true })

        val result = service.recognize(audio, request)

        assertTrue(result is ShadecodeSpeechRecognitionOutcome.Failure)
        assertEquals(1, local.calls)
        assertEquals(0, remote.calls)
    }

}
