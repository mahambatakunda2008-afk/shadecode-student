package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal fun desktopNarrationInstallActionEnabled(
    catalogueConfigured: Boolean,
    releaseSwitchEnabled: Boolean,
    gateAvailable: Boolean,
): Boolean = catalogueConfigured && releaseSwitchEnabled && gateAvailable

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
            "No verified catalogue is cached yet. Use Refresh to retrieve the signed catalogue.",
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

internal fun voicePackLicenceReviewCanBeAcknowledged(
    modelLicenceAccepted: Boolean,
    datasetLicenceAccepted: Boolean,
): Boolean = modelLicenceAccepted && datasetLicenceAccepted

@Composable
private fun VoicePackLicenceReview(
    release: DesktopNarrationVoicePackRelease,
    reviewStore: VoicePackLicenceReviewStore,
) {
    val uriHandler = LocalUriHandler.current
    var modelAccepted by remember(release.id, release.version) { mutableStateOf(false) }
    var datasetAccepted by remember(release.id, release.version) { mutableStateOf(false) }
    var record by remember(release.id, release.version) { mutableStateOf(runCatching { reviewStore.read(release) }.getOrNull()) }
    var storageError by remember(release.id, release.version) { mutableStateOf<String?>(null) }
    val acknowledged = record?.status == VoicePackLicenceReviewRecord.Status.ACKNOWLEDGED
    Column(modifier = Modifier.fillMaxWidth().padding(start = 8.dp, top = 4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("Licence and provenance review", style = MaterialTheme.typography.titleSmall)
        Text("Model licence: ${release.licenceName}", style = MaterialTheme.typography.bodySmall)
        Text(release.licenceSummary, style = MaterialTheme.typography.bodySmall)
        TextButton(onClick = { runCatching { uriHandler.openUri(release.licenceUrl) } }) { Text("Open model licence") }
        Text("Training dataset: ${release.datasetName}", style = MaterialTheme.typography.bodySmall)
        Text("Dataset licence: ${release.datasetLicenceName}", style = MaterialTheme.typography.bodySmall)
        TextButton(onClick = { runCatching { uriHandler.openUri(release.datasetLicenceUrl) } }) { Text("Open dataset licence") }
        TextButton(onClick = { runCatching { uriHandler.openUri(release.datasetProvenanceUrl) } }) { Text("Open dataset provenance") }
        Text("Redistribution: ${if (release.redistributionAllowed) "permitted in catalogue metadata" else "not permitted"}. Commercial use: ${if (release.commercialUseAllowed) "permitted in catalogue metadata" else "not permitted"}.", style = MaterialTheme.typography.bodySmall)
        Text("Required attribution: ${release.attributionText.orEmpty()}", style = MaterialTheme.typography.bodySmall)
        Row {
            Checkbox(checked = modelAccepted, onCheckedChange = { modelAccepted = it }, enabled = !acknowledged)
            Text("I have read the model licence and understand its stated terms.", modifier = Modifier.padding(top = 12.dp), style = MaterialTheme.typography.bodySmall)
        }
        Row {
            Checkbox(checked = datasetAccepted, onCheckedChange = { datasetAccepted = it }, enabled = !acknowledged)
            Text("I have read the dataset licence and provenance information.", modifier = Modifier.padding(top = 12.dp), style = MaterialTheme.typography.bodySmall)
        }
        OutlinedButton(
            onClick = {
                runCatching { reviewStore.acknowledge(release, modelAccepted, datasetAccepted) }
                    .onSuccess { record = it; storageError = null }
                    .onFailure { storageError = "Could not save this review on this device." }
            },
            enabled = modelAccepted && datasetAccepted && !acknowledged,
        ) { Text(if (acknowledged) "Review acknowledgement saved" else "Save licence review acknowledgement") }
        if (acknowledged) {
            Text("Saved locally for this release on ${java.time.Instant.ofEpochMilli(record!!.acknowledgedAtEpochMillis)}.", style = MaterialTheme.typography.bodySmall)
            TextButton(onClick = {
                runCatching { reviewStore.withdraw(release) }
                    .onSuccess { record = it; modelAccepted = false; datasetAccepted = false; storageError = null }
                    .onFailure { storageError = "Could not withdraw the saved review record." }
            }) { Text("Withdraw saved acknowledgement") }
        }
        storageError?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelSmall) }
        Text(
            if (acknowledged) "This local record documents review only. It is not legal consent, proof of rights or permission to download/install. You can withdraw it here."
            else "Both separate acknowledgements are required. Saving records review only, not legal consent or installation permission.",
            style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.secondary)
    }
}

