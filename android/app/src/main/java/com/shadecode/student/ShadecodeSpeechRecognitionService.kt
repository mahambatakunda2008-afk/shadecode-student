package com.shadecode.student

import kotlinx.coroutines.CancellationException

/**
 * Executes the selected recognizer and validates its output at the boundary.
 * A local failure may use remote fallback only when this request explicitly
 * consented to raw audio upload. Silence and unsupported-language results do
 * not trigger a cloud retry.
 */
internal class ShadecodeSpeechRecognitionService(
    private val recognizers: List<ShadecodeSpeechRecognizer>,
    private val isNetworkAvailable: () -> Boolean,
) {
    suspend fun recognize(
        audio: ShadecodeSpeechAudioInput,
        request: ShadecodeSpeechRecognitionRequest,
        partialResults: ShadecodeSpeechPartialResultListener? = null,
    ): ShadecodeSpeechRecognitionOutcome {
        val selection = when (
            val outcome = ShadecodeSpeechEngineRouter.select(
                request = request,
                engines = recognizers,
                networkAvailable = isNetworkAvailable(),
            )
        ) {
            is ShadecodeSpeechEngineSelectionOutcome.Selected -> outcome.value
            is ShadecodeSpeechEngineSelectionOutcome.Rejected ->
                return ShadecodeSpeechRecognitionOutcome.Failure(outcome.reason)
        }

        val primary = execute(selection.recognizer, audio, request, partialResults)
        if (primary !is ShadecodeSpeechRecognitionOutcome.Failure ||
            selection.usesNetwork ||
            request.requireOffline ||
            !request.allowOnlineEnhancement ||
            !request.allowAudioUpload ||
            !isNetworkAvailable()
        ) {
            return primary
        }

        val retryable = primary.reason is ShadecodeSpeechRecognitionFailure.EngineFailure ||
            primary.reason == ShadecodeSpeechRecognitionFailure.OfflineEngineUnavailable
        if (!retryable) return primary

        val remote = recognizers.firstOrNull { recognizer ->
            recognizer.capabilities.runtime == ShadecodeSpeechRecognitionRuntime.REMOTE &&
                (recognizer as? ShadecodeSpeechEngineReadiness)?.isReady != false &&
                (recognizer as? ShadecodeSpeechRemoteDataRequirement)?.remoteInput ==
                    ShadecodeSpeechRemoteInput.AUDIO
        } ?: return primary

        return execute(remote, audio, request, partialResults)
    }

    private suspend fun execute(
        recognizer: ShadecodeSpeechRecognizer,
        audio: ShadecodeSpeechAudioInput,
        request: ShadecodeSpeechRecognitionRequest,
        partialResults: ShadecodeSpeechPartialResultListener?,
    ): ShadecodeSpeechRecognitionOutcome = try {
        when (
            val outcome = recognizer.recognize(
                audio = audio,
                request = request,
                partialResults = partialResults,
            )
        ) {
            is ShadecodeSpeechRecognitionOutcome.Failure -> outcome
            is ShadecodeSpeechRecognitionOutcome.Success -> {
                val invalid = ShadecodeSpeechRecognitionPolicy.validateResult(
                    request = request,
                    capabilities = recognizer.capabilities,
                    result = outcome.result,
                )
                if (invalid == null) outcome else ShadecodeSpeechRecognitionOutcome.Failure(invalid)
            }
        }
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        ShadecodeSpeechRecognitionOutcome.Failure(
            ShadecodeSpeechRecognitionFailure.EngineFailure(
                "Speech recognition could not be completed.",
            ),
        )
    }
}
