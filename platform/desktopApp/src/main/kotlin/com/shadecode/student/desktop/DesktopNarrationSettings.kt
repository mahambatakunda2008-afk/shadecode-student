package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

internal data class DesktopNarrationSettingsStatus(
    val runtimeAvailable: Boolean,
    val installedVoiceCount: Int,
    val supportedLanguages: List<String>,
    val message: String,
)

internal fun desktopNarrationSettingsStatus(
    capabilities: DesktopNarrationCapabilities,
): DesktopNarrationSettingsStatus {
    val installedCount = capabilities.installedVoicePackIds.size
    val languages = capabilities.supportedLanguageTags.sorted()
    val message = when {
        installedCount > 0 -> "Offline narration is ready. Audio is generated on this device."
        !capabilities.offline -> "The local narration runtime is not installed. No cloud or operating-system speech fallback is used."
        else -> "The runtime is present, but no approved voice packs are installed. Voice downloads remain unavailable until a signed catalogue and licensed releases are configured."
    }
    return DesktopNarrationSettingsStatus(
        runtimeAvailable = capabilities.offline,
        installedVoiceCount = installedCount,
        supportedLanguages = languages,
        message = message,
    )
}

@Composable
internal fun DesktopNarrationSettings(engine: DesktopNarrationEngine) {
    val status = desktopNarrationSettingsStatus(engine.capabilities())
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text("Offline narration", style = MaterialTheme.typography.titleLarge)
        Text(status.message, style = MaterialTheme.typography.bodyMedium)
        Text(
            "Installed voices: ${status.installedVoiceCount}",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.secondary,
        )
        if (status.supportedLanguages.isNotEmpty()) {
            Text(
                "Languages: ${status.supportedLanguages.joinToString()}",
                style = MaterialTheme.typography.bodySmall,
            )
        }
        OutlinedButton(
            onClick = { },
            enabled = false,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Voice library unavailable")
        }
        Text(
            "Voice selection and playback will appear when an approved voice pack is available. Nothing is downloaded or sent to a speech provider here.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.secondary,
        )
    }
}
