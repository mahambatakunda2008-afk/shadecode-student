package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Test

class ShadecodeSpeechVoicePolicyTest {
    @Test
    fun englishHasExplicitOfflineAndOnlineRoutes() {
        assertEquals(
            ShadecodeSpeechVoiceRoute.OFFLINE_ENGLISH,
            ShadecodeSpeechVoicePolicy.route(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE, preferOnline = false),
        )
        assertEquals(
            ShadecodeSpeechVoiceRoute.ONLINE_NEURAL_ENGLISH,
            ShadecodeSpeechVoicePolicy.route(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE, preferOnline = true),
        )
    }

    @Test
    fun unsupportedLocalLanguagesNeverFallBackToEnglish() {
        listOf(
            ShadecodeSpeechLanguage.SHONA,
            ShadecodeSpeechLanguage.NDEBELE,
            ShadecodeSpeechLanguage.NDAU,
            ShadecodeSpeechLanguage.TONGA,
            ShadecodeSpeechLanguage.KALANGA,
            ShadecodeSpeechLanguage.UNKNOWN,
        ).forEach { language ->
            assertEquals(
                "$language must not be voiced by an English fallback",
                ShadecodeSpeechVoiceRoute.UNSUPPORTED_LANGUAGE,
                ShadecodeSpeechVoicePolicy.route(language, preferOnline = false),
            )
            assertEquals(
                "$language must not be sent to an unsupported neural voice",
                ShadecodeSpeechVoiceRoute.UNSUPPORTED_LANGUAGE,
                ShadecodeSpeechVoicePolicy.route(language, preferOnline = true),
            )
        }
    }

    @Test
    fun localLanguageUsesNeuralOfflineRouteOnlyWhenApprovedPackExists() {
        assertEquals(
            ShadecodeSpeechVoiceRoute.UNSUPPORTED_LANGUAGE,
            ShadecodeSpeechVoicePolicy.route(
                ShadecodeSpeechLanguage.SHONA,
                preferOnline = false,
                hasApprovedOfflineVoice = false,
            ),
        )
        assertEquals(
            ShadecodeSpeechVoiceRoute.OFFLINE_NEURAL,
            ShadecodeSpeechVoicePolicy.route(
                ShadecodeSpeechLanguage.SHONA,
                preferOnline = false,
                hasApprovedOfflineVoice = true,
            ),
        )
        assertEquals(
            ShadecodeSpeechVoiceRoute.UNSUPPORTED_LANGUAGE,
            ShadecodeSpeechVoicePolicy.route(
                ShadecodeSpeechLanguage.SHONA,
                preferOnline = true,
                hasApprovedOfflineVoice = true,
            ),
        )
    }

    @Test
    fun languageNamesAreClearForLearners() {
        assertEquals("Shona", ShadecodeSpeechVoicePolicy.displayName(ShadecodeSpeechLanguage.SHONA))
        assertEquals("isiNdebele", ShadecodeSpeechVoicePolicy.displayName(ShadecodeSpeechLanguage.NDEBELE))
    }
}
