package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.awt.Desktop
import java.net.URI
import com.shadecode.student.core.LearningProgress
import com.shadecode.student.core.LocalLearningStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

internal data class DesktopLessonBlock(
    val type: String,
    val title: String,
    val content: String,
    val formula: String?,
    val exampleQuestion: String?,
    val exampleAnswer: String?,
    val steps: List<String>,
    val options: List<String>,
    val answer: String?,
    val explanation: String?,
)


internal data class DesktopLessonLink(
    val label: String,
    val uri: URI,
    val kind: String,
)

internal fun desktopLessonLinks(content: String): List<DesktopLessonLink> {
    val pattern = Regex("!?\\[([^]]*)]\\((https?://[^\\s)]+)(?:\\s+[^)]*)?\\)")
    return pattern.findAll(content).mapNotNull { match ->
        val uri = runCatching { URI(match.groupValues[2]) }.getOrNull() ?: return@mapNotNull null
        if (
            uri.scheme != "https" || uri.host.isNullOrBlank() ||
            uri.rawUserInfo != null || uri.rawFragment != null
        ) return@mapNotNull null
        val path = uri.path.orEmpty().lowercase()
        val kind = when {
            path.endsWith(".png") || path.endsWith(".jpg") || path.endsWith(".jpeg") ||
                path.endsWith(".webp") || path.endsWith(".gif") || path.endsWith(".svg") -> "Image"
            path.endsWith(".mp4") || path.endsWith(".webm") || path.endsWith(".mov") -> "Video"
            path.endsWith(".mp3") || path.endsWith(".m4a") || path.endsWith(".ogg") ||
                path.endsWith(".wav") || path.endsWith(".flac") -> "Audio"
            path.endsWith(".pdf") -> "PDF"
            else -> "Resource"
        }
        DesktopLessonLink(match.groupValues[1].ifBlank { kind }, uri, kind)
    }.distinctBy { it.uri.toASCIIString() }.toList()
}

internal fun parseDesktopLessonBlocks(json: String): List<DesktopLessonBlock> = runCatching {
    val array = JSONArray(json)
    buildList {
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val example = item.optJSONObject("example")
            add(
                DesktopLessonBlock(
                    type = firstText(item, "type", "kind").ifBlank { "concept" },
                    title = firstText(item, "title", "heading"),
                    content = firstText(item, "content", "text", "body", "explanation", "description", "question"),
                    formula = firstText(item, "formula", "equation").takeIf { it.isNotBlank() },
                    exampleQuestion = example?.let { firstText(it, "question", "prompt") }
                        ?.takeIf { it.isNotBlank() },
                    exampleAnswer = example?.let { firstText(it, "answer", "solution", "reasoning") }
                        ?.takeIf { it.isNotBlank() },
                    steps = parseStringArray(item.opt("steps")).ifEmpty {
                        parseStringArray(item.opt("step"))
                    },
                    options = parseStringArray(item.opt("options")),
                    answer = firstText(item, "answer", "correctAnswer").takeIf { it.isNotBlank() },
                    explanation = firstText(item, "feedback", "explanation", "rationale")
                        .takeIf { it.isNotBlank() },
                ),
            )
        }
    }
}.getOrDefault(emptyList())

private fun firstText(item: JSONObject, vararg keys: String): String =
    keys.asSequence().map { item.optString(it) }.firstOrNull { it.isNotBlank() }.orEmpty()

private fun parseStringArray(value: Any?): List<String> = when (value) {
    is JSONArray -> buildList {
        for (index in 0 until value.length()) {
            value.optString(index).takeIf { it.isNotBlank() }?.let(::add)
        }
    }
    is String -> value.lines().map { it.trim() }.filter { it.isNotBlank() }
    else -> emptyList()
}

internal fun desktopLessonAnswerIsCorrect(selected: String, answer: String, options: List<String>): Boolean {
    val normalizedSelected = selected.trim().lowercase().replace(Regex("\\s+"), " ")
    val normalizedAnswer = answer.trim().lowercase().replace(Regex("\\s+"), " ")
    if (normalizedSelected.isBlank() || normalizedAnswer.isBlank()) return false
    if (normalizedSelected == normalizedAnswer) return true
    val selectedIndex = options.indexOfFirst {
        it.trim().lowercase().replace(Regex("\\s+"), " ") == normalizedSelected
    }
    if (selectedIndex < 0) return false
    val letter = ('A'.code + selectedIndex).toChar().lowercase()
    return normalizedAnswer == letter ||
        normalizedAnswer.startsWith("$letter.") ||
        normalizedAnswer.startsWith("$letter)") ||
        normalizedAnswer.startsWith("$letter:")
}

