package com.shadecode.student

import kotlinx.coroutines.CancellationException

/**
 * Executes the selected recognizer and validates its output at the boundary.
 * Selection policy alone is not enough: every provider result is checked
 * against the exact capabilities and privacy mode used for this request.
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

        return try {
            when (
                val outcome = selection.recognizer.recognize(
                    audio = audio,
                    request = request,
                    partialResults = partialResults,
                )
            ) {
                is ShadecodeSpeechRecognitionOutcome.Failure -> outcome
                is ShadecodeSpeechRecognitionOutcome.Success -> {
                    val invalid = ShadecodeSpeechRecognitionPolicy.validateResult(
                        request = request,
                        capabilities = selection.recognizer.capabilities,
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
}
