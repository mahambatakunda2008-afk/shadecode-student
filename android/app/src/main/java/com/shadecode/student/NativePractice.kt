package com.shadecode.student

import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shadecode.student.core.LocalLearningStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.DateFormat
import java.util.Date
import java.util.UUID

private fun newNativePracticeAttempt(subjectId: String, questions: List<NativePracticeQuestion>): NativePracticeAttemptEntity {
    val now = System.currentTimeMillis()
    return NativePracticeAttemptEntity(
        attemptId = UUID.randomUUID().toString(),
        subjectId = subjectId,
        questionsJson = encodeNativePracticeQuestions(questions),
        answersJson = encodeNativePracticeAnswers(List(questions.size) { null }),
        confirmedJson = encodeNativePracticeConfirmed(List(questions.size) { false }),
        currentIndex = 0,
        status = "in_progress",
        startedAt = now,
        updatedAt = now,
    )
}

private fun nativePracticeAttemptScore(attempt: NativePracticeAttemptEntity): NativePracticeScore {
    val questions = decodeNativePracticeQuestions(attempt.questionsJson)
    val answers = decodeNativePracticeAnswers(attempt.answersJson, questions)
    val confirmed = decodeNativePracticeConfirmed(attempt.confirmedJson, questions.size)
    return scoreNativePractice(questions, answers, confirmed)
}

