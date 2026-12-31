package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal enum class DesktopNarrationCataloguePhase {
    NOT_CONFIGURED,
    LOADING,
    READY,
    ERROR,
}

internal data class DesktopNarrationCatalogueStatus(
    val phase: DesktopNarrationCataloguePhase,
    val message: String,
    val availableCount: Int,
    val blockedCount: Int,
)

internal fun desktopNarrationCatalogueStatus(
    configured: Boolean,
    loading: Boolean,
    catalogue: DesktopNarrationVoicePackCatalogue?,
    error: String?,
): DesktopNarrationCatalogueStatus {
    val available = catalogue?.availableReleases().orEmpty()
    val blocked = catalogue?.blockedReleases().orEmpty()
    return when {
        !configured -> DesktopNarrationCatalogueStatus(
            DesktopNarrationCataloguePhase.NOT_CONFIGURED,
            "The signed voice catalogue is not configured in this build. No network request or voice download is available.",
            0,
            0,
        )
        loading -> DesktopNarrationCatalogueStatus(
            DesktopNarrationCataloguePhase.LOADING,
            "Checking the signed voice catalogue…",
            available.size,
            blocked.size,
        )
        error != null -> DesktopNarrationCatalogueStatus(
            DesktopNarrationCataloguePhase.ERROR,
            error,
            available.size,
            blocked.size,
        )
        catalogue == null -> DesktopNarrationCatalogueStatus(
            DesktopNarrationCataloguePhase.READY,
            "No verified catalogue is cached yet. Refresh when a trusted catalogue endpoint is configured.",
            0,
            0,
        )
        else -> DesktopNarrationCatalogueStatus(
            DesktopNarrationCataloguePhase.READY,
            if (available.isEmpty()) {
                "Catalogue verified. No production-approved voice packs are available."
            } else {
                "Catalogue signature verified. Review the eligible voice-pack metadata below."
            },
            available.size,
            blocked.size,
        )
    }
}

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
internal fun DesktopNarrationSettings(
    engine: DesktopNarrationEngine,
    catalogueSource: VoicePackCatalogueSource? = null,
) {
    val status = desktopNarrationSettingsStatus(engine.capabilities())
    var catalogue by remember(catalogueSource) {
        mutableStateOf<DesktopNarrationVoicePackCatalogue?>(null)
    }
    var loading by remember(catalogueSource) { mutableStateOf(false) }
    var error by remember(catalogueSource) { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val configured = catalogueSource?.isConfigured == true

    LaunchedEffect(catalogueSource) {
        if (configured && catalogueSource != null) {
            loading = true
            try {
                catalogue = withContext(Dispatchers.IO) { catalogueSource.loadCached() }
                error = null
            } catch (_: Exception) {
                catalogue = null
                error = "The cached voice catalogue could not be verified. Refresh it from the trusted source."
            } finally {
                loading = false
            }
        } else {
            catalogue = null
            loading = false
            error = null
        }
    }

    val catalogueStatus = desktopNarrationCatalogueStatus(configured, loading, catalogue, error)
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

        Text("Voice catalogue", style = MaterialTheme.typography.titleMedium)
        Text(catalogueStatus.message, style = MaterialTheme.typography.bodySmall)
        if (catalogueStatus.phase == DesktopNarrationCataloguePhase.LOADING) {
            Text("Loading verified catalogue…", style = MaterialTheme.typography.labelSmall)
        }
        OutlinedButton(
            onClick = {
                val source = catalogueSource ?: return@OutlinedButton
                if (!source.isConfigured || loading) return@OutlinedButton
                loading = true
                error = null
                scope.launch {
                    try {
                        catalogue = withContext(Dispatchers.IO) { source.refresh() }
                    } catch (_: Exception) {
                        error = "Refresh failed. The last verified catalogue, if present, has been kept."
                    } finally {
                        loading = false
                    }
                }
            },
            enabled = configured && !loading,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (loading) "Refreshing catalogue…" else "Refresh voice catalogue")
        }

        catalogue?.availableReleases()?.forEach { release ->
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("${release.id} · ${release.version}", style = MaterialTheme.typography.bodyMedium)
                Text("Language: ${release.languageTag}", style = MaterialTheme.typography.bodySmall)
                Text("Model licence: ${release.licenceName}", style = MaterialTheme.typography.bodySmall)
                Text(release.licenceSummary, style = MaterialTheme.typography.bodySmall)
                Text("Dataset: ${release.datasetName} · ${release.datasetLicenceName}", style = MaterialTheme.typography.bodySmall)
            }
        }
        catalogue?.blockedReleases()?.forEach { (identity, blockers) ->
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Not eligible: $identity", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                blockers.forEach { reason ->
                    Text("• $reason", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.secondary)
                }
            }
        }

        OutlinedButton(
            onClick = { },
            enabled = false,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text("Voice installation unavailable")
        }
        Text(
            "Catalogue entries are metadata only. Installation stays disabled until a production trust key, approved release, asset redistribution review and explicit model-licence consent flow are shipped.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.secondary,
        )
        Text(
            "Nothing is downloaded unless a trusted catalogue refresh is explicitly requested. Narration uses no cloud or operating-system speech fallback.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.secondary,
        )
    }
}
