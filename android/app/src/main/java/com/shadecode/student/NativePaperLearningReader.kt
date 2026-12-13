package com.shadecode.student

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

@Composable
fun NativePaperLearningReader(
    context: Context,
    session: NativeSession,
    sessionId: String,
    plan: JSONObject,
    api: NativeApi,
    onBack: () -> Unit,
) {
    var activePlan by remember(plan) { mutableStateOf(plan) }
    var completedBlockIds by remember(sessionId) { mutableStateOf(emptySet<String>()) }
    LaunchedEffect(sessionId) {
        try {
            val remote = withContext(Dispatchers.IO) { api.loadPaperSession(session, sessionId) }
            activePlan = remote.optJSONObject("learning_plan") ?: activePlan
            val progress = remote.optJSONObject("progress")
            val completed = progress?.optJSONArray("completedBlockIds")
            if (completed != null) completedBlockIds = buildSet {
                for (index in 0 until completed.length()) completed.optString(index).takeIf { it.isNotBlank() }?.let(::add)
            }
        } catch (_: Exception) {
            // The locally restored plan remains readable; attempts will retry when connected.
        }
    }
    val blocks = remember(activePlan) {
        val array = activePlan.optJSONArray("blocks") ?: JSONArray()
        buildList { for (index in 0 until array.length()) array.optJSONObject(index)?.let(::add) }
    }
    val checkpoints = blocks.count { it.optString("type") == "checkpoint" || it.optString("type") == "mastery" }
    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            TextButton(onClick = onBack) { Text("← Back to Learn") }
            Text(activePlan.optString("title", "Paper learning session"), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(5.dp))
            Text(activePlan.optString("overview"), color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(8.dp))
            Text("${blocks.size} learning blocks · $checkpoints checkpoints", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
        }
        itemsIndexed(blocks) { index, block ->
            NativePaperBlockCard(context, session, sessionId, block, index + 1, api, block.optString("id") in completedBlockIds) { id -> completedBlockIds = completedBlockIds + id }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant), shape = RoundedCornerShape(18.dp)) {
                Column(Modifier.fillMaxWidth().padding(18.dp)) {
                    Text("Session saved", fontWeight = FontWeight.Bold)
                    Text("Your paper and generated learning plan are stored with your account. Checkpoint attempts are recorded by Cortex.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun NativePaperBlockCard(
    context: Context,
    session: NativeSession,
    sessionId: String,
    block: JSONObject,
    number: Int,
    api: NativeApi,
    completed: Boolean,
    onCompleted: (String) -> Unit,
) {
    val blockId = block.optString("id")
    val type = block.optString("type", "concept")
    val interaction = block.optJSONObject("interaction")
    val checkpoint = type == "checkpoint" || type == "mastery"
    val preferences = remember(session.userId, sessionId, blockId) {
        context.getSharedPreferences("native_paper_answers", Context.MODE_PRIVATE)
    }
    var answer by remember(sessionId, blockId) {
        mutableStateOf(preferences.getString("$sessionId:$blockId", "") ?: "")
    }
    var busy by remember(sessionId, blockId) { mutableStateOf(false) }
    var feedback by remember(sessionId, blockId) { mutableStateOf<String?>(null) }
    var verdictState by remember(sessionId, blockId) { mutableStateOf("") }
    var hint by remember(sessionId, blockId) { mutableStateOf<String?>(null) }
    var revealed by remember(sessionId, blockId) { mutableStateOf<String?>(null) }
    var failure by remember(sessionId, blockId) { mutableStateOf<String?>(null) }
    var actionId by remember(sessionId, blockId) { mutableStateOf(UUID.randomUUID().toString()) }
    val scope = rememberCoroutineScope()

    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.fillMaxWidth().padding(17.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (completed) Text("Completed", style = MaterialTheme.typography.labelSmall, color = Color(0xFF34D399))
            Text(type.replace('_', ' ').replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
            Text(block.optString("title").ifBlank { "Learning block $number" }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(block.optString("content"), style = MaterialTheme.typography.bodyLarge)
            val sourcePages = block.optJSONArray("sourcePages")
            val questions = block.optJSONArray("questionNumbers")
            if (sourcePages != null || questions != null) {
                val pages = sourcePages?.let { array -> (0 until array.length()).joinToString(", ") { array.optString(it) } }.orEmpty()
                val refs = questions?.let { array -> (0 until array.length()).joinToString(", ") { "Q" + array.optString(it) } }.orEmpty()
                Text(listOf(pages.takeIf { it.isNotBlank() }?.let { "Pages $it" }, refs.takeIf { it.isNotBlank() }).filterNotNull().joinToString(" · "), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (checkpoint && interaction != null) {
                Text(interaction.optString("prompt"), fontWeight = FontWeight.SemiBold)
                OutlinedTextField(
                    value = answer,
                    onValueChange = {
                        answer = it
                        preferences.edit().putString("$sessionId:$blockId", it).apply()
                        failure = null
                        feedback = null
                        verdictState = ""
                    },
                    label = { Text("Your reasoning / answer") },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 2,
                    enabled = !busy,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            if (answer.isBlank() || busy) return@Button
                            busy = true; failure = null
                            scope.launch {
                                try {
                                    val result = withContext(Dispatchers.IO) {
                                        api.submitPaperAttempt(session, sessionId, blockId, "submit", answer, actionId)
                                    }
                                    val verdict = result.optString("verdict")
                                    feedback = result.optString("feedback").ifBlank { verdict.replace('_', ' ').replaceFirstChar { it.uppercase() } }
                                    verdictState = verdict
                                    if (verdict == "correct") {
                                        onCompleted(blockId)
                                        preferences.edit().remove("$sessionId:$blockId").apply()
                                        answer = ""
                                        actionId = UUID.randomUUID().toString()
                                    }
                                    hint = result.optString("hint").takeIf { it.isNotBlank() }
                                } catch (error: Exception) { failure = error.message ?: "Cortex could not check that attempt." }
                                finally { busy = false }
                            }
                        },
                        enabled = !busy && answer.isNotBlank(),
                    ) { Text(if (busy) "Checking…" else "Check answer") }
                    OutlinedButton(
                        onClick = {
                            if (busy) return@OutlinedButton
                            busy = true; failure = null
                            scope.launch {
                                try {
                                    val result = withContext(Dispatchers.IO) { api.submitPaperAttempt(session, sessionId, blockId, "hint") }
                                    hint = result.optString("hint").takeIf { it.isNotBlank() }
                                } catch (error: Exception) { failure = error.message ?: "Hint unavailable." }
                                finally { busy = false }
                            }
                        },
                        enabled = !busy,
                    ) { Text("Hint") }
                }
                TextButton(
                    onClick = {
                        if (busy) return@TextButton
                        busy = true; failure = null
                        scope.launch {
                            try {
                                val result = withContext(Dispatchers.IO) { api.submitPaperAttempt(session, sessionId, blockId, "reveal") }
                                revealed = result.optString("solution").takeIf { it.isNotBlank() }
                            } catch (error: Exception) { failure = error.message ?: "Worked solution unavailable." }
                            finally { busy = false }
                        }
                    },
                    enabled = !busy,
                ) { Text("Show worked solution") }
                hint?.let { Text("Hint: $it", color = MaterialTheme.colorScheme.primary) }
                feedback?.let { Text(it, color = when (verdictState) { "correct" -> Color(0xFF34D399); "incorrect" -> MaterialTheme.colorScheme.error; else -> MaterialTheme.colorScheme.onSurfaceVariant }, style = MaterialTheme.typography.bodyMedium) }
                revealed?.let {
                    Text("Worked solution", fontWeight = FontWeight.Bold)
                    Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                failure?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            }
        }
    }
}