internal fun desktopLessonResumeIndex(
    progress: Float,
    blockCount: Int,
    lastSectionId: String? = null,
): Int {
    if (blockCount <= 0) return 0
    val savedSectionIndex = lastSectionId
        ?.takeIf { it.startsWith("block:") }
        ?.removePrefix("block:")
        ?.toIntOrNull()
        ?.takeIf { it in 0 until blockCount }
    return savedSectionIndex
        ?: (progress.coerceIn(0f, 1f) * blockCount).toInt().coerceIn(0, blockCount - 1)
}

@Composable
internal fun DesktopLessonReader(
    learnerId: String,
    lesson: DesktopLesson,
    localStore: LocalLearningStore,
    narrationController: DesktopNarrationSessionController,
    onBack: () -> Unit,
    onProgressChanged: (Float) -> Unit,
    onProgressSaved: suspend (LearningProgress) -> Int = { 0 },
) {
    val blocks = remember(lesson.blocksJson) { parseDesktopLessonBlocks(lesson.blocksJson) }
    val narrationState by narrationController.state.collectAsState()
    var currentIndex by remember(learnerId, lesson.id) { mutableIntStateOf(0) }
    var progress by remember(learnerId, lesson.id) { mutableStateOf(lesson.progress.coerceIn(0f, 1f)) }
    var restored by remember(learnerId, lesson.id) { mutableStateOf(false) }
    var completionRequested by remember(learnerId, lesson.id) { mutableStateOf(false) }
    var selectedOption by remember(learnerId, lesson.id) { mutableStateOf<String?>(null) }
    var answerRevealed by remember(learnerId, lesson.id) { mutableStateOf(false) }
    var savedMessage by remember(learnerId, lesson.id) { mutableStateOf("Progress is saved on this device.") }
    var resourceMessage by remember(learnerId, lesson.id) { mutableStateOf<String?>(null) }

    LaunchedEffect(currentIndex) {
        selectedOption = null
        answerRevealed = false
    }

    LaunchedEffect(learnerId, lesson.id, blocks.size) {
        val local = withContext(Dispatchers.IO) {
            localStore.getProgress(learnerId, lesson.id)
        }
        if (blocks.isNotEmpty()) {
            currentIndex = desktopLessonResumeIndex(
                progress = maxOf(lesson.progress, local?.progress ?: 0f),
                blockCount = blocks.size,
                lastSectionId = local?.lastSectionId,
            )
            completionRequested = local?.completed == true || lesson.progress >= 1f
            progress = maxOf(
                lesson.progress.coerceIn(0f, 1f),
                if (completionRequested) 1f else (local?.progress ?: 0f).coerceIn(0f, 1f),
            ).coerceIn(0f, 1f)
        }
        restored = true
    }

    LaunchedEffect(learnerId, lesson.id, currentIndex, restored, blocks.size, completionRequested) {
        if (!restored || blocks.isEmpty()) return@LaunchedEffect
        val completed = completionRequested
        val now = System.currentTimeMillis()
        val nextProgress = if (completed) 1f else {
            maxOf(progress, currentIndex.toFloat() / blocks.size).coerceIn(0f, 1f)
        }
        progress = nextProgress
        onProgressChanged(nextProgress)
        val requestedProgress = LearningProgress(
            learnerId = learnerId,
            lessonId = lesson.id,
            completed = completed,
            lastSectionId = "block:$currentIndex",
            updatedAtEpochMillis = now,
            revision = now,
            progress = nextProgress,
            syncPending = true,
        )
        runCatching {
            withContext(Dispatchers.IO) {
                localStore.saveProgress(requestedProgress)
                localStore.getProgress(learnerId, lesson.id)
                    ?: error("Saved progress could not be read back.")
            }
        }.onSuccess { durableProgress ->
            val synced = runCatching { onProgressSaved(durableProgress) }.getOrDefault(0)
            savedMessage = if (synced > 0) {
                "Progress saved on this device and synced."
            } else {
                "Progress saved on this device. Sync will retry when your connection returns, or you can retry it from your learning space."
            }
        }.onFailure {
            savedMessage = "Progress could not be saved locally. Try again."
        }
    }

    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        OutlinedButton(onClick = onBack) { Text("← Back to lessons") }
        Text(lesson.title, style = MaterialTheme.typography.headlineSmall)
        Text(
            "${lesson.subjectName} · ${lesson.difficulty}",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.secondary,
        )
        LinearProgressIndicator(
            progress = { progress },
            modifier = Modifier.fillMaxWidth(),
        )
        Text(
            "Lesson progress: ${(progress * 100).toInt()}% · Section ${if (blocks.isEmpty()) 0 else currentIndex + 1} of ${blocks.size}",
            style = MaterialTheme.typography.labelMedium,
        )
        Text(
            when (narrationState) {
                DesktopNarrationSessionState.Unavailable -> "Offline narration unavailable: no approved voice pack is installed."
                DesktopNarrationSessionState.Idle -> "Offline narration ready."
                DesktopNarrationSessionState.Preparing -> "Preparing narration…"
                DesktopNarrationSessionState.Playing -> "Narration playing."
                DesktopNarrationSessionState.Paused -> "Narration paused."
                DesktopNarrationSessionState.Stopped -> "Narration stopped."
                is DesktopNarrationSessionState.Failed -> "Narration failed: ${(narrationState as DesktopNarrationSessionState.Failed).message}"
            },
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.secondary,
        )
        if (blocks.isEmpty()) {
            Text("This lesson has no supported teaching blocks yet.")
        } else {
            val block = blocks[currentIndex]
            Text(
                block.type.replace('-', ' ').replaceFirstChar { it.uppercase() },
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.secondary,
            )
            if (block.title.isNotBlank()) {
                Text(block.title, style = MaterialTheme.typography.titleLarge)
            }
            if (block.content.isNotBlank()) {
                Text(block.content, style = MaterialTheme.typography.bodyLarge)
                val links = remember(block.content) { desktopLessonLinks(block.content) }
                if (links.isNotEmpty()) {
                    Text("Linked lesson resources", style = MaterialTheme.typography.titleMedium)
                    links.forEach { link ->
                        OutlinedButton(
                            onClick = {
                                resourceMessage = runCatching {
                                    check(Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
                                        "This device cannot open external links."
                                    }
                                    Desktop.getDesktop().browse(link.uri)
                                    "Opened " + link.kind.lowercase() + " resource in your default browser."
                                }.getOrElse { "Could not open this resource: " + (it.message ?: "unsupported link") }
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Open " + link.kind.lowercase() + ": " + link.label)
                        }
                    }
                    resourceMessage?.let { Text(it, style = MaterialTheme.typography.labelSmall) }
                }
            }
            block.formula?.let { Text(it, style = MaterialTheme.typography.titleMedium) }
            block.exampleQuestion?.let {
                Text("Example question", style = MaterialTheme.typography.titleMedium)
                Text(it)
            }
            block.exampleAnswer?.let {
                Text("Worked answer", style = MaterialTheme.typography.titleMedium)
                Text(it)
            }
            if (block.steps.isNotEmpty()) {
                Text("Steps", style = MaterialTheme.typography.titleMedium)
                block.steps.forEachIndexed { index, step -> Text("${index + 1}. $step") }
            }
            if (block.options.isNotEmpty()) {
                Text("Check your understanding", style = MaterialTheme.typography.titleMedium)
                block.options.forEachIndexed { index, option ->
                    OutlinedButton(
                        onClick = { selectedOption = option },
                        enabled = selectedOption == null,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("${('A'.code + index).toChar()}. $option")
                    }
                }
                if (selectedOption != null) {
                    val correct = block.answer?.let {
                        desktopLessonAnswerIsCorrect(selectedOption.orEmpty(), it, block.options)
                    } ?: false
                    Text(
                        if (correct) "Correct. Well done." else "Not quite. Review the answer below.",
                        color = if (correct) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.titleMedium,
                    )
                    block.answer?.let { Text("Correct answer: $it") }
                    block.explanation?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                }
            } else {
                block.answer?.let { answer ->
                    OutlinedButton(onClick = { answerRevealed = !answerRevealed }) {
                        Text(if (answerRevealed) "Hide answer" else "Reveal answer")
                    }
                    if (answerRevealed) {
                        Text("Answer: $answer", style = MaterialTheme.typography.titleMedium)
                        block.explanation?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedButton(
                    onClick = { currentIndex = (currentIndex - 1).coerceAtLeast(0) },
                    enabled = currentIndex > 0,
                    modifier = Modifier.weight(1f),
                ) { Text("Previous") }
                Button(
                    onClick = {
                        if (currentIndex < blocks.lastIndex) {
                            currentIndex++
                        } else {
                            completionRequested = true
                            progress = 1f
                        }
                    },
                    modifier = Modifier.weight(1f),
                ) {
                    Text(if (currentIndex == blocks.lastIndex) "Complete lesson" else "Next section")
                }
            }
        }
        Text(savedMessage, style = MaterialTheme.typography.labelSmall)
    }
}
