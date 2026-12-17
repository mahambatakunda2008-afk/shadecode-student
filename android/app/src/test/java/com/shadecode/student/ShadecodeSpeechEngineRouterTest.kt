package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechEngineRouterTest {
    private class FakeRecognizer(
        override val capabilities: ShadecodeSpeechRecognitionCapabilities,
        override val isReady: Boolean = true,
    ) : ShadecodeSpeechRecognizer, ShadecodeSpeechEngineReadiness, ShadecodeSpeechRemoteDataRequirement {
        override val remoteInput = ShadecodeSpeechRemoteInput.AUDIO

        override suspend fun recognize(
            audio: ShadecodeSpeechAudioInput,
            request: ShadecodeSpeechRecognitionRequest,
            partialResults: ShadecodeSpeechPartialResultListener?,
        ): ShadecodeSpeechRecognitionOutcome =
            ShadecodeSpeechRecognitionOutcome.Failure(ShadecodeSpeechRecognitionFailure.NoSpeechDetected)
    }

    private val languages = setOf(ShadecodeSpeechLanguage.SHONA, ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE)

    private fun engine(runtime: ShadecodeSpeechRecognitionRuntime, ready: Boolean = true) = FakeRecognizer(
        ShadecodeSpeechRecognitionCapabilities(
            runtime = runtime,
            supportedLanguages = languages,
            supportsPartialResults = runtime == ShadecodeSpeechRecognitionRuntime.REMOTE,
            supportsWordTimestamps = false,
            supportsWordLanguageHypotheses = false,
        ),
        ready,
    )

    private fun request(
        requireOffline: Boolean = true,
        allowOnline: Boolean = false,
        allowAudioUpload: Boolean = false,
        preferOnline: Boolean = false,
    ) = ShadecodeSpeechRecognitionRequest(
        preferredLanguages = listOf(ShadecodeSpeechLanguage.SHONA),
        requireOffline = requireOffline,
        allowOnlineEnhancement = allowOnline,
        allowAudioUpload = allowAudioUpload,
        preferOnlineEnhancement = preferOnline,
    )

    @Test
    fun readyLocalEngineWinsEvenWhenOnlineEnhancementIsAllowed() {
        val local = engine(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE)
        val online = engine(ShadecodeSpeechRecognitionRuntime.REMOTE)

        val result = ShadecodeSpeechEngineRouter.select(
            request(requireOffline = false, allowOnline = true, allowAudioUpload = true),
            listOf(online, local),
            networkAvailable = true,
        )

        assertTrue(result is ShadecodeSpeechEngineSelectionOutcome.Selected)
        val selected = (result as ShadecodeSpeechEngineSelectionOutcome.Selected).value
        assertFalse(selected.usesNetwork)
        assertEquals(local, selected.recognizer)
    }

    @Test
    fun onlineEngineIsSelectedOnlyWithExplicitPermissionAndNetwork() {
        val local = engine(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE, ready = false)
        val online = engine(ShadecodeSpeechRecognitionRuntime.REMOTE)

        val result = ShadecodeSpeechEngineRouter.select(
            request(requireOffline = false, allowOnline = true, allowAudioUpload = true),
            listOf(local, online),
            networkAvailable = true,
        )

        assertTrue(result is ShadecodeSpeechEngineSelectionOutcome.Selected)
        val selected = (result as ShadecodeSpeechEngineSelectionOutcome.Selected).value
        assertTrue(selected.usesNetwork)
        assertEquals(online, selected.recognizer)
    }

    @Test
    fun noSilentCloudFallbackForOfflineRequest() {
        val local = engine(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE, ready = false)
        val online = engine(ShadecodeSpeechRecognitionRuntime.REMOTE)

        val result = ShadecodeSpeechEngineRouter.select(
            request(requireOffline = true, allowOnline = true),
            listOf(local, online),
            networkAvailable = true,
        )

        assertEquals(
            ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.OfflineEngineUnavailable,
            ),
            result,
        )
    }

    @Test
    fun onlinePermissionAndConnectivityAreBothRequired() {
        val online = engine(ShadecodeSpeechRecognitionRuntime.REMOTE)
        val noPermission = ShadecodeSpeechEngineRouter.select(
            request(requireOffline = false, allowOnline = false, allowAudioUpload = true),
            listOf(online),
            networkAvailable = true,
        )
        val noNetwork = ShadecodeSpeechEngineRouter.select(
            request(requireOffline = false, allowOnline = true, allowAudioUpload = true),
            listOf(online),
            networkAvailable = false,
        )

        assertEquals(
            ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.OnlineRecognitionNotPermitted,
            ),
            noPermission,
        )
        assertEquals(
            ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.NetworkUnavailable,
            ),
            noNetwork,
        )
    }
    @Test
    fun onlineAudioRecognitionRequiresSeparateAudioUploadConsent() {
        val online = engine(ShadecodeSpeechRecognitionRuntime.REMOTE)
        val result = ShadecodeSpeechEngineRouter.select(
            request(requireOffline = false, allowOnline = true, allowAudioUpload = false),
            listOf(online),
            networkAvailable = true,
        )
        assertEquals(
            ShadecodeSpeechEngineSelectionOutcome.Rejected(
                ShadecodeSpeechRecognitionFailure.DataUploadNotPermitted,
            ),
            result,
        )
    }

    @Test
    fun explicitOnlineFirstPreferenceUsesEnhancedEngineWhenConsented() {
        val local = engine(ShadecodeSpeechRecognitionRuntime.BUNDLED_ON_DEVICE)
        val online = engine(ShadecodeSpeechRecognitionRuntime.REMOTE)
        val result = ShadecodeSpeechEngineRouter.select(
            request(
                requireOffline = false,
                allowOnline = true,
                allowAudioUpload = true,
                preferOnline = true,
            ),
            listOf(local, online),
            networkAvailable = true,
        )
        assertTrue(result is ShadecodeSpeechEngineSelectionOutcome.Selected)
        val selected = (result as ShadecodeSpeechEngineSelectionOutcome.Selected).value
        assertTrue(selected.usesNetwork)
        assertEquals(online, selected.recognizer)
    }

}
