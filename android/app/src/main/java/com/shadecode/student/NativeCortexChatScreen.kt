package com.shadecode.student

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private data class CortexChatLine(val role: String, val content: String)

/**
 * Native, local-first Cortex companion chat. Conversation turns are held in
 * Compose memory only: leaving this destination clears them; nothing is saved.
 * Cloud inference is available only through an explicit per-turn opt-in.
 */
@Composable
internal fun NativeCortexChatScreen(
    padding: androidx.compose.foundation.layout.PaddingValues,
    session: NativeSession,
    api: NativeApi,
    onBack: () -> Unit,
) {
    val engine = remember { runCatching { NativeCortexChatOrchestrator() }.getOrNull() }
    val scope = rememberCoroutineScope()
    val transcript = remember { mutableStateListOf<CortexChatLine>() }
    var draft by remember { mutableStateOf("") }
    var style by remember { mutableStateOf(NativeCortexTeachingStyle.GUIDED) }
    var sending by remember { mutableStateOf(false) }
    var cloudFallbackAllowed by remember { mutableStateOf(false) }
    var status by remember {
        mutableStateOf(
            if (engine == null) "The on-device runtime could not initialise on this device."
            else "On-device mode. No message is sent to a server."
        )
    }

    DisposableEffect(engine) {
        onDispose { engine?.close() }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(padding).padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Cortex", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text("Your local learning companion", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            TextButton(onClick = onBack) { Text("Close") }
        }
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
            Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    if (cloudFallbackAllowed) "ON-DEVICE FIRST · CLOUD FALLBACK ENABLED" else "ON-DEVICE FIRST · CLOUD OFF",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                )
                Text(status, style = MaterialTheme.typography.bodySmall)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(
                        checked = cloudFallbackAllowed,
                        onCheckedChange = { cloudFallbackAllowed = it },
                        enabled = !sending,
                    )
                    Column {
                        Text("Allow cloud fallback", style = MaterialTheme.typography.labelLarge)
                        Text(
                            "If local AI cannot answer, recent chat context is sent through ShadeCode servers to a configured AI provider.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        }
        Text("Teaching style", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf(
                NativeCortexTeachingStyle.GUIDED,
                NativeCortexTeachingStyle.CASUAL,
                NativeCortexTeachingStyle.DEEP_LEARNING,
                NativeCortexTeachingStyle.SOCRATIC,
            ).forEach { option ->
                TextButton(onClick = { style = option }) {
                    Text(if (style == option) "• ${option.wireValue}" else option.wireValue, style = MaterialTheme.typography.labelSmall)
                }
            }
        }
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (transcript.isEmpty()) {
                item {
                    Surface(color = MaterialTheme.colorScheme.surfaceVariant, shape = RoundedCornerShape(16.dp)) {
                        Text(
                            "Ask about a topic, paste a difficult question, or ask Cortex to guide you through a problem. Your conversation is temporary and is not saved.",
                            Modifier.fillMaxWidth().padding(16.dp),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
            items(transcript) { line ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(
                        containerColor = if (line.role == "user") MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                    ),
                ) {
                    Column(Modifier.padding(12.dp)) {
                        Text(if (line.role == "user") "YOU" else "CORTEX", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(4.dp))
                        Text(line.content, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            if (sending) item {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    CircularProgressIndicator()
                    Text("Thinking on this device…", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        OutlinedTextField(
            value = draft,
            onValueChange = { draft = it.take(8_000) },
            modifier = Modifier.fillMaxWidth(),
            enabled = !sending,
            label = { Text("Ask Cortex") },
            placeholder = { Text("What would you like to understand?") },
            minLines = 2,
            maxLines = 4,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton(
                onClick = { transcript.clear(); status = "Conversation cleared. Nothing was saved." },
                enabled = transcript.isNotEmpty() && !sending,
            ) { Text("Clear") }
            Spacer(Modifier.weight(1f))
            Button(
                onClick = {
                    val question = draft.trim()
                    if (question.isNotEmpty() && !sending) {
                        if (engine == null && !cloudFallbackAllowed) {
                            status = "Local AI is unavailable. Enable cloud fallback explicitly if you want to send this conversation to ShadeCode cloud AI."
                        } else {
                            // Freeze the learner's consent choice for this turn; it cannot change mid-request.
                            val allowCloudForThisTurn = cloudFallbackAllowed
                            val history = (transcript.map { NativeCortexChatMessage(it.role, it.content) } +
                                NativeCortexChatMessage("user", question)).takeLast(24)
                            transcript.add(CortexChatLine("user", question))
                            draft = ""
                            sending = true
                            status = "Trying on-device AI first. Cloud fallback is ${if (allowCloudForThisTurn) "enabled for this turn" else "off for this turn"}."
                            scope.launch {
                                try {
                                    val request = NativeCortexChatRequest(style = style, messages = history)
                                    // A local model error is treated like an unavailable local model.
                                    // Cloud is still attempted only when the learner explicitly opted in.
                                    val localResponse = runCatching { engine?.reply(request) }.getOrNull()
                                    val response = if (localResponse != null) {
                                        localResponse
                                    } else if (allowCloudForThisTurn) {
                                        status = "Local AI could not answer. Sending this turn to cloud AI as you allowed…"
                                        withContext(Dispatchers.IO) {
                                            val json = api.generateCortexChat(session, request)
                                            NativeCortexChatResponse.parse(json, request.requestId)
                                        }
                                    } else {
                                        null
                                    }
                                    if (response == null) {
                                        status = "No compatible on-device model is ready. Cloud fallback is off, so nothing was sent to a server."
                                    } else {
                                        response.validate(request.requestId)
                                        transcript.add(CortexChatLine("assistant", response.reply))
                                        status = if (response.mode == NativeCortexExecutionMode.CLOUD) {
                                            "Answered by cloud AI · ${response.provider ?: "provider"} · sent only because you enabled cloud fallback."
                                        } else {
                                            "Answered locally by ${response.provider ?: "on-device model"} · not sent to a server."
                                        }
                                    }
                                } catch (error: Exception) {
                                    status = error.message?.take(240) ?: "Cortex could not complete this response."
                                } finally {
                                    sending = false
                                }
                            }
                        }
                    }
                },
                enabled = draft.isNotBlank() && !sending,
            ) { Text("Send") }
        }
    }
}
