package com.shadecode.student

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

private data class NativeSimQuestion(
    val id: String,
    val type: String,
    val prompt: String,
    val options: List<String>,
    val marks: Int,
    val topic: String,
    val raw: JSONObject,
)

@Composable
fun NativeExamSimulationEntryCard(subjects: List<NativeSubjectEntity>, onClick: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        onClick = onClick,
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Exam Simulation", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text("Generate a timed paper, answer it, and request Cortex marking.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(if (subjects.isEmpty()) "Choose subjects in Profile first" else "${subjects.size} available subjects", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
fun NativeExamSimulationScreen(
    padding: PaddingValues,
    session: NativeSession,
    api: NativeApi,
    subjects: List<NativeSubjectEntity>,
    onBack: () -> Unit,
    onBrowsePastPapers: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val scroll = rememberScrollState()
    var selectedSubject by remember(session.userId, subjects) { mutableStateOf(subjects.firstOrNull()?.name.orEmpty()) }
    var count by remember(session.userId) { mutableIntStateOf(10) }
    var difficulty by remember(session.userId) { mutableStateOf("medium") }
    var paper by remember(session.userId) { mutableStateOf<JSONObject?>(null) }
    var questions by remember(session.userId) { mutableStateOf<List<NativeSimQuestion>>(emptyList()) }
    var questionsJson by remember(session.userId) { mutableStateOf(JSONArray()) }
    var answers by remember(session.userId) { mutableStateOf<Map<String, String>>(emptyMap()) }
    var report by remember(session.userId) { mutableStateOf<JSONObject?>(null) }
    var secondsLeft by remember(session.userId) { mutableIntStateOf(0) }
    var deadlineMillis by remember(session.userId) { mutableLongStateOf(0L) }
    var taking by remember(session.userId) { mutableStateOf(false) }
    var busy by remember(session.userId) { mutableStateOf(false) }
    var error by remember(session.userId) { mutableStateOf<String?>(null) }
    var status by remember(session.userId) { mutableStateOf<String?>(null) }
    var attemptRestored by remember(session.userId) { mutableStateOf(false) }
    var attemptId by remember(session.userId) { mutableStateOf("") }
    var submissionPending by remember(session.userId) { mutableStateOf(false) }
    var currentQuestionIndex by remember(session.userId) { mutableIntStateOf(0) }
    var examHistory by remember(session.userId) { mutableStateOf<List<NativeExamHistoryEntity>>(emptyList()) }

    var casSyncing by remember(session.userId) { mutableStateOf(false) }
    var casSyncStatus by remember(session.userId) { mutableStateOf<String?>(null) }
    var casConflictPending by remember(session.userId) { mutableStateOf(false) }
    var casConflictResolving by remember(session.userId) { mutableStateOf(false) }

    var cloudAttempts by remember(session.userId) { mutableStateOf<List<NativeExamAttemptCasCoordinator.CloudAttemptPreview>>(emptyList()) }
    var cloudRestoreBusy by remember(session.userId) { mutableStateOf(false) }
    var cloudRestoreStatus by remember(session.userId) { mutableStateOf<String?>(null) }
    var conflictArchives by remember(session.userId) { mutableStateOf<List<NativeExamAttemptConflictArchiveEntity>>(emptyList()) }
    var recoveryCopies by remember(session.userId) { mutableStateOf<List<NativeExamAttemptRecoveryCopyEntity>>(emptyList()) }
    var recoveringArchiveId by remember(session.userId) { mutableStateOf<String?>(null) }
    var recoveryCopyStatus by remember(session.userId) { mutableStateOf<String?>(null) }
    var expandedRecoveryCopyId by remember(session.userId) { mutableStateOf<String?>(null) }
    var activatingRecoveryCopyId by remember(session.userId) { mutableStateOf<String?>(null) }

    fun applyCloudPayload(payload: JSONObject) {
        runCatching {
            val exam = JSONObject(payload.getString("paperJson"))
            val rawArray = JSONArray(payload.getString("questionsJson"))
            val parsed = mutableListOf<NativeSimQuestion>()
            for (i in 0 until rawArray.length()) {
                val q = rawArray.optJSONObject(i) ?: continue
                val id = q.optString("id")
                val prompt = q.optString("question")
                val marks = q.optInt("marks", 0)
                if (id.isBlank() || prompt.isBlank() || marks <= 0) continue
                val options = mutableListOf<String>()
                q.optJSONArray("options")?.let { array -> for (j in 0 until array.length()) options += array.optString(j) }
                parsed += NativeSimQuestion(id, q.optString("type", "short_answer"), prompt, options, marks, q.optString("topic"), q)
            }
            require(parsed.isNotEmpty()) { "The saved cloud paper contains no readable questions." }
            val answersObject = JSONObject(payload.optString("answersJson", "{}"))
            paper = exam
            questions = parsed
            questionsJson = rawArray
            answers = buildMap {
                val keys = answersObject.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    put(key, answersObject.optString(key))
                }
            }
            report = if (payload.isNull("reportJson")) null else runCatching { JSONObject(payload.getString("reportJson")) }.getOrNull()
            attemptId = payload.getString("attemptId")
            selectedSubject = payload.optString("subject")
            secondsLeft = payload.optInt("secondsLeft", 0).coerceAtLeast(0)
            taking = payload.optBoolean("taking", false) && secondsLeft > 0
            deadlineMillis = if (taking) payload.optLong("deadlineMillis", 0L).takeIf { it > System.currentTimeMillis() }
                ?: (System.currentTimeMillis() + secondsLeft * 1_000L) else 0L
            submissionPending = payload.optBoolean("submissionPending", false)
            currentQuestionIndex = payload.optInt("currentQuestionIndex", 0).coerceIn(0, parsed.lastIndex)
            status = "Cloud attempt restored to this device. Your answers are available offline."
        }.onFailure {
            cloudRestoreStatus = it.message ?: "Could not open the restored cloud attempt."
        }
    }

    fun syncExamAttemptNow() {
        if (casSyncing) return
        casSyncing = true
        scope.launch {
            try {
                val outcome = NativeExamAttemptCasCoordinator.syncCurrent(context, session, api)
                casSyncStatus = when (outcome) {
                    is NativeExamAttemptCasCoordinator.Outcome.Synced -> {
                        casConflictPending = false
                        if (outcome.followUpPending) "Your latest edits are saved locally. Another sync pass is needed."
                        else "Exam attempt synced securely (revision ${outcome.serverRevision})."
                    }
                    is NativeExamAttemptCasCoordinator.Outcome.Conflict -> {
                        casConflictPending = true
                        "This attempt changed on another device. Both versions are preserved until you resolve the conflict."
                    }
                    is NativeExamAttemptCasCoordinator.Outcome.QueuedForRetry -> {
                        casConflictPending = false
                        "Your choice is saved locally. The rebased operation will retry when connected."
                    }
                    is NativeExamAttemptCasCoordinator.Outcome.CloudOnly ->
                        "There are ${outcome.attemptIds.size} cloud attempt(s) available to restore from another device."
                    NativeExamAttemptCasCoordinator.Outcome.NoLocalAttempt ->
                        "No local exam attempt is waiting to sync."
                    NativeExamAttemptCasCoordinator.Outcome.AlreadyInConflict -> {
                        casConflictPending = true
                        "A saved sync conflict needs your review before another write can be sent."
                    }
                }
            } catch (e: Exception) {
                casSyncStatus = e.message?.let { "Sync is waiting for a connection: $it" }
                    ?: "Sync is waiting for a connection. Your local attempt is safe."
            } finally {
                casSyncing = false
            }
        }
    }

    // Restore an unfinished attempt before enabling autosave, so initial empty Compose state
    // cannot overwrite a saved attempt when Android recreates the activity.
    LaunchedEffect(session.userId) {
        val recoveryDb = NativeDatabase.get(context, session.userId)
        conflictArchives = recoveryDb.examAttemptConflictArchive().forAccount(session.userId)
        recoveryCopies = recoveryDb.examAttemptRecoveryCopies().forAccount(session.userId)
        val saved = NativeExamAttemptStore.read(context, session.userId)
        if (saved != null) {
            runCatching {
                val exam = JSONObject(saved.paperJson)
                val rawArray = JSONArray(saved.questionsJson)
                val parsed = mutableListOf<NativeSimQuestion>()
                for (i in 0 until rawArray.length()) {
                    val q = rawArray.optJSONObject(i) ?: continue
                    val id = q.optString("id")
                    val prompt = q.optString("question")
                    val marks = q.optInt("marks", 0)
                    if (id.isBlank() || prompt.isBlank() || marks <= 0) continue
                    val opts = mutableListOf<String>()
                    q.optJSONArray("options")?.let { a -> for (j in 0 until a.length()) opts += a.optString(j) }
                    parsed += NativeSimQuestion(id, q.optString("type", "short_answer"), prompt, opts, marks, q.optString("topic"), q)
                }
                if (parsed.isNotEmpty()) {
                    paper = exam
                    report = saved.reportJson?.let { JSONObject(it) }
                    attemptId = saved.attemptId
                    submissionPending = saved.submissionPending
                    questions = parsed
                    currentQuestionIndex = saved.currentQuestionIndex.coerceIn(0, parsed.lastIndex)
                    questionsJson = rawArray
                    answers = JSONObject(saved.answersJson).let { objectJson ->
                        buildMap { val keys = objectJson.keys(); while (keys.hasNext()) { val key = keys.next(); put(key, objectJson.optString(key)) } }
                    }
                    selectedSubject = saved.subject
                    val now = System.currentTimeMillis()
                    val restoredSeconds = if (saved.taking && saved.deadlineMillis > 0L) {
                        (((saved.deadlineMillis - now).coerceAtLeast(0L) + 999L) / 1000L).toInt()
                    } else {
                        saved.secondsLeft.coerceAtLeast(0)
                    }
                    secondsLeft = restoredSeconds
                    taking = saved.taking && restoredSeconds > 0
                    deadlineMillis = if (taking) {
                        if (saved.deadlineMillis > now) saved.deadlineMillis else now + restoredSeconds * 1000L
                    } else 0L
                    status = if (saved.submissionPending) {
                        "A submission was started earlier. Retry safely: Shadecode will reuse the same submission ID and prevent duplicate marking."
                    } else if (saved.taking && restoredSeconds == 0) {
                        "Time expired while the app was closed. Your answers are saved; submit when ready."
                    } else {
                        "Recovered your unfinished exam on this device."
                    }
                }
            }
        }
        examHistory = withContext(Dispatchers.IO) { NativeDatabase.get(context, session.userId).examHistory().recent() }
        attemptRestored = true
        if (saved != null) {
            syncExamAttemptNow()
        } else {
            runCatching {
                cloudAttempts = NativeExamAttemptCasCoordinator.listCloudSnapshots(session, api)
            }.onFailure {
                cloudRestoreStatus = "Cloud restore is unavailable until exam sync is configured."
            }
        }
    }

    // Retry the durable CAS operation when Android reports a network return.
    DisposableEffect(session.userId) {
        val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                scope.launch {
                    delay(750L)
                    if (attemptRestored) syncExamAttemptNow()
                }
            }
        }
        runCatching { connectivity.registerDefaultNetworkCallback(callback) }
        onDispose { runCatching { connectivity.unregisterNetworkCallback(callback) } }
    }

    LaunchedEffect(session.userId, report) {
        if (report != null) {
            examHistory = withContext(Dispatchers.IO) {
                NativeDatabase.get(context, session.userId).examHistory().recent()
            }
        }
    }

    LaunchedEffect(session.userId, paper, questions, answers, selectedSubject, secondsLeft, taking, deadlineMillis, report, attemptRestored, attemptId, submissionPending, currentQuestionIndex) {
        if (!attemptRestored) return@LaunchedEffect
        if (paper == null) {
            NativeExamAttemptStore.clear(context, session.userId)
        } else if (questions.isNotEmpty()) {
            NativeExamAttemptStore.write(
                context = context,
                userId = session.userId,
                attemptId = attemptId,
                subject = selectedSubject,
                paperJson = paper.toString(),
                questionsJson = questionsJson.toString(),
                answersJson = JSONObject().apply { answers.forEach { (id, answer) -> put(id, answer) } }.toString(),
                secondsLeft = secondsLeft,
                taking = taking,
                deadlineMillis = deadlineMillis,
                submissionPending = submissionPending,
                currentQuestionIndex = currentQuestionIndex,
                reportJson = report?.toString(),
            )
        }
    }

    LaunchedEffect(taking, deadlineMillis) {
        if (taking) {
            if (deadlineMillis <= 0L && secondsLeft > 0) {
                deadlineMillis = System.currentTimeMillis() + secondsLeft * 1000L
            }
            while (taking && deadlineMillis > 0L) {
                val remaining = (((deadlineMillis - System.currentTimeMillis()).coerceAtLeast(0L) + 999L) / 1000L).toInt()
                secondsLeft = remaining
                if (remaining <= 0) {
                    taking = false
                    deadlineMillis = 0L
                    status = "Time is up. Your answers are saved on this device. Submit when ready."
                    break
                }
                delay(1000L)
            }
        }
    }

    fun generate() {
        busy = true
        error = null
        status = null
        scope.launch {
            try {
                val response = withContext(Dispatchers.IO) { api.generateNativeExam(session, selectedSubject, subjects.firstOrNull { it.name == selectedSubject }?.id, count, difficulty) }
                val exam = response.optJSONObject("exam") ?: throw IllegalStateException("Cortex returned an invalid paper.")
                val securedPaperId = response.optString("paperId")
                if (securedPaperId.isBlank()) throw IllegalStateException("The paper could not be secured. Nothing was started.")
                exam.put("_paperId", securedPaperId)
                val array = exam.optJSONArray("questions") ?: throw IllegalStateException("The generated paper contains no questions.")
                val parsed = mutableListOf<NativeSimQuestion>()
                val rawArray = JSONArray()
                for (i in 0 until array.length()) {
                    val q = array.optJSONObject(i) ?: continue
                    val id = q.optString("id")
                    val prompt = q.optString("question")
                    val marks = q.optInt("marks", 0)
                    if (id.isBlank() || prompt.isBlank() || marks <= 0) continue
                    val opts = mutableListOf<String>()
                    q.optJSONArray("options")?.let { a -> for (j in 0 until a.length()) opts += a.optString(j) }
                    parsed += NativeSimQuestion(id, q.optString("type", "short_answer"), prompt, opts, marks, q.optString("topic"), q)
                    rawArray.put(q)
                }
                if (parsed.isEmpty()) throw IllegalStateException("No valid questions were returned. Nothing was started.")
                paper = exam
                attemptId = java.util.UUID.randomUUID().toString()
                submissionPending = false
                questions = parsed
                currentQuestionIndex = 0
                questionsJson = rawArray
                answers = emptyMap()
                report = null
                val durationSeconds = exam.optInt("durationMinutes", 30).coerceIn(1, 180) * 60
                secondsLeft = durationSeconds
                deadlineMillis = System.currentTimeMillis() + durationSeconds * 1000L
                taking = true
                status = if (response.optString("generationMode") == "deterministic_fallback") "Cortex AI was unavailable. A deterministic practice paper was built; your answers stay on this screen until you submit." else "Paper ready. Your answers stay on this screen until you submit."
            } catch (e: Exception) {
                error = e.message ?: "Could not generate the paper."
            } finally {
                busy = false
            }
        }
    }

    fun submit() {
        if (busy || questions.isEmpty() || report != null) return
        busy = true
        error = null
        taking = false
        deadlineMillis = 0L
        submissionPending = true
        scope.launch {
            try {
                val answerObject = JSONObject()
                answers.forEach { (id, value) -> answerObject.put(id, value) }
                // Commit the exact payload and stable attempt identity before network I/O.
                withContext(Dispatchers.IO) {
                    NativeExamAttemptStore.write(
                        context = context,
                        userId = session.userId,
                        attemptId = attemptId,
                        subject = selectedSubject,
                        paperJson = paper?.toString().orEmpty(),
                        questionsJson = questionsJson.toString(),
                        answersJson = answerObject.toString(),
                        secondsLeft = secondsLeft,
                        taking = false,
                        deadlineMillis = 0L,
                        submissionPending = true,
                        currentQuestionIndex = currentQuestionIndex,
                    )
                }
                val response = withContext(Dispatchers.IO) {
                    api.markNativeExam(session, selectedSubject, subjects.firstOrNull { it.name == selectedSubject }?.id, paper?.optString("_paperId").orEmpty(), answerObject, attemptId, (paper?.optInt("durationMinutes", 30)?.times(60) ?: 0) - secondsLeft)
                }
                val completedReport = response.optJSONObject("report") ?: throw IllegalStateException("The marking service returned no report.")
                withContext(Dispatchers.IO) {
                    NativeExamAttemptStore.write(
                        context = context,
                        userId = session.userId,
                        attemptId = attemptId,
                        subject = selectedSubject,
                        paperJson = paper?.toString().orEmpty(),
                        questionsJson = questionsJson.toString(),
                        answersJson = answerObject.toString(),
                        secondsLeft = secondsLeft,
                        taking = false,
                        deadlineMillis = 0L,
                        submissionPending = false,
                        currentQuestionIndex = currentQuestionIndex,
                        reportJson = completedReport.toString(),
                    )
                }
                report = completedReport
                submissionPending = false
                status = if (response.optBoolean("evidenceRecorded")) "Attempt securely recorded. Cortex has updated your exam history and eligible topic mastery evidence." else "Marking report received. Cortex confirmed this attempt was already recorded."
            } catch (e: Exception) {
                // Keep the same ID and exact answers. A retry replays the server result
                // if the first request completed but its response was lost.
                submissionPending = true
                status = "Submission not yet confirmed. Your answers and submission ID are saved. Retry safely when connected."
                error = e.message ?: "Marking failed. Your saved submission can be retried."
            } finally {
                busy = false
            }
        }
    }

    Column(
        Modifier.fillMaxSize().padding(padding).verticalScroll(scroll).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.weight(1f)) {
                Text("Exam Simulation", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text("Native timed exam workspace", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            TextButton(onClick = onBack) { Text("Back") }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
            OutlinedButton(onClick = { syncExamAttemptNow() }, enabled = !casSyncing) {
                Text(if (casSyncing) "Syncing…" else "Sync attempt")
            }
            casSyncStatus?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f)) }
        }

        if (conflictArchives.isNotEmpty() || recoveryCopies.isNotEmpty()) {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Exam recovery", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Text(
                        "Archived answers are kept separately from the active cloud attempt. Recovering creates a new local copy; it does not replace or sync over the active attempt.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    conflictArchives.forEach { archive ->
                        val archivedSubject = runCatching { JSONObject(archive.localAttemptJson).optString("subject", "Exam") }.getOrDefault("Exam")
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(archivedSubject, fontWeight = FontWeight.Medium)
                                Text("Archived " + java.text.DateFormat.getDateTimeInstance().format(java.util.Date(archive.archivedAt)), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            OutlinedButton(
                                onClick = {
                                    recoveringArchiveId = archive.archiveId
                                    scope.launch {
                                        try {
                                            val recovered = NativeExamAttemptCasCoordinator.recoverArchiveAsCopy(context, session, archive.archiveId)
                                            recoveryCopyStatus = if (recovered != null) {
                                                recoveryCopies = NativeDatabase.get(context, session.userId).examAttemptRecoveryCopies().forAccount(session.userId)
                                                "A separate local recovery copy was created. The active cloud attempt was not changed."
                                            } else {
                                                "This archive is no longer available."
                                            }
                                        } catch (e: Exception) {
                                            recoveryCopyStatus = e.message ?: "Could not create the recovery copy."
                                        } finally {
                                            recoveringArchiveId = null
                                        }
                                    }
                                },
                                enabled = recoveringArchiveId == null,
                            ) { Text(if (recoveringArchiveId == archive.archiveId) "Copying…" else "Recover as copy") }
                        }
                    }
                    if (recoveryCopies.isNotEmpty()) {
                        Text("Saved recovery copies: " + recoveryCopies.size, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                        recoveryCopies.take(5).forEach { copy ->
                            val recoveredPayload = runCatching { JSONObject(copy.payloadJson) }.getOrNull()
                            val recoveredSubject = recoveredPayload?.optString("subject", "Exam") ?: "Exam"
                            val expanded = expandedRecoveryCopyId == copy.recoveryId
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text("$recoveredSubject · local copy " + copy.recoveredAttemptId.take(8), style = MaterialTheme.typography.bodySmall)
                                    if (expanded && recoveredPayload != null) {
                                        val recoveredQuestions = runCatching { JSONArray(recoveredPayload.optString("questionsJson", "[]")).length() }.getOrDefault(0)
                                        val recoveredAnswers = runCatching {
                                            val answerObject = JSONObject(recoveredPayload.optString("answersJson", "{}"))
                                            var countAnswered = 0
                                            val answerKeys = answerObject.keys()
                                            while (answerKeys.hasNext()) {
                                                if (answerObject.optString(answerKeys.next()).isNotBlank()) countAnswered++
                                            }
                                            countAnswered
                                        }.getOrDefault(0)
                                        Text(
                                            "$recoveredAnswers of $recoveredQuestions questions answered · " +
                                                (if (recoveredPayload.optString("status") == "submitted") "Submitted snapshot" else "Saved working copy"),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                        Text(
                                            "Saved " + java.text.DateFormat.getDateTimeInstance().format(java.util.Date(copy.recoveredAt)) +
                                                " · " + recoveredPayload.optInt("secondsLeft", 0).coerceAtLeast(0) / 60 + " min remaining",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    } else if (expanded) {
                                        Text("This saved copy could not be read.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                                    }
                                }
                                Column(horizontalAlignment = androidx.compose.ui.Alignment.End) {
                                    TextButton(onClick = {
                                        expandedRecoveryCopyId = if (expanded) null else copy.recoveryId
                                    }) { Text(if (expanded) "Hide details" else "Review") }
                                    TextButton(
                                        onClick = {
                                            activatingRecoveryCopyId = copy.recoveryId
                                            scope.launch {
                                                try {
                                                    val activated = NativeExamAttemptCasCoordinator.activateRecoveryCopyIfAbsent(
                                                        context,
                                                        session,
                                                        copy.recoveryId,
                                                    )
                                                    if (activated) {
                                                        applyCloudPayload(recoveredPayload ?: JSONObject())
                                                        attemptRestored = true
                                                        status = "Recovered exam copy opened locally. The original active cloud attempt was not overwritten, and this copy has not been synced."
                                                        recoveryCopyStatus = "Recovery copy opened. Sync it only when you choose to."
                                                    } else {
                                                        recoveryCopyStatus = "An exam attempt is already active. Finish or submit it before opening a recovery copy."
                                                    }
                                                } catch (e: Exception) {
                                                    recoveryCopyStatus = e.message ?: "Could not open the recovery copy."
                                                } finally {
                                                    activatingRecoveryCopyId = null
                                                }
                                            }
                                        },
                                        enabled = attemptId.isBlank() && activatingRecoveryCopyId == null && recoveredPayload != null,
                                    ) {
                                        Text(
                                            when {
                                                activatingRecoveryCopyId == copy.recoveryId -> "Opening…"
                                                attemptId.isNotBlank() -> "Finish current exam first"
                                                else -> "Open copy"
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }
                    recoveryCopyStatus?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }
        }

        if (casConflictPending) {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Exam sync conflict", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Text("Your local answers and the other device's cloud snapshot are both saved. Keeping this device's version creates a new revisioned operation. A submitted cloud attempt cannot be reopened.", style = MaterialTheme.typography.bodySmall)
                    Button(
                        onClick = {
                            casConflictResolving = true
                            scope.launch {
                                try {
                                    val outcome = NativeExamAttemptCasCoordinator.keepLocalAfterConflict(context, session, api)
                                    casConflictPending = outcome is NativeExamAttemptCasCoordinator.Outcome.Conflict ||
                                        outcome is NativeExamAttemptCasCoordinator.Outcome.AlreadyInConflict
                                    casSyncStatus = when (outcome) {
                                        is NativeExamAttemptCasCoordinator.Outcome.Synced -> "Local version rebased and synced at revision ${outcome.serverRevision}."
                                        is NativeExamAttemptCasCoordinator.Outcome.Conflict -> "A newer cloud change arrived. The new conflict is preserved for review."
                                        is NativeExamAttemptCasCoordinator.Outcome.QueuedForRetry -> "Your local version is safely rebased and queued. Sync will retry when connected."
                                        else -> "The local version could not be synced yet."
                                    }
                                } catch (e: Exception) {
                                    // A thrown error means rebase did not complete; keep the conflict visible.
                                    casConflictPending = true
                                    casSyncStatus = e.message ?: "Could not resolve the conflict yet."
                                } finally {
                                    casConflictResolving = false
                                }
                            }
                        },
                        enabled = !casConflictResolving && !casSyncing,
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text(if (casConflictResolving) "Resolving…" else "Keep this device's version") }
                    OutlinedButton(
                        onClick = {
                            casConflictResolving = true
                            scope.launch {
                                try {
                                    val kept = NativeExamAttemptCasCoordinator.keepCloudAfterConflict(context, session, attemptId)
                                    if (kept) {
                                        val active = NativeDatabase.get(context, session.userId).examAttempts().get(session.userId)
                                        if (active != null) {
                                            applyCloudPayload(
                                                JSONObject()
                                                    .put("attemptId", active.attemptId)
                                                    .put("subject", active.subject)
                                                    .put("paperJson", active.paperJson)
                                                    .put("questionsJson", active.questionsJson)
                                                    .put("answersJson", active.answersJson)
                                                    .put("secondsLeft", active.secondsLeft)
                                                    .put("taking", active.taking)
                                                    .put("deadlineMillis", active.deadlineMillis)
                                                    .put("submissionPending", active.submissionPending)
                                                    .put("currentQuestionIndex", active.currentQuestionIndex)
                                                    .put("reportJson", active.reportJson ?: JSONObject.NULL),
                                            )
                                        }
                                        casConflictPending = false
                                        val recoveryDb = NativeDatabase.get(context, session.userId)
                                        conflictArchives = recoveryDb.examAttemptConflictArchive().forAccount(session.userId)
                                        recoveryCopies = recoveryDb.examAttemptRecoveryCopies().forAccount(session.userId)
                                        casSyncStatus = "Cloud version is now active. This device's previous answers are safely archived on this device."
                                    } else {
                                        casConflictPending = true
                                        casSyncStatus = "The conflict changed or its cloud snapshot is incomplete. Both versions remain untouched."
                                    }
                                } catch (e: Exception) {
                                    casConflictPending = true
                                    casSyncStatus = e.message ?: "Could not keep the cloud version. Your local attempt remains safe."
                                } finally {
                                    casConflictResolving = false
                                }
                            }
                        },
                        enabled = !casConflictResolving && !casSyncing,
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text(if (casConflictResolving) "Resolving…" else "Keep cloud version (archive local answers)") }
                }
            }
        }

        if (paper == null) {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Set up your paper", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Text("Use the existing past-paper library first. Cortex-generated questions are optional and may fail while the AI service is unavailable.")
                    OutlinedButton(onClick = onBrowsePastPapers, modifier = Modifier.fillMaxWidth()) {
                        Text("Start with a real past paper")
                    }
                    Text("Past papers use published exam questions. Choose the matching subject, board, level and year in Exam Hub.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    Text("Subject", fontWeight = FontWeight.Medium)
                    subjects.forEach { item ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(item.name, modifier = Modifier.weight(1f).padding(vertical = 8.dp))
                            RadioButton(selected = selectedSubject == item.name, onClick = { selectedSubject = item.name })
                        }
                    }
                    Text("Question count")
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(5, 10, 15, 20).forEach { n ->
                            FilterChip(selected = count == n, onClick = { count = n }, label = { Text("$n") })
                        }
                    }
                    Text("Difficulty")
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("easy", "medium", "hard").forEach { d ->
                            FilterChip(selected = difficulty == d, onClick = { difficulty = d }, label = { Text(d.replaceFirstChar { it.uppercase() }) })
                        }
                    }
                    Button(onClick = { generate() }, enabled = !busy && selectedSubject.isNotBlank() && subjects.isNotEmpty(), modifier = Modifier.fillMaxWidth()) {
                        Text(if (busy) "Generating verified paper…" else "Generate paper")
                    }
                }
            }
            if (cloudAttempts.isNotEmpty()) {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Attempts from your other devices", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Text("Choose an attempt to restore. Shadecode will not replace an existing local attempt.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                        cloudAttempts.forEach { cloud ->
                            Row(Modifier.fillMaxWidth(), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(cloud.subject.ifBlank { "Exam attempt" }, fontWeight = FontWeight.Medium)
                                    Text("${cloud.status} · cloud revision ${cloud.serverRevision}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                TextButton(
                                    enabled = !cloudRestoreBusy,
                                    onClick = {
                                        cloudRestoreBusy = true
                                        cloudRestoreStatus = null
                                        scope.launch {
                                            try {
                                                val rows = withContext(Dispatchers.IO) { api.loadMyExamAttemptSnapshots(session) }
                                                val row = (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
                                                    .firstOrNull { it.optString("attempt_id") == cloud.attemptId }
                                                    ?: error("That cloud attempt is no longer available.")
                                                val inserted = NativeExamAttemptCasCoordinator.restoreCloudSnapshot(context, session, row)
                                                if (!inserted) error("A local attempt already exists. It was left unchanged.")
                                                applyCloudPayload(row.getJSONObject("payload"))
                                                cloudAttempts = cloudAttempts.filterNot { it.attemptId == cloud.attemptId }
                                                cloudRestoreStatus = "Restored successfully. Your attempt is now saved on this device."
                                            } catch (e: Exception) {
                                                cloudRestoreStatus = e.message ?: "Cloud restore failed."
                                            } finally {
                                                cloudRestoreBusy = false
                                            }
                                        }
                                    },
                                ) { Text("Restore") }
                            }
                        }
                    }
                }
            }
            cloudRestoreStatus?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
        } else {
            val currentReport = report
            if (currentReport == null) {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Text(paper?.optString("title")?.ifBlank { "$selectedSubject practice paper" } ?: "$selectedSubject practice paper", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Text("${questions.size} questions · ${questions.sumOf { it.marks }} marks", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("Time remaining: ${secondsLeft / 60}:${(secondsLeft % 60).toString().padStart(2, '0')}", style = MaterialTheme.typography.titleMedium, color = if (secondsLeft < 60) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                        if (secondsLeft == 0) Text("Time is up. Submit to request marking; your answers remain available.", color = MaterialTheme.colorScheme.error)
                    }
                }
                val safeQuestionIndex = currentQuestionIndex.coerceIn(0, questions.lastIndex)
                val q = questions[safeQuestionIndex]
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Question ${safeQuestionIndex + 1} of ${questions.size} · ${q.marks} mark${if (q.marks == 1) "" else "s"}", fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                        Text(q.prompt, style = MaterialTheme.typography.bodyLarge)
                        ShadecodeSpeechSynthesisControls(
                            text = buildList {
                                add(q.prompt)
                                if (q.topic.isNotBlank()) add("Topic: ${q.topic}")
                                addAll(q.options)
                            }.joinToString(". "),
                            session = session,
                            api = api,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                        if (q.topic.isNotBlank()) Text(q.topic, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (q.type == "multiple_choice" && q.options.isNotEmpty()) {
                            q.options.forEach { option ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Start) {
                                    RadioButton(selected = answers[q.id] == option, onClick = { answers = answers + (q.id to option) }, enabled = taking)
                                    Text(option, modifier = Modifier.weight(1f).padding(top = 12.dp))
                                }
                            }
                        } else {
                            OutlinedTextField(
                                value = answers[q.id].orEmpty(),
                                onValueChange = { answers = answers + (q.id to it) },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("Your answer") },
                                minLines = 2,
                                enabled = taking,
                            )
                        }
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = { currentQuestionIndex = (safeQuestionIndex - 1).coerceAtLeast(0) },
                        enabled = safeQuestionIndex > 0,
                        modifier = Modifier.weight(1f),
                    ) { Text("Previous") }
                    OutlinedButton(
                        onClick = { currentQuestionIndex = (safeQuestionIndex + 1).coerceAtMost(questions.lastIndex) },
                        enabled = safeQuestionIndex < questions.lastIndex,
                        modifier = Modifier.weight(1f),
                    ) { Text("Next") }
                }
                Text(
                    "${answers.values.count { it.isNotBlank() }} of ${questions.size} questions answered",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
                Button(onClick = { submit() }, enabled = !busy && questions.isNotEmpty() && report == null, modifier = Modifier.fillMaxWidth()) {
                    Text(if (busy) "Marking…" else if (submissionPending) "Retry safe submission" else "Submit for marking")
                }
            } else {
                val percentage = currentReport.optDouble("percentage", 0.0).toInt()
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Results", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                        Text("$percentage%", style = MaterialTheme.typography.displayMedium, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                        Text("${currentReport.optDouble("totalScore", 0.0)} / ${currentReport.optDouble("totalMaxMarks", 0.0)} marks")
                        Text(currentReport.optString("overallFeedback", "Review your answers and recommendations."))
                        val weak = currentReport.optJSONArray("weakTopics")
                        if (weak != null && weak.length() > 0) Text("Review next: " + (0 until weak.length()).joinToString(", ") { weak.optString(it) })
                    }
                }
                val results = currentReport.optJSONArray("results")
                if (results != null) for (i in 0 until results.length()) {
                    val item = results.optJSONObject(i) ?: continue
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Question ${i + 1}: ${item.optDouble("score", 0.0)} / ${item.optDouble("maxMarks", 0.0)}", fontWeight = FontWeight.SemiBold)
                            Text(item.optString("feedback"), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                Button(onClick = { paper = null; questions = emptyList(); report = null; attemptId = ""; submissionPending = false; currentQuestionIndex = 0; taking = false; deadlineMillis = 0L; answers = emptyMap(); status = null; error = null }, modifier = Modifier.fillMaxWidth()) { Text("Start another exam") }
            }
        }
        if (examHistory.isNotEmpty()) {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Recent exam history", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    examHistory.forEach { item ->
                        val result = JSONObject(item.reportJson)
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(item.subject, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                Text("${result.optDouble("percentage", 0.0).toInt()}%", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                            }
                            Text(
                                java.text.DateFormat.getDateTimeInstance().format(java.util.Date(item.completedAt)) +
                                    " · ${result.optDouble("totalScore", 0.0)} / ${result.optDouble("totalMaxMarks", 0.0)} marks",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (item != examHistory.last()) HorizontalDivider()
                    }
                }
            }
        }
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium) }
        status?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
    }
}