@Composable
private fun VoicePackInstallAction(
    release: DesktopNarrationVoicePackRelease,
    gate: VoicePackInstallationGate?,
    catalogueSource: VoicePackCatalogueSource?,
    installed: Boolean,
    enabled: Boolean,
    onCatalogueChanged: suspend (DesktopNarrationVoicePackCatalogue) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var busy by remember(release.id, release.version) { mutableStateOf(false) }
    var result by remember(release.id, release.version) { mutableStateOf<String?>(null) }
    OutlinedButton(
        onClick = {
            val installer = gate ?: return@OutlinedButton
            if (busy || !enabled) return@OutlinedButton
            busy = true
            result = null
            scope.launch {
                try {
                    if (installed) {
                        val removed = withContext(Dispatchers.IO) {
                            installer.remove(release.id, release.version)
                        }
                        require(removed) { "The selected installed version was not found." }
                        result = "Voice-pack version removed."
                    } else {
                        val installedPath = withContext(Dispatchers.IO) {
                            installer.install(release.id, release.version)
                        }
                        result = "Verified voice-pack files installed at $installedPath."
                    }
                    val source = catalogueSource ?: error("Catalogue source is unavailable.")
                    val refreshed = withContext(Dispatchers.IO) { source.refresh() }
                    onCatalogueChanged(refreshed)
                } catch (failure: Exception) {
                    result = "Installation blocked: ${failure.message ?: "eligibility or asset verification failed"}"
                } finally {
                    busy = false
                }
            }
        },
        enabled = enabled && gate != null && !busy,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(when {
            busy -> if (installed) "Removing voice…" else "Verifying and installing…"
            installed -> "Remove installed voice"
            else -> "Install this voice"
        })
    }
    Text(
        result ?: when {
            !enabled -> "Installation unavailable in this build: production signing trust and runtime activation have not been released."
            gate == null -> "Installation gate is not connected."
            else -> "Installation re-checks the signed catalogue and local licence review immediately before downloading."
        },
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.secondary,
    )
}

@Composable
internal fun DesktopNarrationSettings(
    engine: DesktopNarrationEngine,
    catalogueSource: VoicePackCatalogueSource? = null,
    licenceReviewStore: VoicePackLicenceReviewStore = remember { VoicePackLicenceReviewStore() },
    installationGate: VoicePackInstallationGate? = null,
    installationEnabled: Boolean = false,
    onCatalogueChanged: suspend (DesktopNarrationVoicePackCatalogue) -> Unit = {},
) {
    var inventoryRevision by remember(engine) { mutableStateOf(0) }
    val status = remember(engine, inventoryRevision) {
        desktopNarrationSettingsStatus(engine.capabilities())
    }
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
                catalogue?.let { onCatalogueChanged(it) }
                inventoryRevision++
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
                        catalogue?.let { onCatalogueChanged(it) }
                        inventoryRevision++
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
                Text("Format: ${release.modelFormat}", style = MaterialTheme.typography.bodySmall)
                VoicePackLicenceReview(release, licenceReviewStore)
                VoicePackInstallAction(
                    release = release,
                    gate = installationGate,
                    catalogueSource = catalogueSource,
                    installed = release.id in engine.capabilities().installedVoicePackIds,
                    onCatalogueChanged = { updated ->
                        onCatalogueChanged(updated)
                        inventoryRevision++
                    },
                    enabled = desktopNarrationInstallActionEnabled(
                        catalogueConfigured = configured,
                        releaseSwitchEnabled = installationEnabled,
                        gateAvailable = installationGate != null,
                    ),
                )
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
            "Licence review is informational only. Installation stays disabled until production trust, legal approval, approved voice assets and a separately reviewed consent-and-installation flow are shipped.",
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
