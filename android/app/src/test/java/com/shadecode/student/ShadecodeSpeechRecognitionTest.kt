package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ShadecodeSpeechRecognitionTest {
    private val request = ShadecodeSpeechRecognitionRequest(
        preferredLanguages = listOf(
            ShadecodeSpeechLanguage.SHONA,
            ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
        ),
        requireOffline = true,
        requireWordLevelEvidence = true,
    )

    private val capableOfflineEngine = ShadecodeSpeechRecognitionCapabilities(
        runtime = ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE,
        supportedLanguages = setOf(
            ShadecodeSpeechLanguage.SHONA,
            ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
        ),
        supportsPartialResults = true,
        supportsWordTimestamps = true,
        supportsWordLanguageHypotheses = true,
    )

    @Test
    fun acceptsOfflineEngineWithWordLevelLanguageEvidence() {
        assertNull(ShadecodeSpeechRecognitionPolicy.validate(request, capableOfflineEngine))
    }

    @Test
    fun rejectsPlatformEngineThatOnlyReturnsSentenceTextForWordLevelRequest() {
        val platformOnly = capableOfflineEngine.copy(
            runtime = ShadecodeSpeechRecognitionRuntime.PLATFORM_ON_DEVICE,
            supportsWordTimestamps = false,
            supportsWordLanguageHypotheses = false,
        )

        assertEquals(
            ShadecodeSpeechRecognitionFailure.WordLevelEvidenceUnavailable,
            ShadecodeSpeechRecognitionPolicy.validate(request, platformOnly),
        )
    }

    @Test
    fun rejectsRemoteEngineWhenOfflineIsRequired() {
        val remote = capableOfflineEngine.copy(runtime = ShadecodeSpeechRecognitionRuntime.REMOTE)

        assertEquals(
            ShadecodeSpeechRecognitionFailure.OfflineEngineUnavailable,
            ShadecodeSpeechRecognitionPolicy.validate(request, remote),
        )
    }

    @Test
    fun rejectsMissingLanguageInsteadOfSilentlyChangingLanguage() {
        val englishOnly = capableOfflineEngine.copy(
            supportedLanguages = setOf(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE),
        )

        assertEquals(
            ShadecodeSpeechRecognitionFailure.UnsupportedLanguages(setOf(ShadecodeSpeechLanguage.SHONA)),
            ShadecodeSpeechRecognitionPolicy.validate(request, englishOnly),
        )
    }



    @Test
    fun resultCannotClaimWordLevelEvidenceNotDeclaredByEngine() {
        val sentenceOnly = capableOfflineEngine.copy(
            supportsWordTimestamps = false,
            supportsWordLanguageHypotheses = false,
        )
        val result = ShadecodeSpeechRecognitionResult(
            transcript = ShadecodeAudioTranscript(
                spans = listOf(
                    ShadecodeAudioSpan(
                        text = "mhoroi",
                        startMs = 0,
                        endMs = 500,
                        languageTag = "sn",
                        confidence = 0.9f,
                    ),
                ),
            ),
            runtime = ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE,
            engineId = "test-sentence-engine",
            wordLevelEvidenceAvailable = true,
        )
        org.junit.Assert.assertTrue(
            ShadecodeSpeechRecognitionPolicy.validateResult(
                request.copy(requireWordLevelEvidence = false),
                sentenceOnly,
                result,
            ) is ShadecodeSpeechRecognitionFailure.EngineFailure,
        )
    }

    @Test
    fun requestForWordEvidenceRejectsResultWithoutIt() {
        val result = ShadecodeSpeechRecognitionResult(
            transcript = ShadecodeAudioTranscript(
                spans = listOf(
                    ShadecodeAudioSpan(
                        text = "mhoroi",
                        startMs = 0,
                        endMs = 500,
                        languageTag = "sn",
                        confidence = 0.9f,
                    ),
                ),
            ),
            runtime = ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE,
            engineId = "test-sentence-engine",
            wordLevelEvidenceAvailable = false,
        )
        assertEquals(
            ShadecodeSpeechRecognitionFailure.WordLevelEvidenceUnavailable,
            ShadecodeSpeechRecognitionPolicy.validateResult(request, capableOfflineEngine, result),
        )
    }

    @Test
    fun pcmInputRequiresSupportedSampleRateAndComplete16BitSamples() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechAudioInput(byteArrayOf(1, 2, 3), 16_000)
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechAudioInput(byteArrayOf(1, 2), 7_999)
        }
    }

    @Test
    fun pcmInputRejectsEmptyAndOversizedBuffers() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechAudioInput(byteArrayOf(), 16_000)
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            ShadecodeSpeechAudioInput(ByteArray(10 * 1024 * 1024 + 2), 16_000)
        }
    }

    @Test
    fun wordLanguageHypothesesRequireWordTimestamps() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            capableOfflineEngine.copy(supportsWordTimestamps = false)
        }
    }
}
