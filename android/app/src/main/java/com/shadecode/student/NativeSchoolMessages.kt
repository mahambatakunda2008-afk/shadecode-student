package com.shadecode.student

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
internal fun NativeSchoolMessagesScreen(
    padding: PaddingValues,
    session: NativeSession,
    api: NativeApi,
    initialConversationId: String?,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var conversations by remember(session.userId) { mutableStateOf<List<NativeTeacherConversation>>(emptyList()) }
    var messages by remember { mutableStateOf<List<NativeTeacherMessage>>(emptyList()) }
    var selected by remember { mutableStateOf<NativeTeacherConversation?>(null) }
    var draft by remember { mutableStateOf("") }
    var loading by remember(session.userId) { mutableStateOf(true) }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun loadThread(conversation: NativeTeacherConversation) {
        selected = conversation
        scope.launch {
            try {
                withContext(Dispatchers.IO) {
                    api.markTeacherConversationRead(session, conversation.id)
                    api.loadTeacherLearnerMessages(session, conversation.id)
                }.also { messages = it }
                error = null
            } catch (failure: Exception) {
                error = failure.message ?: "This conversation could not be opened."
            }
        }
    }

    fun refresh() {
        scope.launch {
            loading = true
            try {
                val loaded = withContext(Dispatchers.IO) { api.loadTeacherLearnerConversations(session) }
                conversations = loaded
                val target = initialConversationId?.let { id -> loaded.firstOrNull { it.id == id } }
                if (target != null) loadThread(target)
                error = null
            } catch (failure: Exception) {
                error = failure.message ?: "School messages could not be loaded."
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(session.accessToken, initialConversationId) { refresh() }

    Column(
        Modifier.fillMaxSize().padding(padding).background(ShadeBackground)
            .padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(if (selected == null) "Teacher messages" else selected?.subject?.takeIf { it.isNotBlank() } ?: "Teacher conversation",
                    style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text(if (selected == null) "Private conversations with your teachers" else selected?.topic?.takeIf { it.isNotBlank() } ?: "Private school conversation",
                    color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            }
            TextButton(onClick = { if (selected == null) onBack() else { selected = null; messages = emptyList() } }) {
                Text(if (selected == null) "Close" else "Back")
            }
        }
        if (error != null) {
            Text(error!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }
        when {
            loading && conversations.isEmpty() -> Text("Loading conversations…", color = MaterialTheme.colorScheme.onSurfaceVariant)
            selected == null && conversations.isEmpty() -> Text("No teacher conversations yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            selected == null -> LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(conversations, key = { it.id }) { conversation ->
                    Column(
                        Modifier.fillMaxWidth().background(ShadeSurface, RoundedCornerShape(16.dp))
                            .padding(15.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Text(conversation.subject.ifBlank { "Teacher conversation" }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        if (conversation.topic.isNotBlank()) Text(conversation.topic, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(if (conversation.status == "open") "Open" else conversation.status.replaceFirstChar { it.uppercase() },
                            style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                        TextButton(onClick = { loadThread(conversation) }) { Text("Open conversation") }
                    }
                }
            }
            else -> {
                LazyColumn(
                    Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(messages, key = { it.id }) { message ->
                        val mine = message.senderId == session.userId
                        val senderLabel = when {
                            mine -> "You"
                            message.senderId == null -> when (message.senderRole) {
                                "teacher" -> "Former teacher"
                                "learner" -> "Former learner"
                                else -> "Former participant"
                            }
                            message.senderRole == "teacher" -> "Teacher"
                            message.senderRole == "learner" -> "Learner"
                            else -> "School contact"
                        }
                        Column(
                            Modifier.fillMaxWidth()
                                .background(if (mine) ShadeSurfaceVariant else ShadeSurface, RoundedCornerShape(16.dp))
                                .padding(13.dp),
                            horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Text(if (mine) senderLabel else "$senderLabel · ${message.kind.replace('_',' ').replaceFirstChar { it.uppercase() }}",
                                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
                            message.contextLabel?.let { Text(it, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold) }
                            Text(message.body, style = MaterialTheme.typography.bodyMedium)
                            Text(schoolMessageTime(message.createdAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                if (selected?.status == "open" && selected?.teacherId != null && selected?.learnerId != null) {
                    OutlinedTextField(
                        value = draft, onValueChange = { draft = it.take(8000) },
                        modifier = Modifier.fillMaxWidth(), minLines = 2, maxLines = 4,
                        label = { Text("Reply to your teacher") },
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        Button(
                            onClick = {
                                val message = draft.trim()
                                if (message.isNotEmpty() && !sending) {
                                    sending = true
                                    scope.launch {
                                        try {
                                            withContext(Dispatchers.IO) { api.replyToTeacherConversation(session, selected!!.id, message) }
                                            draft = ""
                                            messages = withContext(Dispatchers.IO) { api.loadTeacherLearnerMessages(session, selected!!.id) }
                                            error = null
                                        } catch (failure: Exception) {
                                            error = failure.message ?: "Your reply could not be sent."
                                        } finally { sending = false }
                                    }
                                }
                            },
                            enabled = draft.isNotBlank() && !sending,
                        ) { Text(if (sending) "Sending…" else "Send reply") }
                    }
                } else {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        if (selected?.teacherId == null || selected?.learnerId == null)
                            "This conversation is archived because a participant has left."
                        else "This conversation is closed.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
    }
}

private fun schoolMessageTime(value: String): String = runCatching {
    DateTimeFormatter.ofPattern("d MMM yyyy · HH:mm")
        .withZone(ZoneId.systemDefault()).format(Instant.parse(value))
}.getOrDefault(value)
