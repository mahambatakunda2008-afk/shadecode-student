package com.shadecode.student

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Native text-only pronunciation contribution form.
 *
 * Kept behind an explicit disabled-by-default gate until the contribution
 * schema is applied, the Edge Function is deployed, and reviewer identities
 * are provisioned. No recording or child/classroom audio is collected here.
 */
internal object ShadecodeSpeechContributionFeature {
    const val ENABLED = false
}

@Composable
internal fun ShadecodeSpeechPronunciationContributionPanel(
    session: NativeSession,
    api: NativeApi,
    modifier: Modifier = Modifier,
    enabled: Boolean = ShadecodeSpeechContributionFeature.ENABLED,
) {
    if (!enabled) return

    val scope = rememberCoroutineScope()
    var writtenForm by remember { mutableStateOf("") }
    var engineForm by remember { mutableStateOf("") }
    var language by remember { mutableStateOf(ShadecodeSpeechLanguage.SHONA) }
    var languageMenu by remember { mutableStateOf(false) }
    var rightsAttested by remember { mutableStateOf(false) }
    var submitting by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Suggest a single written word and its pronunciation spelling. Do not submit personal information.") }
    var myContributions by remember { mutableStateOf(emptyList<String>()) }

    fun refreshMine() {
        scope.launch {
            status = "Loading your contributions…"
            try {
                val rows = withContext(Dispatchers.IO) { api.loadMySpeechPronunciationContributions(session) }
                myContributions = buildList {
                    for (index in 0 until rows.length()) {
                        val row = rows.optJSONObject(index) ?: continue
                        add("${row.optString("written_form")} · ${row.optString("language")} · ${row.optString("status")} · revision ${row.optInt("revision")}")
                    }
                }
                status = if (myContributions.isEmpty()) "No contributions submitted yet." else "Your contribution list is up to date."
            } catch (error: Exception) {
                status = error.message?.take(160) ?: "Could not load contributions."
            }
        }
    }

    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        shape = MaterialTheme.shapes.large,
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Help improve Shadecode Speech", style = MaterialTheme.typography.titleMedium)
            Text(
                "Contribute text-only pronunciation knowledge. Every entry stays out of the speech engine until independent review and source-rights clearance are complete.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            OutlinedTextField(
                value = writtenForm,
                onValueChange = { writtenForm = it.take(160) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Written word") },
                supportingText = { Text("One word only. Keep the spelling as people actually write it.") },
                singleLine = true,
                enabled = !submitting,
            )
            OutlinedTextField(
                value = engineForm,
                onValueChange = { engineForm = it.take(160) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Pronunciation spelling") },
                supportingText = { Text("A reading hint for the speech engine, not IPA.") },
                singleLine = true,
                enabled = !submitting,
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedButton(onClick = { languageMenu = true }, enabled = !submitting) {
                    Text("Language: ${ShadecodeSpeechVoicePolicy.displayName(language)}")
                }
                DropdownMenu(expanded = languageMenu, onDismissRequest = { languageMenu = false }) {
                    listOf(
                        ShadecodeSpeechLanguage.SHONA,
                        ShadecodeSpeechLanguage.NDEBELE,
                        ShadecodeSpeechLanguage.NDAU,
                        ShadecodeSpeechLanguage.TONGA,
                        ShadecodeSpeechLanguage.KALANGA,
                        ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
                    ).forEach { option ->
                        DropdownMenuItem(
                            text = { Text(ShadecodeSpeechVoicePolicy.displayName(option)) },
                            onClick = { language = option; languageMenu = false },
                        )
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(
                    checked = rightsAttested,
                    onCheckedChange = { rightsAttested = it },
                    enabled = !submitting,
                )
                Text(
                    "I wrote this text or have permission to submit it, and it contains no private or identifying information.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Button(
                onClick = {
                    submitting = true
                    scope.launch {
                        try {
                            val payload = NativeSpeechPronunciationSubmission(
                                writtenForm = writtenForm.trim(),
                                engineForm = engineForm.trim(),
                                language = language,
                                sourceReference = "contributor-authored-text",
                                rightsBasis = ShadecodeSpeechConsentBasis.TEXT_ONLY,
                                rightsAttested = rightsAttested,
                            )
                            val response = withContext(Dispatchers.IO) {
                                api.submitSpeechPronunciation(session, payload)
                            }
                            val contribution = response.optJSONObject("contribution")
                            status = if (contribution != null) {
                                "Submitted for review. It is not active in speech yet."
                            } else {
                                response.optString("error", "The contribution could not be submitted.")
                            }
                            if (contribution != null) {
                                writtenForm = ""
                                engineForm = ""
                                rightsAttested = false
                                refreshMine()
                            }
                        } catch (error: Exception) {
                            status = error.message?.take(160) ?: "Submission failed."
                        } finally {
                            submitting = false
                        }
                    }
                },
                enabled = !submitting && writtenForm.isNotBlank() && engineForm.isNotBlank() && rightsAttested,
                modifier = Modifier.fillMaxWidth(),
            ) { Text(if (submitting) "Submitting…" else "Submit for review") }
            OutlinedButton(onClick = { refreshMine() }, enabled = !submitting) {
                Text("Refresh my contributions")
            }
            Text(status, style = MaterialTheme.typography.bodySmall)
            myContributions.forEach { item ->
                Text(item, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
