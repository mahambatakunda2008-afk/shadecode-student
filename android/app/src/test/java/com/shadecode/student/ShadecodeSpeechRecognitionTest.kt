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
    fun wordLanguageHypothesesRequireWordTimestamps() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            capableOfflineEngine.copy(supportsWordTimestamps = false)
        }
    }
}
