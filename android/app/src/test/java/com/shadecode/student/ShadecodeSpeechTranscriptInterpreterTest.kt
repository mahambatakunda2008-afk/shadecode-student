package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechTranscriptInterpreterTest {
    private fun approvedEntry(
        language: ShadecodeSpeechLanguage,
        text: String = "mhoroi",
    ) = ShadecodeSpeechExpressionEntry(
        entryId = "entry-${language.tag}",
        variants = listOf(
            ShadecodeSpeechExpressionVariant(
                text = text,
                language = language,
                regionTags = setOf("general"),
                register = ShadecodeSpeechRegister.CONVERSATIONAL,
            ),
        ),
        senses = listOf(
            ShadecodeSpeechExpressionSense(
                senseId = "sense-${language.tag}",
                gloss = "greeting",
                explanation = "Reviewed test annotation.",
            ),
        ),
        sourceId = "test-source",
        annotationVersion = "1",
        review = ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE,
        provenance = ShadecodeSpeechAnnotationProvenance(
            sourceReference = "test-licensed-text",
            consentBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
            rightsReview = ShadecodeSpeechRightsReview.CLEARED,
            nativeSpeakerReviewerIds = setOf("reviewer-one", "reviewer-two"),
        ),
    )

    @Test
    fun interpretationUsesDetectedLanguageAndPreservesOriginalText() {
        val analysis = ShadecodeCodeSwitchAnalysis(
            originalText = "mhoroi",
            segments = listOf(
                ShadecodeSpeechLanguageSegment(
                    language = ShadecodeSpeechLanguage.SHONA,
                    text = "mhoroi",
                    startMs = 0,
                    endMs = 500,
                    confidence = 0.91f,
                    isUncertain = false,
                    style = ShadecodeSpeechStyle(ShadecodeSpeechRegister.CONVERSATIONAL, "general"),
                ),
            ),
            languageTransitions = 0,
            containsCodeSwitching = false,
            hasUncertainSpans = false,
        )
        val result = ShadecodeSpeechTranscriptInterpreter.interpret(
            analysis,
            listOf(approvedEntry(ShadecodeSpeechLanguage.SHONA)),
        )

        assertEquals("mhoroi", result.originalText)
        assertEquals("greeting", result.segments.single().expression.bestCandidate?.sense?.gloss)
        assertFalse(result.requiresClarification)
    }

    @Test
    fun sameSurfaceFormInAnotherLanguageDoesNotBorrowShonaMeaning() {
        val analysis = ShadecodeCodeSwitchAnalysis(
            originalText = "mhoroi",
            segments = listOf(
                ShadecodeSpeechLanguageSegment(
                    language = ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
                    text = "mhoroi",
                    startMs = 0,
                    endMs = 500,
                    confidence = 0.9f,
                    isUncertain = false,
                    style = ShadecodeSpeechStyle(),
                ),
            ),
            languageTransitions = 0,
            containsCodeSwitching = false,
            hasUncertainSpans = false,
        )
        val result = ShadecodeSpeechTranscriptInterpreter.interpret(
            analysis,
            listOf(approvedEntry(ShadecodeSpeechLanguage.SHONA)),
        )

        assertNull(result.segments.single().expression.bestCandidate)
        assertTrue(result.requiresClarification)
    }

    @Test
    fun uncertainLanguageIsNeverForcedThroughLexicon() {
        val analysis = ShadecodeCodeSwitchAnalysis(
            originalText = "mhoroi",
            segments = listOf(
                ShadecodeSpeechLanguageSegment(
                    language = ShadecodeSpeechLanguage.UNKNOWN,
                    text = "mhoroi",
                    startMs = 0,
                    endMs = 500,
                    confidence = 0.52f,
                    isUncertain = true,
                    style = ShadecodeSpeechStyle(),
                ),
            ),
            languageTransitions = 0,
            containsCodeSwitching = false,
            hasUncertainSpans = true,
        )
        val result = ShadecodeSpeechTranscriptInterpreter.interpret(
            analysis,
            listOf(approvedEntry(ShadecodeSpeechLanguage.SHONA)),
        )

        assertTrue(result.hasUncertainLanguage)
        assertTrue(result.requiresClarification)
        assertNull(result.segments.single().expression.bestCandidate)
    }
}
