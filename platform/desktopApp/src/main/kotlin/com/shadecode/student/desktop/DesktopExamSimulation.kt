package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal fun buildExamCheckpointSnapshot(
    current: DesktopExamAttempt,
    latestAnswers: Map<String, String>,
    nowEpochMillis: Long,
): DesktopExamAttempt {
    val remaining = if (current.deadlineEpochMillis > 0L) {
        ((current.deadlineEpochMillis - nowEpochMillis) / 1000L).toInt().coerceAtLeast(0)
    } else 0
    return current.copy(
        answersJson = JSONObject(latestAnswers).toString(),
        remainingSeconds = remaining,
        taking = current.status == DesktopExamAttempt.Status.ACTIVE && remaining > 0,
        updatedAtEpochMillis = nowEpochMillis,
    )
}

internal sealed interface ExamBackNavigationResult {
    data object Closed : ExamBackNavigationResult
    data class PersistFailed(val error: Throwable) : ExamBackNavigationResult
}

internal suspend fun flushActiveExamBeforeBack(
    current: DesktopExamAttempt?,
    latestAnswers: Map<String, String>,
    nowEpochMillis: Long = System.currentTimeMillis(),
    persist: suspend (DesktopExamAttempt) -> DesktopExamAttempt,
): ExamBackNavigationResult {
    if (current == null || current.status != DesktopExamAttempt.Status.ACTIVE) {
        return ExamBackNavigationResult.Closed
    }
    val snapshot = buildExamCheckpointSnapshot(current, latestAnswers, nowEpochMillis)
    return try {
        persist(snapshot)
        ExamBackNavigationResult.Closed
    } catch (cancelled: kotlinx.coroutines.CancellationException) {
        throw cancelled
    } catch (failure: Exception) {
        ExamBackNavigationResult.PersistFailed(failure)
    }
}