@Composable
fun NativePracticeScreen(
    padding: androidx.compose.foundation.layout.PaddingValues,
    subjects: List<NativeSubjectEntity>,
    database: NativeDatabase,
    learnerId: String,
    localLearningStore: LocalLearningStore,
    focusDuration: Int,
    focusRemaining: Int,
    focusRunning: Boolean,
    onFocusDurationSelected: (Int) -> Unit,
    onFocusToggle: () -> Unit,
    onFocusReset: () -> Unit,
    focusStatus: String?,
) {
    val scope = rememberCoroutineScope()
    var selectedSubject by remember { mutableStateOf<String?>(null) }
    var lessonCount by remember { mutableStateOf(0) }
    var availableQuestions by remember { mutableStateOf<List<NativePracticeQuestion>>(emptyList()) }
    var questions by remember { mutableStateOf<List<NativePracticeQuestion>>(emptyList()) }
    var attempt by remember { mutableStateOf<NativePracticeAttemptEntity?>(null) }
    var answers by remember { mutableStateOf<List<Int?>>(emptyList()) }
    var confirmed by remember { mutableStateOf<List<Boolean>>(emptyList()) }
    var currentIndex by remember { mutableStateOf(0) }
    var history by remember { mutableStateOf<List<NativePracticeAttemptEntity>>(emptyList()) }
    var showResults by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var saveError by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(subjects) {
        if (selectedSubject == null || subjects.none { it.id == selectedSubject }) {
            selectedSubject = subjects.firstOrNull()?.id
        }
    }

    LaunchedEffect(selectedSubject) {
        val subjectId = selectedSubject ?: return@LaunchedEffect
        loading = true
        saveError = null
        val cachedLessons = withContext(Dispatchers.IO) {
            localLearningStore.listCachedLessons(learnerId)
                .filter { it.subjectId == subjectId }
                .map { cached ->
                    NativeLessonEntity(
                        id = cached.lessonId,
                        subjectId = cached.subjectId,
                        topic = cached.title,
                        title = cached.title,
                        description = "",
                        difficulty = "medium",
                        blocksJson = cached.content,
                        progress = 0f,
                        updatedAt = cached.cachedAtEpochMillis,
                        contentVersion = cached.contentVersion,
                        cachedAtEpochMillis = cached.cachedAtEpochMillis,
                    )
                }
        }
        val extracted = cachedLessons.flatMap(::extractNativePractice)
        val savedHistory = withContext(Dispatchers.IO) { database.practiceAttempts().history(subjectId) }
        lessonCount = cachedLessons.size
        availableQuestions = extracted
        history = savedHistory

        val latest = savedHistory.firstOrNull()
        val restoredQuestions = latest?.let { decodeNativePracticeQuestions(it.questionsJson) }.orEmpty()
        if (latest != null && restoredQuestions.isNotEmpty()) {
            questions = restoredQuestions
            answers = decodeNativePracticeAnswers(latest.answersJson, restoredQuestions)
            confirmed = decodeNativePracticeConfirmed(latest.confirmedJson, restoredQuestions.size)
            currentIndex = latest.currentIndex.coerceIn(0, restoredQuestions.lastIndex)
            attempt = latest
            showResults = latest.status == "completed"
        } else if (extracted.isNotEmpty()) {
            val fresh = newNativePracticeAttempt(subjectId, extracted)
            withContext(Dispatchers.IO) { database.practiceAttempts().save(fresh) }
            questions = extracted
            answers = List(extracted.size) { null }
            confirmed = List(extracted.size) { false }
            currentIndex = 0
            attempt = fresh
            showResults = false
            history = withContext(Dispatchers.IO) { database.practiceAttempts().history(subjectId) }
        } else {
            questions = emptyList()
            answers = emptyList()
            confirmed = emptyList()
            currentIndex = 0
            attempt = null
            showResults = false
        }
        loading = false
    }

    fun chooseAnswer(optionIndex: Int) {
        val activeAttempt = attempt ?: return
        if (saving || showResults || confirmed.getOrNull(currentIndex) == true) return
        val updatedAnswers = answers.toMutableList().also { it[currentIndex] = optionIndex }
        val updatedAttempt = activeAttempt.copy(
            answersJson = encodeNativePracticeAnswers(updatedAnswers),
            updatedAt = System.currentTimeMillis(),
        )
        saving = true
        saveError = null
        scope.launch {
            try {
                withContext(Dispatchers.IO) { database.practiceAttempts().save(updatedAttempt) }
                answers = updatedAnswers
                attempt = updatedAttempt
            } catch (error: Exception) {
                saveError = error.message ?: "Your answer could not be saved on this device."
            } finally {
                saving = false
            }
        }
    }

    fun confirmAnswer() {
        val activeAttempt = attempt ?: return
        if (saving || confirmed.getOrNull(currentIndex) == true) return
        val question = questions.getOrNull(currentIndex) ?: return
        if (question.options.isNotEmpty() && answers.getOrNull(currentIndex) == null) return
        val updatedConfirmed = confirmed.toMutableList().also { it[currentIndex] = true }
        val updatedAttempt = activeAttempt.copy(
            confirmedJson = encodeNativePracticeConfirmed(updatedConfirmed),
            updatedAt = System.currentTimeMillis(),
        )
        saving = true
        saveError = null
        scope.launch {
            try {
                withContext(Dispatchers.IO) { database.practiceAttempts().save(updatedAttempt) }
                confirmed = updatedConfirmed
                attempt = updatedAttempt
            } catch (error: Exception) {
                saveError = error.message ?: "Your answer could not be confirmed. Try again."
            } finally {
                saving = false
            }
        }
    }

    fun advanceOrFinish() {
        val activeAttempt = attempt ?: return
        if (saving || confirmed.getOrNull(currentIndex) != true) return
        saving = true
        saveError = null
        val now = System.currentTimeMillis()
        val isLast = currentIndex >= questions.lastIndex
        val updatedAttempt = if (isLast) {
            activeAttempt.copy(status = "completed", updatedAt = now, completedAt = now)
        } else {
            activeAttempt.copy(currentIndex = currentIndex + 1, updatedAt = now)
        }
        scope.launch {
            try {
                withContext(Dispatchers.IO) { database.practiceAttempts().save(updatedAttempt) }
                attempt = updatedAttempt
                if (isLast) {
                    showResults = true
                    history = withContext(Dispatchers.IO) {
                        database.practiceAttempts().history(updatedAttempt.subjectId)
                    }
                } else {
                    currentIndex += 1
                }
            } catch (error: Exception) {
                saveError = error.message ?: "Your progress could not be saved. Keep this screen open and retry."
            } finally {
                saving = false
            }
        }
    }

    fun startNewPractice() {
        val subjectId = selectedSubject ?: return
        if (availableQuestions.isEmpty() || saving) return
        val fresh = newNativePracticeAttempt(subjectId, availableQuestions)
        loading = true
        saveError = null
        scope.launch {
            try {
                withContext(Dispatchers.IO) { database.practiceAttempts().save(fresh) }
                attempt = fresh
                questions = availableQuestions
                answers = List(availableQuestions.size) { null }
                confirmed = List(availableQuestions.size) { false }
                currentIndex = 0
                showResults = false
                history = withContext(Dispatchers.IO) { database.practiceAttempts().history(subjectId) }
            } catch (error: Exception) {
                saveError = error.message ?: "A new practice attempt could not be started."
            } finally {
                loading = false
            }
        }
    }

    val current = questions.getOrNull(currentIndex)
    val currentAnswer = answers.getOrNull(currentIndex)
    val currentConfirmed = confirmed.getOrNull(currentIndex) == true
    val score = scoreNativePractice(questions, answers, confirmed)

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding).padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Spacer(Modifier.height(18.dp))
            Text("Practice", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text(
                "Short, saved practice sessions built from your actual lessons. Your answers survive app restarts and work offline.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp)) {
                    Text("Focus session", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text("A quiet timer for a single study sprint. Keep this screen open while you work.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("%02d:%02d".format(focusRemaining / 60, focusRemaining % 60), style = MaterialTheme.typography.displayMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(vertical = 12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(5, 15, 25, 45).forEach { minutes ->
                            OutlinedButton(
                                onClick = { onFocusDurationSelected(minutes * 60) },
                                enabled = !focusRunning,
                                modifier = Modifier.weight(1f),
                            ) { Text("${minutes} min") }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = onFocusToggle,
                            enabled = focusRemaining > 0 || !focusRunning,
                            modifier = Modifier.weight(1f),
                        ) { Text(if (focusRunning) "Pause" else if (focusRemaining == 0) "Start again" else "Start focus") }
                        OutlinedButton(onClick = onFocusReset, modifier = Modifier.weight(1f)) { Text("Reset") }
                    }
                    if (focusRemaining == 0) {
                        Text("Session complete. Take a short break before the next sprint.", color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 10.dp))
                    }
                    focusStatus?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp)) }
                }
            }
        }

        if (subjects.isEmpty()) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Text("No subjects are configured for this account yet. Complete onboarding first.", Modifier.padding(20.dp))
                }
            }
        } else {
            item { Text("Subject", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
            item {
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    subjects.forEach { subject ->
                        FilterChip(
                            selected = selectedSubject == subject.id,
                            onClick = { selectedSubject = subject.id },
                            enabled = !saving && !loading,
                            label = { Text(subject.name) },
                        )
                    }
                }
            }

            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp)) {
                        Text("Practice set", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(5.dp))
                        Text(
                            if (loading) "Restoring your saved attempt…"
                            else "${questions.size} questions from $lessonCount saved lessons",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (attempt != null) {
                            Text(
                                if (attempt?.status == "completed") "Completed · saved on this device"
                                else "In progress · saved automatically after each answer",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(top = 6.dp),
                            )
                        }
                    }
                }
            }

            if (!loading && questions.isEmpty()) {
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(20.dp)) {
                            Text("No practice questions cached yet.", fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(6.dp))
                            Text(
                                "Save lessons with practice, checkpoint or exam questions on Learn first. They will be available here without a connection.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            } else if (loading) {
                item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
            } else if (showResults && attempt != null) {
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Practice complete", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                            if (score.percentage != null) {
                                Text("${score.correct} / ${score.graded} correct", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                LinearProgressIndicator(progress = { score.correct.toFloat() / score.graded.coerceAtLeast(1) }, modifier = Modifier.fillMaxWidth())
                                Text("${score.percentage}% accuracy across ${score.graded} automatically marked questions", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                Text("Your answers are saved. This set contains questions that need written or teacher marking.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (score.graded < score.total) {
                                Text("${score.total - score.graded} question(s) were saved for review and were not automatically graded.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Text("Attempt saved on this device. You can return to it even when offline.", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                            Button(onClick = ::startNewPractice, enabled = !saving && !loading, modifier = Modifier.fillMaxWidth()) {
                                Text("Start a new attempt")
                            }
                        }
                    }
                }
                item { Text("Review answers", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
                items(questions.indices.toList(), key = { questions[it].id }) { index ->
                    val question = questions[index]
                    val chosen = answers.getOrNull(index)
                    val correct = nativePracticeAnswerIsCorrect(question, chosen)
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            Text("Question ${index + 1}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                            Text(question.prompt, fontWeight = FontWeight.SemiBold)
                            Text("Your answer: ${chosen?.let { question.options.getOrNull(it) } ?: "Not answered"}", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (correct == true) Text("Correct", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                            else if (correct == false) Text("Review the correct answer below.", color = MaterialTheme.colorScheme.error)
                            question.answer?.let { Text("Answer: $it", fontWeight = FontWeight.Medium) }
                            question.explanation?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        }
                    }
                }
                if (history.size > 1) {
                    item { Text("Previous attempts", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
                    items(history.drop(1), key = { it.attemptId }) { past ->
                        val pastScore = nativePracticeAttemptScore(past)
                        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), modifier = Modifier.fillMaxWidth()) {
                            Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Column(Modifier.weight(1f)) {
                                    Text(DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(past.startedAt)), fontWeight = FontWeight.Medium)
                                    Text("${pastScore.graded} graded · ${pastScore.total} total", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                }
                                Text("${pastScore.correct}/${pastScore.graded}", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                }
            } else if (current != null) {
                item {
                    val progress = (currentIndex + 1).toFloat() / questions.size.coerceAtLeast(1)
                    LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth())
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Question ${currentIndex + 1} of ${questions.size}", style = MaterialTheme.typography.labelMedium)
                        Text("${score.correct} correct so far", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    }
                }
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(current.lessonTitle, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                            Text(current.prompt, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                            if (current.options.isNotEmpty()) {
                                current.options.forEachIndexed { index, option ->
                                    OutlinedButton(
                                        onClick = { chooseAnswer(index) },
                                        enabled = !saving && !currentConfirmed,
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text("${('A'.code + index).toChar()}. $option${if (currentAnswer == index) "  ✓" else ""}")
                                    }
                                }
                            } else {
                                Text("Think through your response before revealing the worked answer.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (currentConfirmed) {
                                when (nativePracticeAnswerIsCorrect(current, currentAnswer)) {
                                    true -> Text("Correct", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                    false -> Text("Not quite. Review the answer and explanation.", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.error)
                                    null -> Text("Answer saved for review. This question needs manual marking.", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                }
                                current.answer?.let { Text("Answer: $it", fontWeight = FontWeight.SemiBold) }
                                current.explanation?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            }
                            if (!currentConfirmed) {
                                Button(
                                    onClick = ::confirmAnswer,
                                    enabled = !saving && (current.options.isEmpty() || currentAnswer != null),
                                    modifier = Modifier.fillMaxWidth(),
                                ) { Text(if (saving) "Saving…" else "Check answer") }
                            } else {
                                Button(
                                    onClick = ::advanceOrFinish,
                                    enabled = !saving,
                                    modifier = Modifier.fillMaxWidth(),
                                ) { Text(if (saving) "Saving…" else if (currentIndex == questions.lastIndex) "Finish practice" else "Next question") }
                            }
                        }
                    }
                }
            }
        }

        saveError?.let { message ->
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer), modifier = Modifier.fillMaxWidth()) {
                    Text(message, modifier = Modifier.padding(14.dp), color = MaterialTheme.colorScheme.onErrorContainer)
                }
            }
        }
    }
}
