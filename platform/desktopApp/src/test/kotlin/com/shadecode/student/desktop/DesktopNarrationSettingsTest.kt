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
