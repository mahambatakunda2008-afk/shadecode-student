package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechLanguageRouterTest {
    @Test
    fun confidentlyIdentifiesZimbabweanEnglishHypothesis() {
        val result = ShadecodeSpeechLanguageRouter.route(
            listOf(
                ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE, 0.91f),
                ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.12f),
            ),
        )

        assertEquals(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE, result.language)
        assertFalse(result.isUncertain)
    }

    @Test
    fun weakEvidenceRemainsUnknownInsteadOfGuessing() {
        val result = ShadecodeSpeechLanguageRouter.route(
            listOf(ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.58f)),
        )

        assertEquals(ShadecodeSpeechLanguage.UNKNOWN, result.language)
        assertTrue(result.isUncertain)
    }

    @Test
    fun closeCompetingLanguagesRemainUncertain() {
        val result = ShadecodeSpeechLanguageRouter.route(
            listOf(
                ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.82f),
                ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE, 0.77f),
            ),
        )

        assertEquals(ShadecodeSpeechLanguage.UNKNOWN, result.language)
        assertTrue(result.isUncertain)
        assertEquals(2, result.alternatives.size)
    }

    @Test
    fun duplicateHypothesesAreCollapsedByBestConfidence() {
        val result = ShadecodeSpeechLanguageRouter.route(
            listOf(
                ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.74f),
                ShadecodeLanguageHypothesis(ShadecodeSpeechLanguage.SHONA, 0.89f),
            ),
        )

        assertEquals(ShadecodeSpeechLanguage.SHONA, result.language)
        assertEquals(0.89f, result.confidence!!)
    }

    @Test
    fun emptyHypothesesReturnUnknown() {
        val result = ShadecodeSpeechLanguageRouter.route(emptyList())

        assertEquals(ShadecodeSpeechLanguage.UNKNOWN, result.language)
        assertTrue(result.isUncertain)
    }

    @Test
    fun modernRegisterIsRepresentedWithoutChangingLanguageIdentity() {
        val style = ShadecodeSpeechStyle(
            register = ShadecodeSpeechRegister.URBAN,
            regionHint = "Harare",
            notes = "May contain Shona-English code-switching.",
        )

        assertEquals(ShadecodeSpeechRegister.URBAN, style.register)
        assertEquals("Harare", style.regionHint)
    }
}
