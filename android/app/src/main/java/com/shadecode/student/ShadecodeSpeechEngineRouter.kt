package com.shadecode.student

/**
 * Chooses between local and online recognizers without silently changing privacy
 * or connectivity expectations. A ready local engine wins by default; a remote
 * engine is considered only after explicit online-enhancement permission.
 */
internal interface ShadecodeSpeechEngineReadiness {
    val isReady: Boolean
}

internal enum class ShadecodeSpeechRemoteInput { AUDIO, TRANSCRIPT_ONLY }

internal interface ShadecodeSpeechRemoteDataRequirement {
    val remoteInput: ShadecodeSpeechRemoteInput
}

internal data class ShadecodeSpeechEngineSelection(
    val recognizer: ShadecodeSpeechRecognizer,
    val usesNetwork: Boolean,
)

internal sealed interface ShadecodeSpeechEngineSelectionOutcome {
    data class Selected(val value: ShadecodeSpeechEngineSelection) : ShadecodeSpeechEngineSelectionOutcome
    data class Rejected(val reason: ShadecodeSpeechRecognitionFailure) : ShadecodeSpeechEngineSelectionOutcome
}

internal object ShadecodeSpeechEngineRouter {
    fun select(
        request: ShadecodeSpeechRecognitionRequest,
        engines: List<ShadecodeSpeechRecognizer>,
        networkAvailable: Boolean,
    ): ShadecodeSpeechEngineSelectionOutcome {
        val eligible = engines.filter { engine ->
            ShadecodeSpeechRecognitionPolicy.validate(request.copy(
                requireOffline = false,
                allowOnlineEnhancement = true,
            ), engine.capabilities) == null &&
                (!request.requireWordLevelEvidence || engine.capabilities.supportsWordLevelCodeSwitching)
        }

        val local = eligible.firstOrNull { engine ->
            engine.capabilities.isFullyOffline &&
                ((engine as? ShadecodeSpeechEngineReadiness)?.isReady ?: true)
        }
        if (local != null) {
            return ShadecodeSpeechEngineSelectionOutcome.Selected(
                ShadecodeSpeechEngineSelection(local, usesNetwork = false),
            )
        }

        if (request.requireOffline) {
            return ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.OfflineEngineUnavailable,
            )
        }
        if (!request.allowOnlineEnhancement) {
            return ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.OnlineRecognitionNotPermitted,
            )
        }
        if (!networkAvailable) {
            return ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.NetworkUnavailable,
            )
        }

        val online = eligible.firstOrNull {
            it.capabilities.runtime == ShadecodeSpeechRecognitionRuntime.REMOTE
        } ?: return ShadecodeSpeechEngineSelectionOutcome.Rejected(
            ShadecodeSpeechRecognitionFailure.OfflineEngineUnavailable,
        )

        val remoteInput = (online as? ShadecodeSpeechRemoteDataRequirement)?.remoteInput
            ?: return ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.DataUploadNotPermitted,
            )
        val uploadAllowed = when (remoteInput) {
            ShadecodeSpeechRemoteInput.AUDIO -> request.allowAudioUpload
            ShadecodeSpeechRemoteInput.TRANSCRIPT_ONLY -> request.allowTranscriptUpload
        }
        if (!uploadAllowed) {
            return ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.DataUploadNotPermitted,
            )
        }
        return ShadecodeSpeechEngineSelectionOutcome.Selected(
            ShadecodeSpeechEngineSelection(online, usesNetwork = true),
        )
    }
}
