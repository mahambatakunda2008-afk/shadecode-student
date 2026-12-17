package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechCodeSwitchTest {
    private fun token(
        text: String,
        start: Long,
        language: ShadecodeSpeechLanguage,
        confidence: Float = 0.94f,
        whitespace: String = " ",
        style: ShadecodeSpeechStyle = ShadecodeSpeechStyle(),
    ) = ShadecodeSpeechTokenEvidence(
        surface = text,
        whitespaceAfter = whitespace,
        startMs = start,
        endMs = start + 180,
        hypotheses = listOf(ShadecodeLanguageHypothesis(language, confidence)),
        style = style,
    )

    @Test
    fun segmentsMixedShonaAndEnglishWithoutRewritingWords() {
        val result = ShadecodeSpeechCodeSwitchDetector.analyze(
            listOf(
                token("Ndiri", 0, ShadecodeSpeechLanguage.SHONA),
                token("busy", 200, ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE),
                token("manje.", 400, ShadecodeSpeechLanguage.SHONA, whitespace = ""),
            ),
        )

        assertEquals("Ndiri busy manje.", result.originalText)
        assertTrue(result.containsCodeSwitching)
        assertEquals(2, result.languageTransitions)
        assertEquals(
            listOf(
                ShadecodeSpeechLanguage.SHONA,
                ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
                ShadecodeSpeechLanguage.SHONA,
            ),
            result.segments.map { it.language },
        )
    }

    @Test
    fun adjacentWordsInSameLanguageAreMerged() {
        val result = ShadecodeSpeechCodeSwitchDetector.analyze(
            listOf(
                token("Ndiri", 0, ShadecodeSpeechLanguage.SHONA),
                token("kumba.", 200, ShadecodeSpeechLanguage.SHONA, whitespace = ""),
            ),
        )

        assertEquals(1, result.segments.size)
        assertEquals("Ndiri kumba.", result.segments.single().text)
        assertFalse(result.containsCodeSwitching)
    }

    @Test
    fun uncertainWordIsPreservedAndDoesNotCreateInventedTransition() {
        val result = ShadecodeSpeechCodeSwitchDetector.analyze(
            listOf(
                token("Ndiri", 0, ShadecodeSpeechLanguage.SHONA),
                ShadecodeSpeechTokenEvidence(
                    surface = "x",
                    startMs = 200,
                    endMs = 300,
                    hypotheses = listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.51f)),
                ),
                token("busy", 400, ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE),
            ),
        )

        assertTrue(result.hasUncertainSpans)
        assertFalse(result.containsCodeSwitching)
        assertEquals("Ndiri x busy", result.originalText)
    }

    @Test
    fun urbanRegisterTravelsWithItsLanguageSegment() {
        val result = ShadecodeSpeechCodeSwitchDetector.analyze(
            listOf(
                token(
                    "manje",
                    0,
                    ShadecodeSpeechLanguage.SHONA,
                    whitespace = "",
                    style = ShadecodeSpeechStyle(register = ShadecodeSpeechRegister.URBAN),
                ),
            ),
        )

        assertEquals(ShadecodeSpeechRegister.URBAN, result.segments.single().style.register)
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsOutOfOrderSpeechTokens() {
        ShadecodeSpeechCodeSwitchDetector.analyze(
            listOf(
                token("later", 300, ShadecodeSpeechLanguage.SHONA),
                token("earlier", 100, ShadecodeSpeechLanguage.SHONA),
            ),
        )
    }
}
