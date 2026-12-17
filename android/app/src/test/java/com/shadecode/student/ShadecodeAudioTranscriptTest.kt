package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeAudioTranscriptTest {
    @Test
    fun mixedLanguageSpansPreserveOriginalWordsAndOrder() {
        val transcript = ShadecodeAudioTranscript(
            spans = listOf(
                ShadecodeAudioSpan("Mangwanani", 0, 420, "sn", 0.97f),
                ShadecodeAudioSpan("today", 430, 700, "en-ZW", 0.95f),
                ShadecodeAudioSpan("we study algebra", 710, 1500, "en", 0.93f),
            ),
        )

        assertEquals("Mangwanani today we study algebra", transcript.verbatimText)
        assertEquals(transcript.verbatimText, transcript.displayText)
        assertFalse(transcript.hasUncertainLanguage)
    }

    @Test
    fun educationalNormalizationNeverOverwritesVerbatimTranscript() {
        val transcript = ShadecodeAudioTranscript(
            spans = listOf(
                ShadecodeAudioSpan(
                    text = "tiri kuita maths",
                    startMs = 0,
                    endMs = 900,
                    languageTag = "sn",
                    confidence = 0.88f,
                    normalizedText = "tiri kudzidza mathematics",
                ),
            ),
            mode = ShadecodeTranscriptMode.EDUCATIONAL_NORMALIZATION,
        )

        assertEquals("tiri kuita maths", transcript.verbatimText)
        assertEquals("tiri kudzidza mathematics", transcript.displayText)
    }

    @Test
    fun unknownOrLowConfidenceLanguageIsMarkedUncertain() {
        val unknown = ShadecodeAudioTranscript(
            listOf(ShadecodeAudioSpan("ndoziva", 0, 500, null, null)),
        )
        val lowConfidence = ShadecodeAudioTranscript(
            listOf(ShadecodeAudioSpan("ndoziva", 0, 500, "sn", 0.42f)),
        )

        assertTrue(unknown.hasUncertainLanguage)
        assertTrue(lowConfidence.hasUncertainLanguage)
    }

    @Test
    fun transcriptSpanRetainsModernSpeechRegisterMetadata() {
        val span = ShadecodeAudioSpan(
            text = "tiri busy manje",
            startMs = 0,
            endMs = 800,
            languageTag = "sn",
            confidence = 0.86f,
            speechStyle = ShadecodeSpeechStyle(
                register = ShadecodeSpeechRegister.URBAN,
                regionHint = "Harare",
            ),
        )

        assertEquals(ShadecodeSpeechRegister.URBAN, span.speechStyle.register)
        assertEquals("Harare", span.speechStyle.regionHint)
        assertEquals("tiri busy manje", span.text)
    }

    @Test(expected = IllegalArgumentException::class)
    fun confidenceOutsideRangeIsRejected() {
        ShadecodeAudioSpan("hello", 0, 100, "en", 1.2f)
    }

    @Test(expected = IllegalArgumentException::class)
    fun negativeTimeIsRejected() {
        ShadecodeAudioSpan("hello", -1, 100, "en", 0.9f)
    }
}
