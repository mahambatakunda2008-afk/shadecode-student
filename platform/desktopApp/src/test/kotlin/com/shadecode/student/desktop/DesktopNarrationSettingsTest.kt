package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

internal class DesktopNarrationSettingsTest {
    @Test
    fun reportsMissingRuntimeWithoutClaimingVoiceAvailability() {
        val status = desktopNarrationSettingsStatus(
            DesktopNarrationCapabilities(
                runtimeId = "sherpa-onnx-cli-windows-x64",
                offline = false,
                supportedLanguageTags = emptySet(),
                installedVoicePackIds = emptySet(),
            ),
        )

        assertFalse(status.runtimeAvailable)
        assertEquals(0, status.installedVoiceCount)
        assertTrue(status.message.contains("not installed"))
    }

    @Test
    fun reportsRuntimeWithoutApprovedVoicePacksHonestly() {
        val status = desktopNarrationSettingsStatus(
            DesktopNarrationCapabilities(
                runtimeId = "sherpa-onnx-cli-windows-x64",
                offline = true,
                supportedLanguageTags = emptySet(),
                installedVoicePackIds = emptySet(),
            ),
        )

        assertTrue(status.runtimeAvailable)
        assertEquals(0, status.installedVoiceCount)
        assertTrue(status.message.contains("no approved voice packs"))
    }

    @Test
    fun listsOnlyLanguagesExposedByInstalledEngineCapabilities() {
        val status = desktopNarrationSettingsStatus(
            DesktopNarrationCapabilities(
                runtimeId = "sherpa-onnx-cli-windows-x64",
                offline = true,
                supportedLanguageTags = setOf("en-ZW", "en-US"),
                installedVoicePackIds = setOf("english-a", "english-b"),
                defaultVoicePackIdsByLanguage = mapOf("en-ZW" to "english-a"),
            ),
        )

        assertEquals(2, status.installedVoiceCount)
        assertEquals(listOf("en-US", "en-ZW"), status.supportedLanguages)
        assertTrue(status.message.contains("ready"))
    }
}


internal class DesktopNarrationCatalogueSettingsTest {
    @Test
    fun reportsUnconfiguredCatalogueWithoutSuggestingNetworkOrDownloads() {
        val status = desktopNarrationCatalogueStatus(
            configured = false,
            loading = false,
            catalogue = null,
            error = null,
        )

        assertEquals(DesktopNarrationCataloguePhase.NOT_CONFIGURED, status.phase)
        assertEquals(0, status.availableCount)
        assertEquals(0, status.blockedCount)
        assertTrue(status.message.contains("not configured"))
        assertTrue(status.message.contains("No network request"))
    }

    @Test
    fun reportsLoadingStateWithoutDiscardingVerifiedCachedCounts() {
        val status = desktopNarrationCatalogueStatus(
            configured = true,
            loading = true,
            catalogue = null,
            error = null,
        )

        assertEquals(DesktopNarrationCataloguePhase.LOADING, status.phase)
        assertTrue(status.message.contains("Checking"))
    }

    @Test
    fun reportsRefreshFailureWithoutClaimingCatalogueWasUpdated() {
        val status = desktopNarrationCatalogueStatus(
            configured = true,
            loading = false,
            catalogue = null,
            error = "Refresh failed. The last verified catalogue, if present, has been kept.",
        )

        assertEquals(DesktopNarrationCataloguePhase.ERROR, status.phase)
        assertEquals(0, status.availableCount)
        assertTrue(status.message.contains("Refresh failed"))
    }
}


internal class DesktopNarrationLicenceReviewTest {
    @Test
    fun requiresSeparateModelAndDatasetAcknowledgements() {
        assertFalse(voicePackLicenceReviewCanBeAcknowledged(false, false))
        assertFalse(voicePackLicenceReviewCanBeAcknowledged(true, false))
        assertFalse(voicePackLicenceReviewCanBeAcknowledged(false, true))
        assertTrue(voicePackLicenceReviewCanBeAcknowledged(true, true))
    }
}


internal class DesktopNarrationInstallAvailabilityTest {
    @kotlin.test.Test
    fun requiresCatalogueConfigurationReleaseSwitchAndGate() {
        kotlin.test.assertFalse(desktopNarrationInstallActionEnabled(false, false, true))
        kotlin.test.assertFalse(desktopNarrationInstallActionEnabled(true, false, true))
        kotlin.test.assertFalse(desktopNarrationInstallActionEnabled(true, true, false))
        kotlin.test.assertTrue(desktopNarrationInstallActionEnabled(true, true, true))
    }
}
