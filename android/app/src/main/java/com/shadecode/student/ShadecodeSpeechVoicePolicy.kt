package com.shadecode.student

/** Explicit synthesis capability policy. Unknown or unsupported languages never fall through to English. */
internal enum class ShadecodeSpeechVoiceRoute {
    OFFLINE_ENGLISH,
    ONLINE_NEURAL_ENGLISH,
    UNSUPPORTED_LANGUAGE,
}

internal object ShadecodeSpeechVoicePolicy {
    fun route(language: ShadecodeSpeechLanguage, preferOnline: Boolean): ShadecodeSpeechVoiceRoute =
        when (language) {
            ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE ->
                if (preferOnline) ShadecodeSpeechVoiceRoute.ONLINE_NEURAL_ENGLISH
                else ShadecodeSpeechVoiceRoute.OFFLINE_ENGLISH
            ShadecodeSpeechLanguage.SHONA,
            ShadecodeSpeechLanguage.NDEBELE,
            ShadecodeSpeechLanguage.NDAU,
            ShadecodeSpeechLanguage.TONGA,
            ShadecodeSpeechLanguage.KALANGA,
            ShadecodeSpeechLanguage.UNKNOWN -> ShadecodeSpeechVoiceRoute.UNSUPPORTED_LANGUAGE
        }

    fun displayName(language: ShadecodeSpeechLanguage): String = when (language) {
        ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE -> "English"
        ShadecodeSpeechLanguage.SHONA -> "Shona"
        ShadecodeSpeechLanguage.NDEBELE -> "isiNdebele"
        ShadecodeSpeechLanguage.NDAU -> "Ndau"
        ShadecodeSpeechLanguage.TONGA -> "Tonga"
        ShadecodeSpeechLanguage.KALANGA -> "Kalanga"
        ShadecodeSpeechLanguage.UNKNOWN -> "Not sure"
    }
}
