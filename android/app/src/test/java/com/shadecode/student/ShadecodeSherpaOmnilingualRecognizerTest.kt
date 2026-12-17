package com.shadecode.student

import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class ShadecodeSherpaOmnilingualRecognizerTest {
    @get:Rule
    val temporaryFolder = TemporaryFolder()

    private fun audio() = ShadecodeSpeechAudioInput(
        pcm16Mono = byteArrayOf(0x00, 0x00, 0x00, 0x00),
        sampleRateHz = 16_000,
    )

    @Test
    fun declaresOnlyCapabilitiesTheCtcAdapterActuallyProvides() {
        val recognizer = ShadecodeSherpaOmnilingualRecognizer(temporaryFolder.root)

        assertFalse(recognizer.capabilities.supportsPartialResults)
        assertFalse(recognizer.capabilities.supportsWordTimestamps)
        assertFalse(recognizer.capabilities.supportsWordLanguageHypotheses)
        assertTrue(recognizer.capabilities.isFullyOffline)
    }

    @Test
    fun missingModelPackReturnsActionableFailureWithoutLoadingNativeRuntime() = runBlocking {
        val recognizer = ShadecodeSherpaOmnilingualRecognizer(temporaryFolder.root)

        val outcome = recognizer.recognize(
            audio = audio(),
            request = ShadecodeSpeechRecognitionRequest(
                preferredLanguages = listOf(ShadecodeSpeechLanguage.SHONA),
            ),
        )

        assertEquals(
            ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.ModelNotInstalled("model.int8.onnx"),
            ),
            outcome,
        )
    }

    @Test
    fun rejectsLanguageOutsideTheEvaluatedReleaseSet() = runBlocking {
        val recognizer = ShadecodeSherpaOmnilingualRecognizer(temporaryFolder.root)

        val outcome = recognizer.recognize(
            audio = audio(),
            request = ShadecodeSpeechRecognitionRequest(
                preferredLanguages = listOf(ShadecodeSpeechLanguage.NDEBELE),
            ),
        )

        assertEquals(
            ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.UnsupportedLanguages(
                    setOf(ShadecodeSpeechLanguage.NDEBELE),
                ),
            ),
            outcome,
        )
    }

    @Test
    fun refusesRequestsThatNeedWordLevelCodeSwitchEvidence() = runBlocking {
        val recognizer = ShadecodeSherpaOmnilingualRecognizer(File(temporaryFolder.root, "not-installed"))

        val outcome = recognizer.recognize(
            audio = audio(),
            request = ShadecodeSpeechRecognitionRequest(
                preferredLanguages = listOf(ShadecodeSpeechLanguage.SHONA),
                requireWordLevelEvidence = true,
            ),
        )

        assertEquals(
            ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.WordLevelEvidenceUnavailable,
            ),
            outcome,
        )
    }
}
