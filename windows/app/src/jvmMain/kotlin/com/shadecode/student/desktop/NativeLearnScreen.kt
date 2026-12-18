package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.auth.DesktopAppConfig
import com.shadecode.student.desktop.auth.DesktopAuthSession
import com.shadecode.student.desktop.auth.SupabaseLearningClient
import com.shadecode.student.desktop.storage.DesktopLesson
import com.shadecode.student.desktop.storage.DesktopLessonProgress
import com.shadecode.student.desktop.storage.PendingSyncOperation
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

private data class LessonSection(
    val type: String,
    val title: String,
    val content: String,
    val formula: String,
    val steps: List<String>,
)

@Composable
fun NativeLearnScreen(database: DesktopDatabase, accountId: String, session: DesktopAuthSession, config: DesktopAppConfig, contentRevision: Int, onProgressSaved: () -> Unit, onRefreshContent: () -> Unit) {
    var subjects by remember(database, contentRevision) { mutableStateOf(database.subjects()) }
    var selectedSubject by remember { mutableStateOf<String?>(null) }
    var selectedLesson by remember { mutableStateOf<DesktopLesson?>(null) }
    var lessons by remember(selectedSubject, subjects, contentRevision) {
        mutableStateOf(selectedSubject?.let(database::lessonsForSubject).orEmpty())
    }
    var sectionIndex by remember(selectedLesson?.id) { mutableStateOf(0) }
    var savedMessage by remember { mutableStateOf("Saved on this device") }
    var generationTopic by remember(selectedSubject) { mutableStateOf("") }
    var generationBusy by remember { mutableStateOf(false) }
    var generationMessage by remember(selectedSubject) { mutableStateOf("") }

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Learn", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.headlineSmall)
                Text("Your enrolled subjects and downloaded lessons, available offline.", color = Color(0xFF9AAAC2))
            }
            Column(horizontalAlignment = Alignment.End) { Text(savedMessage, color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium); OutlinedButton(onClick = onRefreshContent) { Text("Refresh content") } }
        }
        when {
            selectedLesson != null -> {
                val lesson = selectedLesson!!
                val blocks = remember(lesson.id, lesson.blocksJson) { parseDesktopSections(lesson.blocksJson) }
                val existing = database.progressForLesson(lesson.id)?.progress ?: lesson.progress
                val index = sectionIndex.coerceIn(0, (blocks.size - 1).coerceAtLeast(0))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    OutlinedButton(onClick = { selectedLesson = null; savedMessage = "Saved on this device" }) { Text("← Lessons") }
                    Spacer(Modifier.width(12.dp))
                    Text(lesson.title, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                }
                LinearProgressIndicator(
                    progress = { if (blocks.isEmpty()) existing else maxOf(existing, (index + 1).toFloat() / blocks.size) },
                    modifier = Modifier.fillMaxWidth(),
                )
                if (blocks.isEmpty()) {
                    Text("This lesson has no readable teaching blocks saved locally yet.", color = Color(0xFF9AAAC2))
                } else {
                    val block = blocks[index]
                    Card(
                        Modifier.fillMaxWidth().weight(1f),
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = Color(0xFF182640)),
                    ) {
                        Column(Modifier.fillMaxWidth().padding(26.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                            Text(block.type.uppercase(), color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
                            if (block.title.isNotBlank()) Text(block.title, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.headlineSmall)
                            if (block.content.isNotBlank()) Text(block.content, color = Color(0xFFE1E8F3), style = MaterialTheme.typography.bodyLarge)
                            if (block.formula.isNotBlank()) {
                                Surface(color = Color(0xFF0A1020), shape = RoundedCornerShape(12.dp)) {
                                    Text(block.formula, Modifier.fillMaxWidth().padding(16.dp), color = Color(0xFF62D9F5), style = MaterialTheme.typography.titleLarge)
                                }
                            }
                            block.steps.forEachIndexed { i, step ->
                                Text("${i + 1}. $step", color = Color(0xFFE1E8F3), style = MaterialTheme.typography.bodyLarge)
                            }
                            Spacer(Modifier.weight(1f))
                            Text("Section ${index + 1} of ${blocks.size}", color = Color(0xFF9AAAC2), style = MaterialTheme.typography.labelMedium)
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedButton(
                            onClick = { sectionIndex = (sectionIndex - 1).coerceAtLeast(0) },
                            enabled = index > 0,
                        ) { Text("Previous") }
                        Button(
                            onClick = {
                                val next = (index + 1).coerceAtMost(blocks.lastIndex)
                                val progress = (index + 1).toFloat() / blocks.size
                                persistDesktopProgress(database, accountId, lesson, progress)
                                onProgressSaved()
                                sectionIndex = next
                                savedMessage = if (progress >= 1f) "Lesson completed · saved locally" else "Progress saved locally"
                            },
                            modifier = Modifier.weight(1f),
                        ) { Text(if (index == blocks.lastIndex) "Complete lesson" else "Continue") }
                    }
                }
            }
            selectedSubject != null -> {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    OutlinedButton(onClick = { selectedSubject = null; selectedLesson = null }) { Text("← Subjects") }
                    Spacer(Modifier.width(12.dp))
                    Text(subjects.firstOrNull { it.id == selectedSubject }?.name.orEmpty(), color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                }
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = Color(0xFF182640)),
                ) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("CREATE A CORTEX LESSON", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
                        Text("Learn something new", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                        Text("When connected, Cortex checks your account's verified curriculum and learning evidence before generating a lesson. The finished lesson is saved on this PC for offline study.", color = Color(0xFF9AAAC2))
                        OutlinedTextField(
                            value = generationTopic,
                            onValueChange = { generationTopic = it.take(300) },
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("Topic or concept") },
                            placeholder = { Text("e.g. SUVAT equations, recursion, electric fields") },
                            singleLine = true,
                            enabled = !generationBusy,
                        )
                        Button(
                            onClick = {
                                val subject = subjects.firstOrNull { it.id == selectedSubject } ?: return@Button
                                if (generationTopic.isBlank() || generationBusy) return@Button
                                generationBusy = true
                                generationMessage = "Checking curriculum and generating your lesson…"
                                Thread({
                                    try {
                                        val generated = SupabaseLearningClient(config, session).generateLesson(
                                            subject.id,
                                            subject.name,
                                            generationTopic,
                                        )
                                        database.saveLesson(generated)
                                        lessons = database.lessonsForSubject(subject.id)
                                        generationMessage = "Lesson saved on this PC. You can open it offline."
                                        generationTopic = ""
                                    } catch (failure: Exception) {
                                        generationMessage = "Lesson not generated: ${failure.message ?: "service unavailable"}"
                                    } finally {
                                        generationBusy = false
                                    }
                                }, "shadecode-cortex-generation").apply { isDaemon = true }.start()
                            },
                            enabled = !generationBusy && generationTopic.isNotBlank(),
                        ) {
                            Text(if (generationBusy) "Generating…" else "Generate lesson")
                        }
                        if (generationMessage.isNotBlank()) {
                            Text(generationMessage, color = Color(0xFF62D9F5), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                if (lessons.isEmpty()) {
                    Text("No downloaded lessons yet. Generate a lesson while connected, or refresh content to download existing lessons.", color = Color(0xFF9AAAC2))
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(lessons, key = { it.id }) { lesson ->
                            val progress = database.progressForLesson(lesson.id)?.progress ?: lesson.progress
                            Card(
                                Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30)),
                            ) {
                                Row(Modifier.fillMaxWidth().padding(18.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(lesson.title, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleMedium)
                                        Text(lesson.topic.ifBlank { lesson.difficulty }, color = Color(0xFF9AAAC2), style = MaterialTheme.typography.bodySmall)
                                        Spacer(Modifier.height(9.dp))
                                        LinearProgressIndicator(progress = { progress.coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                                        Text("${(progress * 100).toInt()}% complete", color = Color(0xFF9AAAC2), style = MaterialTheme.typography.labelSmall)
                                    }
                                    Spacer(Modifier.width(16.dp))
                                    Button(onClick = {
                                        selectedLesson = lesson
                                        val count = parseDesktopSections(lesson.blocksJson).size
                                        val saved = database.progressForLesson(lesson.id)?.progress ?: lesson.progress
                                        sectionIndex = if (count == 0) 0 else (saved * count).toInt().coerceIn(0, count - 1)
                                    }) { Text("Open") }
                                }
                            }
                        }
                    }
                }
            }
            else -> {
                if (subjects.isEmpty()) {
                    Text("No enrolled subjects are cached yet. Once your account has subjects and the device connects, Shadecode Student will download them here.", color = Color(0xFF9AAAC2))
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(subjects, key = { it.id }) { subject ->
                            val count = database.lessonsForSubject(subject.id).size
                            Card(
                                Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30)),
                            ) {
                                Row(Modifier.fillMaxWidth().padding(20.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(subject.name, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                                        Text("$count lessons downloaded", color = Color(0xFF9AAAC2))
                                    }
                                    Button(onClick = { selectedSubject = subject.id }) { Text("View lessons") }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun parseDesktopSections(json: String): List<LessonSection> = runCatching {
    val array = JSONArray(json)
    buildList {
        for (i in 0 until array.length()) {
            val item = array.optJSONObject(i) ?: continue
            val stepsValue = item.opt("steps")
            val steps = when (stepsValue) {
                is JSONArray -> (0 until stepsValue.length()).map { stepsValue.optString(it) }.filter(String::isNotBlank)
                is String -> stepsValue.lines().map(String::trim).filter(String::isNotBlank)
                else -> emptyList()
            }
            add(
                LessonSection(
                    type = item.optString("type").ifBlank { item.optString("kind", "concept") },
                    title = item.optString("title").ifBlank { item.optString("heading") },
                    content = listOf("content", "text", "body", "explanation", "description")
                        .firstNotNullOfOrNull { item.optString(it).takeIf(String::isNotBlank) }.orEmpty(),
                    formula = item.optString("formula").ifBlank { item.optString("equation") },
                    steps = steps,
                ),
            )
        }
    }
}.getOrDefault(emptyList())

private fun persistDesktopProgress(
    database: DesktopDatabase,
    accountId: String,
    lesson: DesktopLesson,
    requested: Float,
) {
    val previous = database.progressForLesson(lesson.id)?.progress ?: lesson.progress
    val progress = maxOf(previous, requested).coerceIn(0f, 1f)
    val now = System.currentTimeMillis()
    val payload = JSONObject()
        .put("lessonId", lesson.id)
        .put("subjectId", lesson.subjectId)
        .put("progress", progress)
        .put("completed", progress >= 1f)
        .toString()
    database.saveProgressAndEnqueue(
        DesktopLessonProgress(accountId, lesson.id, lesson.subjectId, progress, progress >= 1f, now),
        PendingSyncOperation(UUID.randomUUID().toString(), accountId, "lesson_progress", payload, now),
    )
}
