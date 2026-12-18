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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import org.json.JSONArray
import org.json.JSONObject

/**
 * Native moderation queue. Server-side reviewer authorization, revision
 * matching, independence and quotas remain authoritative.
 */
@Composable
internal fun ShadecodeSpeechPronunciationReviewerPanel(
    session: NativeSession,
    api: NativeApi,
    modifier: Modifier = Modifier,
    enabled: Boolean = ShadecodeSpeechContributionFeature.ENABLED,
) {
    if (!enabled) return

    val scope = rememberCoroutineScope()
    var contributions by remember { mutableStateOf(emptyList<JSONObject>()) }
    var reviewerCode by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Reviewer access is checked securely by the service.") }
    var rightsClearedById by remember { mutableStateOf(emptySet<String>()) }

    fun refresh() {
        scope.launch {
            loading = true
            try {
                val response = withContext(Dispatchers.IO) {
                    api.loadSpeechPronunciationReviewerQueue(session)
                }
                reviewerCode = response.optString("reviewerCode")
                val rows = response.optJSONArray("contributions") ?: JSONArray()
                contributions = buildList {
                    for (index in 0 until rows.length()) {
                        rows.optJSONObject(index)?.let(::add)
                    }
                }
                rightsClearedById = emptySet()
                status = if (contributions.isEmpty()) "No pending contributions for this reviewer." else "Loaded ${contributions.size} pending contribution(s)."
            } catch (error: Exception) {
                contributions = emptyList()
                status = error.message?.take(160) ?: "Reviewer queue is unavailable."
            } finally {
                loading = false
            }
        }
    }

    fun decide(item: JSONObject, decision: ShadecodeSpeechReviewDecision, rights: ShadecodeSpeechRightsReview) {
        val id = item.optString("id")
        if (id.isBlank()) return
        scope.launch {
            loading = true
            try {
                withContext(Dispatchers.IO) {
                    api.reviewSpeechPronunciationContribution(
                        session = session,
                        contributionId = id,
                        decision = decision,
                        rightsDecision = rights,
                        noteCode = when (decision) {
                            ShadecodeSpeechReviewDecision.APPROVE -> "native-review-approved"
                            ShadecodeSpeechReviewDecision.REQUEST_CHANGES -> "native-review-needs-changes"
                            ShadecodeSpeechReviewDecision.REJECT -> "native-review-rejected"
                        },
                    )
                }
                contributions = contributions.filterNot { it.optString("id") == id }
                rightsClearedById = rightsClearedById - id
                status = "Decision recorded. Refresh to check the remaining queue."
            } catch (error: Exception) {
                status = error.message?.take(160) ?: "The review could not be recorded."
            } finally {
                loading = false
            }
        }
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text("Pronunciation review", style = MaterialTheme.typography.titleMedium)
                if (reviewerCode.isNotBlank()) {
                    Text("Reviewer ID: $reviewerCode", style = MaterialTheme.typography.labelSmall)
                }
            }
            OutlinedButton(onClick = { refresh() }, enabled = !loading) {
                Text(if (loading) "Loading…" else "Refresh queue")
            }
        }
        Text(
            "Review the spelling and source rights independently. Approval is impossible until rights are explicitly cleared. The server rejects self-review and duplicate decisions.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        contributions.forEach { item ->
            val id = item.optString("id")
            val rightsCleared = id in rightsClearedById
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                shape = MaterialTheme.shapes.large,
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Text(item.optString("written_form"), style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Suggested reading: ${item.optString("engine_form")}",
                        style = MaterialTheme.typography.bodyLarge,
                    )
                    Text(
                        "${item.optString("language")} · ${item.optString("register")} · revision ${item.optInt("revision")}",
                        style = MaterialTheme.typography.labelSmall,
                    )
                    Text(
                        "Source reference: ${item.optString("source_reference")}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(
                            checked = rightsCleared,
                            onCheckedChange = { checked ->
                                rightsClearedById = if (checked) rightsClearedById + id else rightsClearedById - id
                            },
                            enabled = !loading,
                        )
                        Text("I independently verified that the source rights are cleared.")
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                decide(item, ShadecodeSpeechReviewDecision.APPROVE, ShadecodeSpeechRightsReview.CLEARED)
                            },
                            enabled = !loading && rightsCleared,
                        ) { Text("Approve") }
                        OutlinedButton(
                            onClick = {
                                decide(item, ShadecodeSpeechReviewDecision.REQUEST_CHANGES, ShadecodeSpeechRightsReview.PENDING)
                            },
                            enabled = !loading,
                        ) { Text("Request changes") }
                        OutlinedButton(
                            onClick = {
                                decide(item, ShadecodeSpeechReviewDecision.REJECT, ShadecodeSpeechRightsReview.PENDING)
                            },
                            enabled = !loading,
                        ) { Text("Reject entry") }
                    }
                }
            }
        }
        Text(status, style = MaterialTheme.typography.bodySmall)
    }
}
