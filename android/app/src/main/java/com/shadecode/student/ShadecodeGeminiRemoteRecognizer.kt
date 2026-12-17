package com.shadecode.student

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Optional online recognition adapter. The server owns provider credentials;
 * the Android client never receives or stores a Gemini API key.
 */
internal class ShadecodeGeminiRemoteRecognizer(
    private val session: NativeSession,
    private val api: NativeApi,
) : ShadecodeSpeechRecognizer, ShadecodeSpeechEngineReadiness, ShadecodeSpeechRemoteDataRequirement {
    override val isReady: Boolean = true
    override val remoteInput = ShadecodeSpeechRemoteInput.AUDIO

    override val capabilities = ShadecodeSpeechRecognitionCapabilities(
        runtime = ShadecodeSpeechRecognitionRuntime.REMOTE,
        supportedLanguages = setOf(
            ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
            ShadecodeSpeechLanguage.SHONA,
        ),
        supportsPartialResults = false,
        supportsWordTimestamps = false,
        supportsWordLanguageHypotheses = false,
    )

    override suspend fun recognize(
        audio: ShadecodeSpeechAudioInput,
        request: ShadecodeSpeechRecognitionRequest,
        partialResults: ShadecodeSpeechPartialResultListener?,
    ): ShadecodeSpeechRecognitionOutcome {
        ShadecodeSpeechRecognitionPolicy.validate(request, capabilities)?.let {
            return ShadecodeSpeechRecognitionOutcome.Failure(it)
        }
        if (!request.allowOnlineEnhancement || !request.allowAudioUpload || request.requireOffline) {
            return ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.DataUploadNotPermitted,
            )
        }
        val response = withContext(Dispatchers.IO) {
            api.transcribeSpeechOnline(
                session = session,
                pcm16Mono = audio.pcm16Mono,
                audioConsent = request.allowAudioUpload,
            )
        }
        val text = response.optString("transcript").trim()
        if (text.isBlank()) {
            return ShadecodeSpeechRecognitionOutcome.Failure(
                ShadecodeSpeechRecognitionFailure.NoSpeechDetected,
            )
        }
        val durationMs = audio.pcm16Mono.size * 1_000L / audio.sampleRateHz / 2L
        val transcript = ShadecodeAudioTranscript(
            spans = listOf(
                ShadecodeAudioSpan(
                    text = text,
                    startMs = 0L,
                    endMs = durationMs,
                    languageTag = null,
                    confidence = null,
                ),
            ),
            mode = ShadecodeTranscriptMode.VERBATIM,
        )
        return ShadecodeSpeechRecognitionOutcome.Success(
            ShadecodeSpeechRecognitionResult(
                transcript = transcript,
                runtime = ShadecodeSpeechRecognitionRuntime.REMOTE,
                engineId = "gemini-audio-transcription",
                wordLevelEvidenceAvailable = false,
            ),
        )
    }
}