@Composable
internal fun DesktopExamSimulation(
    learnerId: String,
    subjects: List<DesktopSubject>,
    api: DesktopNativeExamApi?,
    store: DesktopExamAttemptStore,
    cloudSyncReady: Boolean = false,
) {
    val scope = rememberCoroutineScope()
    var attempts by remember(learnerId, store) { mutableStateOf<List<DesktopExamAttempt>>(emptyList()) }
    var selected by remember(learnerId, store) { mutableStateOf<DesktopExamAttempt?>(null) }
    var answers by remember(learnerId, store) { mutableStateOf<Map<String, String>>(emptyMap()) }
    var remainingSeconds by remember(learnerId, store) { mutableStateOf(0) }
    var busy by remember(learnerId) { mutableStateOf(false) }
    var error by remember(learnerId) { mutableStateOf<String?>(null) }
    var notice by remember(learnerId) { mutableStateOf<String?>(null) }
    var archivedAttempts by remember(learnerId, store) { mutableStateOf<List<DesktopExamAttemptArchive>>(emptyList()) }
    val latestAnswers by rememberUpdatedState(answers)
    val latestSelected by rememberUpdatedState(selected)
    val casCoordinator = remember(api, store) { api?.let { DesktopExamAttemptCasCoordinator(store, it) } }
    var cloudAttempts by remember(learnerId) { mutableStateOf<List<DesktopExamAttemptCasCoordinator.CloudAttemptPreview>>(emptyList()) }

    suspend fun refreshAttempts() {
        attempts = withContext(Dispatchers.IO) { store.list(learnerId) }
    }

    suspend fun persistCurrent(): DesktopExamAttempt? {
        val current = latestSelected ?: return null
        val snapshot = buildExamCheckpointSnapshot(current, latestAnswers, System.currentTimeMillis())
        val saved = withContext(Dispatchers.IO) { store.save(snapshot) }
        if (latestSelected?.attemptId == saved.attemptId) {
            selected = saved
        }
        refreshAttempts()
        return saved
    }

    LaunchedEffect(learnerId, store) {
        runCatching { refreshAttempts() }
            .onFailure { error = it.message ?: "Could not load saved exam attempts." }
    }

    LaunchedEffect(selected?.attemptId, selected?.revision, store) {
        val current = selected
        archivedAttempts = if (current == null) emptyList() else withContext(Dispatchers.IO) { store.listConflictArchives(learnerId, current.attemptId) }
    }

    LaunchedEffect(selected?.attemptId, selected?.deadlineEpochMillis, selected?.status) {
        val current = selected ?: return@LaunchedEffect
        if (current.status != DesktopExamAttempt.Status.ACTIVE || current.deadlineEpochMillis <= 0L) {
            remainingSeconds = current.remainingSeconds
            return@LaunchedEffect
        }
        while (true) {
            val remaining = ((current.deadlineEpochMillis - System.currentTimeMillis()) / 1000L)
                .toInt().coerceAtLeast(0)
            remainingSeconds = remaining
            if (remaining == 0) {
                val latest = latestSelected
                if (latest != null && latest.attemptId == current.attemptId &&
                    latest.status == DesktopExamAttempt.Status.ACTIVE && latest.taking
                ) {
                    runCatching {
                        val snapshot = buildExamCheckpointSnapshot(
                            latest,
                            latestAnswers,
                            System.currentTimeMillis(),
                        ).copy(remainingSeconds = 0, taking = false)
                        val saved = withContext(Dispatchers.IO) { store.save(snapshot) }
                        if (latestSelected?.attemptId == current.attemptId &&
                            latestSelected?.status == DesktopExamAttempt.Status.ACTIVE
                        ) {
                            selected = saved
                        }
                        refreshAttempts()
                    }.onFailure { error = it.message ?: "Could not save the expired attempt." }
                }
                break
            }
            if (remaining % 15 == 0) {
                val latest = latestSelected
                if (latest != null && latest.attemptId == current.attemptId &&
                    latest.status == DesktopExamAttempt.Status.ACTIVE
                ) {
                    runCatching {
                        val snapshot = buildExamCheckpointSnapshot(
                            latest,
                            latestAnswers,
                            System.currentTimeMillis(),
                        )
                        val saved = withContext(Dispatchers.IO) { store.save(snapshot) }
                        if (latestSelected?.attemptId == current.attemptId &&
                            latestSelected?.status == DesktopExamAttempt.Status.ACTIVE
                        ) {
                            selected = saved
                        }
                    }.onFailure { error = it.message ?: "Could not checkpoint the running attempt." }
                }
            }
            delay(1_000)
        }
    }

    LaunchedEffect(selected?.attemptId, answers) {
        val current = selected ?: return@LaunchedEffect
        if (current.status != DesktopExamAttempt.Status.ACTIVE) return@LaunchedEffect
        delay(450)
        runCatching { persistCurrent() }
            .onFailure { error = it.message ?: "Could not save your latest answer." }
    }

    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        HorizontalDivider()
        Text("Exam Simulation", style = MaterialTheme.typography.headlineSmall)
        Text(
            "Timed papers, local recovery and Cortex marking. Your answers are saved on this device before they are sent for marking.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.secondary,
        )
        if (api != null && !cloudSyncReady) {
            Text(
                "Cross-device exam sync and cloud restore are prepared but locked until the exam-attempt database migration is approved and applied.",
                color = MaterialTheme.colorScheme.secondary,
                style = MaterialTheme.typography.bodySmall,
            )
        }
        if (api != null && cloudSyncReady && casCoordinator != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(enabled = !busy, onClick = {
                    busy = true
                    error = null
                    scope.launch {
                        try {
                            cloudAttempts = casCoordinator.listCloudAttempts(learnerId)
                            notice = if (cloudAttempts.isEmpty()) "No cloud-only exam attempts were found."
                                else "Cloud attempts refreshed."
                        } catch (failure: Exception) {
                            error = failure.message ?: "Could not load cloud attempts."
                        } finally { busy = false }
                    }
                }) { Text("Find cloud attempts") }
                if (selected != null) {
                    Button(enabled = !busy, onClick = {
                        val attemptId = selected?.attemptId ?: return@Button
                        busy = true
                        error = null
                        scope.launch {
                            try {
                                // Flush the debounced Compose answer state before staging an immutable cloud operation.
                                persistCurrent()
                                when (val outcome = casCoordinator.syncCurrent(learnerId, attemptId)) {
                                    is DesktopExamAttemptCasCoordinator.Outcome.Synced -> {
                                        selected = store.get(learnerId, attemptId)
                                        refreshAttempts()
                                        notice = "Exam attempt synced at cloud revision ${outcome.serverRevision}."
                                    }
                                    is DesktopExamAttemptCasCoordinator.Outcome.Conflict -> {
                                        selected = store.get(learnerId, attemptId)
                                        notice = "A newer cloud copy exists. Review the conflict before choosing which copy to keep."
                                    }
                                    is DesktopExamAttemptCasCoordinator.Outcome.QueuedForRetry ->
                                        notice = "Sync is queued. Your local answers remain safe."
                                    DesktopExamAttemptCasCoordinator.Outcome.AlreadyInConflict ->
                                        notice = "Resolve the existing conflict before syncing again."
                                    DesktopExamAttemptCasCoordinator.Outcome.NoLocalAttempt ->
                                        notice = "No local attempt is available to sync."
                                }
                            } catch (failure: Exception) {
                                error = failure.message ?: "Could not sync this attempt."
                            } finally { busy = false }
                        }
                    }) { Text("Sync this attempt") }
                }
            }
            selected?.takeIf { it.localConflictJson != null && it.cloudConflictJson != null }?.let { conflicted ->
                Text(
                    "This attempt has different local and cloud versions. Keeping this device's copy will create a new cloud revision; the cloud copy will be replaced only after the server accepts it.",
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
                Button(enabled = !busy && casCoordinator != null, onClick = {
                    val coordinator = casCoordinator ?: return@Button
                    busy = true
                    error = null
                    scope.launch {
                        try {
                            persistCurrent()
                            when (val outcome = coordinator.keepLocalAfterConflict(learnerId, conflicted.attemptId)) {
                                is DesktopExamAttemptCasCoordinator.Outcome.Synced -> {
                                    selected = store.get(learnerId, conflicted.attemptId)
                                    refreshAttempts()
                                    notice = "Your local copy was accepted at cloud revision ${outcome.serverRevision}."
                                }
                                is DesktopExamAttemptCasCoordinator.Outcome.Conflict ->
                                    notice = "The cloud changed again. Both versions remain available for review."
                                is DesktopExamAttemptCasCoordinator.Outcome.QueuedForRetry ->
                                    notice = "The keep-local operation is saved and will need a retry."
                                DesktopExamAttemptCasCoordinator.Outcome.NoLocalAttempt ->
                                    notice = "No local attempt is available to keep."
                                DesktopExamAttemptCasCoordinator.Outcome.AlreadyInConflict ->
                                    notice = "Resolve the existing conflict before keeping the local copy."
                            }
                        } catch (failure: Exception) {
                            error = failure.message ?: "Could not resolve the exam conflict."
                        } finally { busy = false }
                    }
                }) { Text("Keep this device's copy") }
                Button(enabled = !busy && casCoordinator != null, onClick = {
                    val coordinator = casCoordinator ?: return@Button
                    busy = true
                    error = null
                    scope.launch {
                        try {
                            persistCurrent()
                            val kept = coordinator.keepCloudAfterConflict(learnerId, conflicted.attemptId)
                            if (!kept) {
                                notice = "The local attempt changed or the conflict is stale. Nothing was replaced."
                            } else {
                                selected = store.get(learnerId, conflicted.attemptId)
                                selected?.let { snapshot ->
                                    val json = JSONObject(snapshot.answersJson)
                                    answers = buildMap {
                                        val keys = json.keys()
                                        while (keys.hasNext()) { val key = keys.next(); put(key, json.optString(key)) }
                                    }
                                    remainingSeconds = snapshot.remainingSeconds
                                }
                                refreshAttempts()
                                notice = "Cloud version restored. Your previous local work is safely archived on this device."
                            }
                        } catch (failure: Exception) {
                            error = failure.message ?: "Could not keep the cloud version."
                        } finally { busy = false }
                    }
                }) { Text("Keep cloud version") }
            }
            if (archivedAttempts.isNotEmpty()) {
                Text("Recovered exam history", style = MaterialTheme.typography.titleMedium)
                Text("Archived answers stay untouched. Recovery creates a separate local attempt and does not replace the current cloud version.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.secondary)
                archivedAttempts.forEach { archive ->
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Archived local attempt", style = MaterialTheme.typography.bodyMedium)
                            Text("Cloud revision " + archive.cloudServerRevision, style = MaterialTheme.typography.bodySmall)
                        }
                        Button(enabled = !busy, onClick = {
                            busy = true; error = null
                            scope.launch {
                                try {
                                    val recovered = withContext(Dispatchers.IO) { store.restoreArchiveAsCopy(learnerId, archive.attemptId, archive.archiveId) }
                                    if (recovered == null) notice = "That archive is no longer available. No attempt was changed."
                                    else {
                                        refreshAttempts(); selected = recovered
                                        val json = JSONObject(recovered.answersJson)
                                        answers = buildMap { val keys = json.keys(); while (keys.hasNext()) { val key = keys.next(); put(key, json.optString(key)) } }
                                        remainingSeconds = recovered.remainingSeconds
                                        notice = "Archived work recovered as a separate local attempt. The cloud attempt was not changed."
                                    }
                                } catch (failure: Exception) { error = failure.message ?: "Could not recover the archived attempt." }
                                finally { busy = false }
                            }
                        }) { Text("Recover as separate attempt") }
                    }
                }
            }
            cloudAttempts.forEach { preview ->
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(preview.subject, style = MaterialTheme.typography.titleMedium)
                        Text("${preview.status} · cloud revision ${preview.serverRevision}",
                            style = MaterialTheme.typography.bodySmall)
                    }
                    Button(enabled = !busy && selected == null, onClick = {
                        busy = true
                        error = null
                        scope.launch {
                            try {
                                val restored = casCoordinator.restoreCloudAttempt(learnerId, preview.attemptId)
                                if (!restored) {
                                    notice = "A local copy already exists. It was not overwritten."
                                } else {
                                    refreshAttempts()
                                    selected = store.get(learnerId, preview.attemptId)
                                    answers = selected?.let { snapshot ->
                                        val json = JSONObject(snapshot.answersJson)
                                        buildMap {
                                            val keys = json.keys()
                                            while (keys.hasNext()) { val key = keys.next(); put(key, json.optString(key)) }
                                        }
                                    } ?: emptyMap()
                                    notice = "Cloud attempt restored to this device."
                                }
                            } catch (failure: Exception) {
                                error = failure.message ?: "Could not restore this cloud attempt."
                            } finally { busy = false }
                        }
                    }) { Text("Restore") }
                }
            }
        }
        if (api == null) {
            Text("Exam services are not configured for this Windows session.", color = MaterialTheme.colorScheme.error)
        } else if (selected == null) {
            Text("Choose a subject to generate a secured practice paper.")
            subjects.forEach { subject ->
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(subject.name, style = MaterialTheme.typography.titleMedium)
                        Text("5-question practice paper · medium difficulty", style = MaterialTheme.typography.bodySmall)
                    }
                    Button(
                        enabled = !busy,
                        onClick = {
                            busy = true
                            error = null
                            notice = null
                            scope.launch {
                                try {
                                    val generated = api.generate(
                                        learnerId = learnerId,
                                        subject = subject.name,
                                        subjectId = subject.id,
                                        questionCount = 5,
                                        difficulty = "medium",
                                    )
                                    val exam = generated.getJSONObject("exam")
                                    val questions = exam.getJSONArray("questions")
                                    val durationSeconds = exam.getInt("durationMinutes") * 60
                                    val now = System.currentTimeMillis()
                                    val attempt = DesktopExamAttempt(
                                        learnerId = learnerId,
                                        attemptId = UUID.randomUUID().toString(),
                                        subject = subject.name,
                                        paperJson = generated.toString(),
                                        questionsJson = questions.toString(),
                                        answersJson = "{}",
                                        remainingSeconds = durationSeconds,
                                        taking = true,
                                        startedAtEpochMillis = now,
                                        deadlineEpochMillis = now + durationSeconds * 1000L,
                                        currentQuestionIndex = 0,
                                        status = DesktopExamAttempt.Status.ACTIVE,
                                    )
                                    val saved = withContext(Dispatchers.IO) { store.save(attempt) }
                                    selected = saved
                                    answers = emptyMap()
                                    remainingSeconds = durationSeconds
                                    refreshAttempts()
                                    notice = "Paper secured locally. Your timer has started."
                                } catch (failure: Exception) {
                                    error = failure.message ?: "Could not start the exam."
                                } finally {
                                    busy = false
                                }
                            }
                        },
                    ) {
                        Text("Generate")
                    }
                }
                HorizontalDivider()
            }
        }

        if (selected == null && attempts.isNotEmpty()) {
            Text("Recover a saved attempt", style = MaterialTheme.typography.titleMedium)
            attempts.forEach { attempt ->
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(attempt.subject)
                        Text(
                            "${attempt.status.name.lowercase()} · revision ${attempt.revision}",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    Button(onClick = {
                        scope.launch {
                            runCatching {
                                val restored = withContext(Dispatchers.IO) {
                                    store.get(learnerId, attempt.attemptId)
                                } ?: throw IllegalStateException("Saved attempt was not found.")
                                selected = restored
                                answers = JSONObject(restored.answersJson).let { json ->
                                    buildMap {
                                        val keys = json.keys()
                                        while (keys.hasNext()) {
                                            val key = keys.next()
                                            put(key, json.optString(key))
                                        }
                                    }
                                }
                                remainingSeconds = if (restored.deadlineEpochMillis > 0L) {
                                    ((restored.deadlineEpochMillis - System.currentTimeMillis()) / 1000L)
                                        .toInt().coerceAtLeast(0)
                                } else restored.remainingSeconds
                                error = null
                            }.onFailure { error = it.message ?: "Could not recover the saved attempt." }
                        }
                    }) { Text("Resume / view") }
                }
            }
        }

        selected?.let { attempt ->
            val paper = runCatching { JSONObject(attempt.paperJson) }.getOrNull()
            val exam = paper?.optJSONObject("exam")
            val questions = runCatching { JSONArray(attempt.questionsJson) }.getOrNull()
            Text(exam?.optString("title")?.takeIf { it.isNotBlank() } ?: "${attempt.subject} examination",
                style = MaterialTheme.typography.titleLarge)
            Text(
                if (attempt.status == DesktopExamAttempt.Status.SUBMITTED) "Submitted · final report saved"
                else if (remainingSeconds > 0) "Time remaining: ${remainingSeconds / 60}:${(remainingSeconds % 60).toString().padStart(2, '0')}"
                else "Time expired · submit your saved answers",
                color = if (remainingSeconds == 0 && attempt.status == DesktopExamAttempt.Status.ACTIVE)
                    MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.secondary,
            )
            if (questions != null && attempt.status == DesktopExamAttempt.Status.ACTIVE) {
                for (index in 0 until questions.length()) {
                    val question = questions.optJSONObject(index) ?: continue
                    val questionId = question.optString("id")
                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Text(
                            "${index + 1}. ${question.optString("question")}",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text("${question.optInt("marks")} marks · ${question.optString("topic")}",
                            style = MaterialTheme.typography.bodySmall)
                        val options = question.optJSONArray("options")
                        if (question.optString("type") == "multiple_choice" && options != null) {
                            for (optionIndex in 0 until options.length()) {
                                val letter = ('A'.code + optionIndex).toChar()
                                Button(
                                    onClick = { answers = answers + (questionId to letter.toString()) },
                                    enabled = remainingSeconds > 0,
                                ) {
                                    Text("$letter. ${options.optString(optionIndex)}" +
                                        if (answers[questionId] == letter.toString()) "  ✓" else "")
                                }
                            }
                        } else {
                            OutlinedTextField(
                                value = answers[questionId].orEmpty(),
                                onValueChange = { value -> answers = answers + (questionId to value.take(12_000)) },
                                modifier = Modifier.fillMaxWidth(),
                                minLines = 2,
                                maxLines = 8,
                                enabled = remainingSeconds > 0,
                                label = { Text("Your answer") },
                            )
                        }
                    }
                    HorizontalDivider()
                }
                Button(
                    onClick = {
                        scope.launch {
                            busy = true
                            error = null
                            try {
                                val saved = persistCurrent() ?: throw IllegalStateException("No active attempt.")
                                val paperId = JSONObject(saved.paperJson).getString("paperId")
                                val subjectId = JSONObject(saved.paperJson).getString("subjectId")
                                val report = api!!.mark(
                                    learnerId = learnerId,
                                    subject = saved.subject,
                                    subjectId = subjectId,
                                    paperId = paperId,
                                    attemptId = saved.attemptId,
                                    answers = JSONObject(saved.answersJson),
                                    timeTakenSeconds = ((System.currentTimeMillis() - saved.startedAtEpochMillis) / 1000L)
                                        .toInt().coerceIn(0, 14_400),
                                )
                                val final = withContext(Dispatchers.IO) {
                                    store.save(
                                        saved.copy(
                                            status = DesktopExamAttempt.Status.SUBMITTED,
                                            taking = false,
                                            remainingSeconds = 0,
                                            reportJson = report.getJSONObject("report").toString(),
                                            updatedAtEpochMillis = System.currentTimeMillis(),
                                        ),
                                    )
                                }
                                selected = final
                                refreshAttempts()
                                notice = "Final report recorded successfully."
                            } catch (failure: Exception) {
                                error = failure.message ?: "Submission failed. Your saved answers remain on this device."
                            } finally {
                                busy = false
                            }
                        }
                    },
                    enabled = !busy && api != null,
                ) { if (busy) CircularProgressIndicator() else Text("Submit for marking") }
                Button(onClick = {
                    scope.launch {
                        runCatching { persistCurrent() }
                            .onSuccess { notice = "Answers saved on this device." }
                            .onFailure { error = it.message ?: "Could not save the attempt." }
                    }
                }, enabled = !busy) { Text("Save now") }
            }
            if (attempt.status == DesktopExamAttempt.Status.SUBMITTED) {
                val report = runCatching { JSONObject(attempt.reportJson.orEmpty()) }.getOrNull()
                if (report != null) {
                    Text(
                        "Result: ${report.optDouble("totalScore")} / ${report.optDouble("totalMaxMarks")} " +
                            "(${report.optDouble("percentage").toInt()}%)",
                        style = MaterialTheme.typography.titleLarge,
                    )
                    Text(report.optString("overallFeedback"))
                    val results = report.optJSONArray("results")
                    if (results != null) {
                        for (index in 0 until results.length()) {
                            val item = results.optJSONObject(index) ?: continue
                            Text(
                                "${item.optString("questionId")}: ${item.optDouble("score")} / ${item.optDouble("maxMarks")} · ${item.optString("feedback")}",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
            }
            Button(
                enabled = !busy,
                onClick = {
                    scope.launch {
                        busy = true
                        try {
                            val result = flushActiveExamBeforeBack(
                                current = latestSelected,
                                latestAnswers = latestAnswers,
                                persist = { snapshot ->
                                    val saved = withContext(Dispatchers.IO) { store.save(snapshot) }
                                    refreshAttempts()
                                    saved
                                },
                            )
                            when (result) {
                                ExamBackNavigationResult.Closed -> {
                                    selected = null
                                    answers = emptyMap()
                                    error = null
                                }
                                is ExamBackNavigationResult.PersistFailed -> {
                                    error = result.error.message
                                        ?: "Could not save your latest answers before leaving. Your exam remains open."
                                }
                            }
                        } finally {
                            busy = false
                        }
                    }
                },
            ) {
                Text("Back to Exam Simulation")
            }
        }
        notice?.let { Text(it, color = MaterialTheme.colorScheme.secondary) }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        if (busy && selected == null) CircularProgressIndicator()
    }
}
