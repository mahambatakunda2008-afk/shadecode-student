package com.shadecode.student

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun NativeExamHubEntryCard(subjects: List<NativeSubjectEntity>, onClick: () -> Unit) {
    Card(Modifier.fillMaxWidth().clickable(onClick=onClick), shape=MaterialTheme.shapes.large, colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(18.dp), verticalArrangement=Arrangement.spacedBy(6.dp)) {
            Text("Exam Hub", style=MaterialTheme.typography.titleLarge, fontWeight=FontWeight.Bold)
            Text("Browse past papers by board, subject, level, session and year.", color=MaterialTheme.colorScheme.onSurfaceVariant)
            Text("${subjects.size} selected subjects · personalized catalog", color=MaterialTheme.colorScheme.primary, style=MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
fun NativeExamHubScreen(padding: PaddingValues, session: NativeSession, api: NativeApi, subjects: List<NativeSubjectEntity>, onBack: () -> Unit) {
    val context=LocalContext.current
    val scope= rememberCoroutineScope()
    var syllabi by remember(session.userId,subjects) { mutableStateOf<List<NativeExamSyllabus>>(emptyList()) }
    var facets by remember { mutableStateOf<NativeExamFacets?>(null) }
    var papers by remember { mutableStateOf<List<NativeExamPaper>>(emptyList()) }
    var syllabus by remember { mutableStateOf<NativeExamSyllabus?>(null) }
    var syllabusQuery by remember { mutableStateOf("") }
    var level by remember { mutableStateOf<String?>(null) }
    var examSession by remember { mutableStateOf<String?>(null) }
    var year by remember { mutableStateOf<Int?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<String?>(null) }
    var openingPaperId by remember { mutableStateOf<String?>(null) }
    var downloadingPaperId by remember { mutableStateOf<String?>(null) }
    var showDataBudgetWarning by remember { mutableStateOf(false) }
    var dataBudgetWarningText by remember { mutableStateOf("") }
    var pendingDataBudgetAction by remember { mutableStateOf<(() -> Unit)?>(null) }
    var offlinePapers by remember(session.userId) { mutableStateOf(NativeOfflinePaperStore.list(context, session.userId)) }
    var offlineQuery by remember(session.userId) { mutableStateOf("") }
    var offlineKindFilter by remember(session.userId) { mutableStateOf("All") }
    var paperPendingDeletion by remember(session.userId) { mutableStateOf<NativeOfflinePaperStore.SavedPaper?>(null) }
    var activeAttempt by remember(session.userId) { mutableStateOf<NativeExamPaper?>(null) }
    var attemptNotes by remember(session.userId) { mutableStateOf("") }
    var attemptSeconds by remember(session.userId) { mutableIntStateOf(3600) }
    var attemptDurationMinutes by remember(session.userId) { mutableIntStateOf(60) }
    var attemptRunning by remember(session.userId) { mutableStateOf(false) }
    var attemptDeadlineMillis by remember(session.userId) { mutableLongStateOf(0L) }
    var attemptFinished by remember(session.userId) { mutableStateOf(false) }
    var activitySyncPending by remember(session.userId) { mutableStateOf(false) }
    var showRestartAttemptConfirm by remember(session.userId) { mutableStateOf(false) }
    var showStarterPackPrompt by remember(session.userId) { mutableStateOf(false) }
    var starterPackBusy by remember(session.userId) { mutableStateOf(false) }
    val attemptPrefs = remember(session.userId) { context.getSharedPreferences("past_paper_attempts_v1", android.content.Context.MODE_PRIVATE) }
    var viewerPaper by remember(session.userId) { mutableStateOf<NativeOfflinePaperStore.SavedPaper?>(null) }
    fun load(block:suspend ()->Unit) { loading=true; error=null; scope.launch { try { block() } catch(e:Exception) { error=e.message ?: "Could not load papers." } finally { loading=false } } }
    fun runWithDataBudgetWarning(action: () -> Unit) {
        scope.launch {
            val snapshot = withContext(Dispatchers.IO) { NativeDataUsageTracker.sample(context) }
            when {
                !snapshot.supported -> error = "Android cannot measure this app data use reliably, so optional paper downloads are paused. Essential sync still works."
                snapshot.budgetReached -> error = "Your daily data budget has been reached. Try again after the daily reset."
                snapshot.warningReached -> {
                    dataBudgetWarningText = "You have used " + snapshot.usagePercent + "% of today's data budget (" + String.format(java.util.Locale.ROOT, "%.1f MB", snapshot.remainingBytes / (1024.0 * 1024.0)) + " remaining). Continue with this optional paper download?"
                    pendingDataBudgetAction = action
                    showDataBudgetWarning = true
                }
                else -> action()
            }
        }
    }
    suspend fun openNativePaper(paper: NativeExamPaper, subjectName: String, boardName: String) {
        openingPaperId = paper.id
        error = null
        try {
            val saved = withContext(Dispatchers.IO) {
                NativeOfflinePaperStore.find(context, session.userId, paper.id)
                    ?: run {
                        val signedUrl = api.createSignedExamPaperUrl(session, paper.id)
                        NativeOfflinePaperStore.download(context, session.userId, paper, subjectName, boardName, signedUrl, explicitlyApproved = true)
                    }
            }
            offlinePapers = withContext(Dispatchers.IO) { NativeOfflinePaperStore.list(context, session.userId) }
            viewerPaper = saved
        } catch (e: Exception) {
            error = e.message ?: "Could not open this paper. Check your connection and try again."
        } finally {
            openingPaperId = null
        }
    }
    fun syncPaperActivity(paper: NativeExamPaper, durationSeconds: Int) {
        scope.launch {
            val key = "${session.userId}:${paper.id}"
            val eventKey = "event_id_$key"
            val eventId = attemptPrefs.getString(eventKey, null) ?: java.util.UUID.randomUUID().toString().also {
                attemptPrefs.edit().putString(eventKey, it).commit()
            }
            try {
                withContext(Dispatchers.IO) {
                    api.recordPastPaperActivity(session, paper.id, eventId, durationSeconds.coerceIn(0, 14_400))
                }
                attemptPrefs.edit().remove("pending_$eventId").putBoolean("synced_$eventId", true).apply()
                activitySyncPending = attemptPrefs.all.keys.any { it.startsWith("pending_") }
                status = "Practice activity synced to Cortex. No score or mastery was inferred."
            } catch (_: Exception) {
                attemptPrefs.edit().putString("pending_$eventId", "${paper.id}|${durationSeconds.coerceIn(0, 14_400)}").apply()
                activitySyncPending = true
                status = "Attempt saved on this device. Cortex will sync when a connection is available."
            }
        }
    }
    fun beginAttempt(paper: NativeExamPaper) {
        activeAttempt = paper
        val key = "${session.userId}:${paper.id}"
        attemptNotes = attemptPrefs.getString("notes_$key", "").orEmpty()
        val savedSecondsKey = "seconds_$key"
        attemptDurationMinutes = attemptPrefs.getInt("duration_$key", attemptDurationMinutes).coerceIn(15, 240)
        val storedSeconds = attemptPrefs.getInt(savedSecondsKey, attemptDurationMinutes * 60).coerceAtLeast(0)
        val storedRunning = attemptPrefs.getBoolean("running_$key", false)
        val storedDeadline = attemptPrefs.getLong("deadline_$key", 0L)
        attemptFinished = attemptPrefs.getBoolean("finished_$key", false)
        val now = System.currentTimeMillis()
        attemptSeconds = if (storedRunning && storedDeadline > 0L) (((storedDeadline - now).coerceAtLeast(0L) + 999L) / 1000L).toInt() else storedSeconds
        attemptDeadlineMillis = if (storedRunning && storedDeadline > now && !attemptFinished) storedDeadline else 0L
        attemptRunning = storedRunning && attemptDeadlineMillis > now && attemptSeconds > 0 && !attemptFinished
        if (storedRunning && attemptSeconds == 0 && !attemptFinished) {
            attemptFinished = true
            syncPaperActivity(paper, (attemptDurationMinutes * 60 - attemptSeconds).coerceAtLeast(0))
            status = "Time expired while the app was closed. Your saved notes are still available."
        } else status = "Attempt restored. Timer and notes are saved on this device."
    }
    LaunchedEffect(session.userId) {
        offlinePapers = withContext(Dispatchers.IO) { NativeOfflinePaperStore.importBundled(context, session.userId) }
        val pending = attemptPrefs.all.filterKeys { it.startsWith("pending_") }
        activitySyncPending = pending.isNotEmpty()
        for ((pendingKey, raw) in pending) {
            val eventId = pendingKey.removePrefix("pending_")
            val payload = raw as? String ?: continue
            val paperId = payload.substringBefore("|")
            val duration = payload.substringAfter("|", "0").toIntOrNull() ?: 0
            try {
                withContext(Dispatchers.IO) {
                    api.recordPastPaperActivity(session, paperId, eventId, duration.coerceIn(0, 14_400))
                }
                attemptPrefs.edit().remove(pendingKey).putBoolean("synced_$eventId", true).apply()
                activitySyncPending = attemptPrefs.all.keys.any { it.startsWith("pending_") }
            } catch (_: Exception) {
                break
            }
        }
    }
    LaunchedEffect(activeAttempt?.id, attemptNotes, attemptSeconds, attemptFinished, attemptRunning, attemptDeadlineMillis, attemptDurationMinutes) {
        val active = activeAttempt ?: return@LaunchedEffect
        val key = "${session.userId}:${active.id}"
        attemptPrefs.edit().putString("notes_$key", attemptNotes).putInt("seconds_$key", attemptSeconds)
            .putInt("duration_$key", attemptDurationMinutes).putBoolean("finished_$key", attemptFinished)
            .putBoolean("running_$key", attemptRunning && !attemptFinished)
            .putLong("deadline_$key", if (attemptRunning && !attemptFinished) attemptDeadlineMillis else 0L).apply()
    }
    LaunchedEffect(activeAttempt?.id, attemptRunning, attemptFinished, attemptDeadlineMillis) {
        while (attemptRunning && !attemptFinished && attemptDeadlineMillis > 0L) {
            val remaining = (((attemptDeadlineMillis - System.currentTimeMillis()).coerceAtLeast(0L) + 999L) / 1000L).toInt()
            attemptSeconds = remaining
            if (remaining <= 0) {
                attemptRunning = false
                attemptFinished = true
                attemptDeadlineMillis = 0L
                activeAttempt?.let { syncPaperActivity(it, (attemptDurationMinutes * 60 - attemptSeconds).coerceAtLeast(0)) }
                status = "Time is up. Your answer notes have been saved on this device."
                break
            }
            kotlinx.coroutines.delay(1_000L)
        }
    }
    LaunchedEffect(session.userId,subjects) {
        load {
            syllabi=withContext(Dispatchers.IO) { api.loadExamSyllabi(session,subjects.map { it.name }) }
            val onboardingPrefs = context.getSharedPreferences("offline_starter_pack_v1", Context.MODE_PRIVATE)
            if (!onboardingPrefs.getBoolean("prompted_${session.userId}", false) && syllabi.isNotEmpty()) {
                showStarterPackPrompt = true
            }
        }
    }
    if (showStarterPackPrompt) {
        androidx.compose.ui.window.Dialog(
            onDismissRequest = {
                showStarterPackPrompt = false
                context.getSharedPreferences("offline_starter_pack_v1", Context.MODE_PRIVATE).edit().putBoolean("prompted_${session.userId}", true).apply()
            },
            properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Surface(
                modifier = Modifier.fillMaxSize(),
                color = MaterialTheme.colorScheme.background
            ) {
                Column(
                    modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()
                        .padding(horizontal = 24.dp, vertical = 20.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Text("SHADECODE STUDENT", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(4.dp))
                    Text("Let's set up your study space", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                    Text("Step 1 of 1 · Get ready to study, even when the internet disappears.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Card(shape = MaterialTheme.shapes.large, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Your study subjects", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            if (subjects.isEmpty()) {
                                Text("Your selected subjects will appear here once your profile is set up.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                subjects.forEach { subject ->
                                    Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Surface(shape = MaterialTheme.shapes.small, color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)) {
                                            Text(subject.name.take(1).uppercase(), modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                                        }
                                        Column(Modifier.weight(1f)) {
                                            Text(subject.name, fontWeight = FontWeight.Medium)
                                            Text("Selected subject", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Card(shape = MaterialTheme.shapes.large, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Prepare offline papers", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            Text("With your permission, Shadecode will save recent question papers and any matching mark schemes, inserts or data/formula booklets that are actually available. Availability varies by subject and exam session. The starter pack is capped at 12 PDFs.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("• Downloads only on Wi-Fi or Ethernet", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("• Saved privately on this device", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("• Works offline after download", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("• You can skip this and download papers later", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    if (starterPackBusy) {
                        Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            CircularProgressIndicator()
                            Column {
                                Text("Preparing your offline study pack…", fontWeight = FontWeight.SemiBold)
                                Text("Keep Shadecode open while files are saved.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                    Spacer(Modifier.weight(1f))
                    Button(
                        onClick = {
                            val onboardingPrefs = context.getSharedPreferences("offline_starter_pack_v1", Context.MODE_PRIVATE)
                            onboardingPrefs.edit().putBoolean("prompted_${session.userId}", true).apply()
                            val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
                            val network = connectivity.activeNetwork
                            val caps = connectivity.getNetworkCapabilities(network)
                            val unmetered = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true ||
                                caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true
                            if (!unmetered) {
                                showStarterPackPrompt = false
                                status = "Starter pack paused: connect to Wi-Fi or Ethernet, then download papers from Exam Hub."
                                return@Button
                            }
                            if (starterPackBusy) return@Button
                            runWithDataBudgetWarning {
                                starterPackBusy = true
                                scope.launch {
                                var savedCount = 0
                                var attemptedCount = 0
                                var budgetPaused = false
                                try {
                                    for (subjectItem in syllabi) {
                                        if (savedCount >= 12) break
                                        val currentBudget = withContext(Dispatchers.IO) { NativeDataUsageTracker.sample(context) }
                                        if (!currentBudget.supported || currentBudget.budgetReached) {
                                            budgetPaused = true
                                            break
                                        }
                                        val available = withContext(Dispatchers.IO) { api.loadExamPaperFacets(session, subjectItem.id) }
                                        val candidateLevels = (available.levels + subjectItem.levels).distinct()
                                        if (candidateLevels.isEmpty()) continue

                                        // Facets are returned alphabetically, not chronologically. Search newest
                                        // year first and prefer the latest exam session within that year, while
                                        // checking actual paper availability before choosing a bundle.
                                        var chosenLevel: String? = null
                                        var availablePapers: List<NativeExamPaper> = emptyList()
                                        val sessionRecency: (String) -> Int = { value ->
                                            when (value.lowercase().replace(" ", "").replace("-", "").replace("/", "")) {
                                                "octobernovember", "octnov", "on" -> 3
                                                "mayjune", "mayjun", "mj" -> 2
                                                "febmarch", "febmar", "fm" -> 1
                                                else -> 0
                                            }
                                        }
                                        searchLevels@ for (candidateLevel in candidateLevels) {
                                            val levelFacets = withContext(Dispatchers.IO) {
                                                api.loadExamPaperFacets(session, subjectItem.id, candidateLevel)
                                            }
                                            val orderedSessions = levelFacets.sessions.sortedWith(
                                                compareByDescending<String> { sessionRecency(it) }.thenByDescending { it }
                                            )
                                            for (candidateYear in levelFacets.years.sortedDescending()) {
                                                for (candidateSession in orderedSessions) {
                                                    val candidatePapers = withContext(Dispatchers.IO) {
                                                        api.loadExamPapers(session, subjectItem.id, candidateLevel, candidateSession, candidateYear)
                                                    }
                                                    if (candidatePapers.any {
                                                            it.kind.lowercase() in listOf("qp", "question_paper", "question-paper")
                                                        }) {
                                                        chosenLevel = candidateLevel
                                                        availablePapers = candidatePapers
                                                        break@searchLevels
                                                    }
                                                }
                                                if (chosenLevel != null) break@searchLevels
                                            }
                                        }
                                        if (chosenLevel == null) continue
                                        val questionPaper = availablePapers.firstOrNull {
                                            it.kind.lowercase() in listOf("qp", "question_paper", "question-paper")
                                        } ?: continue
                                        val matchingComponentKinds = mapOf(
                                            "mark scheme" to setOf("ms", "mark_scheme", "mark-scheme"),
                                            "insert" to setOf("in", "insert", "inserts"),
                                            "data booklet" to setOf("db", "data_booklet", "data-booklet", "formulae_booklet", "formulae-booklet"),
                                        )
                                        val matchingComponents = matchingComponentKinds.values.mapNotNull { kinds ->
                                            availablePapers.firstOrNull { paper ->
                                                paper.kind.lowercase() in kinds &&
                                                    paper.paperNumber == questionPaper.paperNumber &&
                                                    paper.variant == questionPaper.variant
                                            }
                                        }
                                        // Keep the complete matching exam bundle together where the catalogue has it:
                                        // question paper, mark scheme, insert and/or data/formula booklet.
                                        for (paper in (listOf(questionPaper) + matchingComponents).distinctBy { it.id }) {
                                            if (savedCount >= 12) break
                                            val transferBudget = withContext(Dispatchers.IO) { NativeDataUsageTracker.sample(context) }
                                            if (!transferBudget.supported || transferBudget.budgetReached) {
                                                budgetPaused = true
                                                break
                                            }
                                            if (NativeOfflinePaperStore.find(context, session.userId, paper.id) != null) continue
                                            attemptedCount++
                                            try {
                                                val signed = withContext(Dispatchers.IO) { api.createSignedExamPaperUrl(session, paper.id) }
                                                withContext(Dispatchers.IO) {
                                                    NativeOfflinePaperStore.download(context, session.userId, paper, subjectItem.subject, subjectItem.board, signed, explicitlyApproved = true)
                                                }
                                                savedCount++
                                            } catch (_: Exception) {
                                                // Keep going so one unavailable file does not block every other subject.
                                            }
                                        }
                                    }
                                    offlinePapers = withContext(Dispatchers.IO) { NativeOfflinePaperStore.list(context, session.userId) }
                                    status = if (budgetPaused) {
                                        "Offline starter pack paused by the data budget. Saved $savedCount PDF(s); continue with individual papers from Exam Hub."
                                    } else if (savedCount > 0) {
                                        "Offline starter pack ready: saved $savedCount PDF(s). You can now open them without internet."
                                    } else if (attemptedCount == 0) {
                                        "No new starter papers were available to download. Browse the catalogue and try individual papers."
                                    } else {
                                        "The starter pack could not be completed. Check your connection and download papers individually."
                                    }
                                    showStarterPackPrompt = false
                                } catch (e: Exception) {
                                    error = e.message ?: "Could not prepare the offline starter pack."
                                    showStarterPackPrompt = false
                                } finally {
                                    starterPackBusy = false
                                }
                                }
                            }
                            }
                        },
                        enabled = !starterPackBusy && subjects.isNotEmpty(),
                        modifier = Modifier.fillMaxWidth().height(54.dp)
                    ) { Text(if (starterPackBusy) "Preparing…" else "Set up offline study") }
                    OutlinedButton(
                        onClick = {
                            showStarterPackPrompt = false
                            context.getSharedPreferences("offline_starter_pack_v1", Context.MODE_PRIVATE).edit().putBoolean("prompted_${session.userId}", true).apply()
                            status = "Setup skipped. You can download papers later from Exam Hub."
                        },
                        enabled = !starterPackBusy,
                        modifier = Modifier.fillMaxWidth().height(50.dp)
                    ) { Text("Skip for now") }
                    Text("Downloads do not happen silently during installation. You stay in control of data use.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
    if (showDataBudgetWarning) {
        AlertDialog(
            onDismissRequest = { showDataBudgetWarning = false; pendingDataBudgetAction = null },
            title = { Text("Data budget warning") },
            text = { Text(dataBudgetWarningText) },
            confirmButton = {
                TextButton(onClick = {
                    showDataBudgetWarning = false
                    val action = pendingDataBudgetAction
                    pendingDataBudgetAction = null
                    action?.invoke()
                }) { Text("Continue download") }
            },
            dismissButton = {
                TextButton(onClick = { showDataBudgetWarning = false; pendingDataBudgetAction = null }) { Text("Cancel") }
            }
        )
    }
    paperPendingDeletion?.let { pending ->
        AlertDialog(
            onDismissRequest = { paperPendingDeletion = null },
            title = { Text("Remove saved paper?") },
            text = {
                Text("${pending.subject} · ${pending.title} will be deleted from this device. You can download it again later when connected.")
            },
            confirmButton = {
                TextButton(onClick = {
                    NativeOfflinePaperStore.delete(context, session.userId, pending.id)
                    offlinePapers = NativeOfflinePaperStore.list(context, session.userId)
                    paperPendingDeletion = null
                    status = "Paper removed from this device."
                }) { Text("Remove paper") }
            },
            dismissButton = {
                TextButton(onClick = { paperPendingDeletion = null }) { Text("Keep paper") }
            }
        )
    }
    Column(Modifier.fillMaxSize().padding(padding).padding(horizontal=16.dp, vertical=12.dp)) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = MaterialTheme.shapes.extraLarge,
            colors = CardDefaults.cardColors(containerColor = ShadeSurfaceVariant),
        ) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 18.dp),
                verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text("SHADECODE  /  EXAM LIBRARY", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                    Text("Past Papers", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                    Text("Your papers. Your pace. Ready offline.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                OutlinedButton(onClick = onBack, shape = MaterialTheme.shapes.medium) { Text("Close") }
            }
        }
        Spacer(Modifier.height(14.dp))
        if (activeAttempt == null) {
            Text("SESSION LENGTH", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(30, 60, 90, 120).forEach { minutes ->
                    FilterChip(
                        selected = attemptDurationMinutes == minutes,
                        onClick = { attemptDurationMinutes = minutes },
                        label = { Text("${minutes} min") }
                    )
                }
            }
            Text("Choose a duration for new attempts. Existing sessions keep their saved timer.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))
        }
        if(loading) LinearProgressIndicator(Modifier.fillMaxWidth())
        error?.let { Text(it,color=MaterialTheme.colorScheme.error) }
        status?.let { Text(it,color=MaterialTheme.colorScheme.primary,style=MaterialTheme.typography.bodySmall) }
        LazyColumn(verticalArrangement=Arrangement.spacedBy(8.dp),contentPadding=PaddingValues(bottom=24.dp)) {
            if (activeAttempt != null) {
                item {
                    val active = activeAttempt!!
                    val matchingMarkScheme = papers.firstOrNull {
                        it.kind.lowercase() in listOf("ms", "mark_scheme", "mark-scheme") &&
                            it.paperNumber == active.paperNumber && it.variant == active.variant &&
                            it.year == active.year && it.session.equals(active.session, ignoreCase = true) &&
                            it.level.equals(active.level, ignoreCase = true)
                    }
                    val matchingOfflineMarkScheme = offlinePapers.firstOrNull {
                        it.kind.lowercase() in listOf("ms", "mark_scheme", "mark-scheme") &&
                            it.paperNumber == active.paperNumber && it.variant == active.variant &&
                            it.year == active.year && it.session.equals(active.session, ignoreCase = true) &&
                            it.level.equals(active.level, ignoreCase = true)
                    }
                    val matchingMarkSchemeId = matchingMarkScheme?.id ?: matchingOfflineMarkScheme?.id
                    Card(Modifier.fillMaxWidth(), shape=MaterialTheme.shapes.large, colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(16.dp), verticalArrangement=Arrangement.spacedBy(10.dp)) {
                            Text("Past-paper attempt", style=MaterialTheme.typography.headlineSmall, fontWeight=FontWeight.Bold)
                            Text("${syllabus?.subject ?: "Exam"} · ${active.level} · ${active.session} ${active.year}", color=MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("Paper ${active.paperNumber} / ${active.variant}", style=MaterialTheme.typography.titleMedium)
                            Surface(shape = MaterialTheme.shapes.small, color = ShadeSurfaceVariant) {
                                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 9.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                                    Text("CORTEX PRACTICE MEMORY", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                                    Text(if (attemptFinished) "UNMARKED ACTIVITY" else "SESSION ACTIVE", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                            Text("Time remaining: ${attemptSeconds / 60}:${(attemptSeconds % 60).toString().padStart(2, '0')}", style=MaterialTheme.typography.headlineSmall, color=if (attemptSeconds < 60) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                                Button(onClick = {
                                    if (attemptRunning) {
                                        val remaining = (((attemptDeadlineMillis - System.currentTimeMillis()).coerceAtLeast(0L) + 999L) / 1000L).toInt()
                                        attemptSeconds = remaining
                                        attemptRunning = false
                                        attemptDeadlineMillis = 0L
                                        if (remaining == 0) {
                                            attemptFinished = true
                                            syncPaperActivity(active, (attemptDurationMinutes * 60 - attemptSeconds).coerceAtLeast(0))
                                            status = "Time is up. Your answer notes have been saved on this device."
                                        } else {
                                            status = "Timer paused. Notes are saved locally."
                                        }
                                    } else if (attemptSeconds > 0 && !attemptFinished) {
                                        attemptDeadlineMillis = System.currentTimeMillis() + attemptSeconds * 1000L
                                        attemptRunning = true
                                        status = "Timer running. It accounts for time spent away from the app."
                                    }
                                }, enabled = attemptSeconds > 0 && !attemptFinished) { Text(if (attemptRunning) "Pause timer" else "Resume timer") }
                                OutlinedButton(
                                    onClick = {
                                        attemptRunning = false
                                        attemptDeadlineMillis = 0L
                                        attemptFinished = true
                                        syncPaperActivity(active, (attemptDurationMinutes * 60 - attemptSeconds).coerceAtLeast(0))
                                        status = "Attempt finished. Notes are saved locally; review them against the mark scheme."
                                    },
                                    enabled = !attemptFinished,
                                ) { Text(if (attemptFinished) "Finished" else "Finish attempt") }
                            }
                            Text("Open the PDF, then return here to write your answers. Notes save automatically on this device.", style=MaterialTheme.typography.bodySmall, color=MaterialTheme.colorScheme.onSurfaceVariant)
                            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                                Button(onClick = {
                                    scope.launch {
                                        val activeSyllabus = syllabus
                                        if (activeSyllabus == null) error = "Select the paper's subject again before opening it."
                                        else openNativePaper(active, activeSyllabus.subject, activeSyllabus.board)
                                    }
                                }) { Text("Open question paper") }
                                if (matchingMarkSchemeId != null) OutlinedButton(onClick = {
                                    val markScheme = matchingMarkScheme
                                    val activeSyllabus = syllabus
                                    if (markScheme != null && activeSyllabus != null) {
                                        scope.launch { openNativePaper(markScheme, activeSyllabus.subject, activeSyllabus.board) }
                                    } else {
                                        error = "This mark scheme is not available for the selected paper."
                                    }
                                }) { Text("Mark scheme") }
                            }
                            OutlinedTextField(value=attemptNotes, onValueChange={ attemptNotes=it }, modifier=Modifier.fillMaxWidth().heightIn(min=220.dp), label={ Text("Answer sheet / working") }, placeholder={ Text("Write answers, working and question numbers here…") }, minLines=8)
                            Text("Practice activity syncs to Cortex for study planning. It remains unmarked: no score, grade, mastery or XP is inferred from this PDF attempt.", style=MaterialTheme.typography.bodySmall, color=MaterialTheme.colorScheme.onSurfaceVariant)
                            if (activitySyncPending && attemptFinished) {
                                OutlinedButton(
                                    onClick = { syncPaperActivity(active, (attemptDurationMinutes * 60 - attemptSeconds).coerceAtLeast(0)) },
                                    modifier = Modifier.fillMaxWidth(),
                                ) { Text("Sync practice to Cortex") }
                            }
                            if (attemptFinished) {
                                OutlinedButton(
                                    onClick = { showRestartAttemptConfirm = true },
                                    modifier = Modifier.fillMaxWidth(),
                                ) { Text("Start a fresh attempt") }
                            }
                            if (showRestartAttemptConfirm) {
                                AlertDialog(
                                    onDismissRequest = { showRestartAttemptConfirm = false },
                                    title = { Text("Start a fresh attempt?") },
                                    text = { Text("This clears the saved answer notes and timer for this paper on this account. Downloaded PDFs are not affected.") },
                                    confirmButton = {
                                        TextButton(onClick = {
                                            val key = "${session.userId}:${active.id}"
                                            attemptPrefs.edit()
                                                .remove("notes_$key")
                                                .remove("seconds_$key")
                                                .remove("duration_$key")
                                                .remove("finished_$key")
                                                .remove("running_$key")
                                                .remove("deadline_$key")
                                                .commit()
                                            attemptNotes = ""
                                            attemptSeconds = attemptDurationMinutes * 60
                                            attemptFinished = false
                                            attemptRunning = false
                                            attemptDeadlineMillis = 0L
                                            attemptPrefs.edit().remove("event_id_${session.userId}:${active.id}").commit()
                                            showRestartAttemptConfirm = false
                                            status = "Fresh attempt ready. Start the timer when you are ready."
                                        }) { Text("Clear and restart") }
                                    },
                                    dismissButton = {
                                        TextButton(onClick = { showRestartAttemptConfirm = false }) { Text("Cancel") }
                                    },
                                )
                            }
                            OutlinedButton(onClick={ activeAttempt=null }) { Text("Return to paper catalogue") }
                            Text("Timer uses a saved wall-clock deadline, so closing and reopening the app will not reset elapsed time. Pause it if you want it stopped.", style=MaterialTheme.typography.bodySmall, color=MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            if (offlinePapers.isNotEmpty()) {
                item {
                    Text("Available offline on this device", style=MaterialTheme.typography.titleLarge, fontWeight=FontWeight.Bold)
                    Text("${offlinePapers.size} saved PDF(s) · ${String.format(java.util.Locale.ROOT, "%.1f MB total", offlinePapers.sumOf { it.bytes } / (1024.0 * 1024.0))} · searchable and available without internet.", color=MaterialTheme.colorScheme.onSurfaceVariant, style=MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(4.dp))
                    OutlinedTextField(
                        value = offlineQuery,
                        onValueChange = { offlineQuery = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text("Search saved papers") },
                        placeholder = { Text("Subject, board, session, year or paper") },
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        listOf("All", "Question papers", "Mark schemes", "Other").forEach { kind ->
                            FilterChip(
                                selected = offlineKindFilter == kind,
                                onClick = { offlineKindFilter = kind },
                                label = { Text(kind) }
                            )
                        }
                    }
                }
                val visibleOfflinePapers = offlinePapers.filter { saved ->
                    val query = offlineQuery.trim()
                    val matchesQuery = query.isBlank() ||
                        listOf(saved.subject, saved.board, saved.level, saved.session, saved.year.toString(),
                            saved.title, saved.kind, "paper ${saved.paperNumber}", "variant ${saved.variant}")
                            .any { it.contains(query, ignoreCase = true) }
                    val kind = saved.kind.lowercase()
                    val matchesKind = when (offlineKindFilter) {
                        "Question papers" -> kind in listOf("qp", "question_paper", "question-paper")
                        "Mark schemes" -> kind in listOf("ms", "mark_scheme", "mark-scheme")
                        "Other" -> kind !in listOf("qp", "question_paper", "question-paper", "ms", "mark_scheme", "mark-scheme")
                        else -> true
                    }
                    matchesQuery && matchesKind
                }
                if (visibleOfflinePapers.isEmpty()) {
                    item { Text("No saved papers match this search or filter.", color=MaterialTheme.colorScheme.onSurfaceVariant) }
                }
                items(visibleOfflinePapers.sortedByDescending { it.savedAt }, key = { "offline-${it.id}" }) { saved ->
                    Card(Modifier.fillMaxWidth(), shape=MaterialTheme.shapes.medium, colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(14.dp), verticalArrangement=Arrangement.spacedBy(6.dp)) {
                            Text("${saved.subject} · ${saved.board}", fontWeight=FontWeight.SemiBold)
                            Text("${saved.title} · ${saved.session} ${saved.year}", style=MaterialTheme.typography.bodySmall, color=MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(String.format(java.util.Locale.ROOT, "%.1f MB · saved for offline use", saved.bytes / (1024.0 * 1024.0)), style=MaterialTheme.typography.labelSmall, color=MaterialTheme.colorScheme.primary)
                            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { viewerPaper = saved }) { Text("Open offline") }
                                OutlinedButton(onClick = { paperPendingDeletion = saved }) { Text("Remove") }
                            }
                            if (saved.kind.lowercase() in listOf("qp", "question_paper", "question-paper")) {
                                OutlinedButton(onClick = {
                                    beginAttempt(NativeExamPaper(saved.id, saved.level, saved.session, saved.year, saved.paperNumber, saved.variant, saved.kind, "", null))
                                }, modifier=Modifier.fillMaxWidth()) { Text("Start offline timed attempt") }
                            }
                        }
                    }
                }
            } else {
                item {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = MaterialTheme.shapes.medium,
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    ) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text("Your offline library is empty", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            Text(
                                "Save a question paper or a complete exam bundle while connected. Downloaded PDFs stay on this device and can be opened without internet.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                style = MaterialTheme.typography.bodyMedium,
                            )
                            Text("Browse your selected subjects below to find available papers.", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            if(syllabus==null) {
                item { Text("Choose one of your selected subjects",style=MaterialTheme.typography.titleMedium) }
                item {
                    OutlinedTextField(
                        value = syllabusQuery,
                        onValueChange = { syllabusQuery = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text("Search subjects and exam boards") },
                        placeholder = { Text("e.g. Geography, Computer Science, ZIMSEC") },
                    )
                }
                val visibleSyllabi = syllabi.filter {
                    val query = syllabusQuery.trim()
                    query.isBlank() || it.subject.contains(query, ignoreCase = true) ||
                        it.board.contains(query, ignoreCase = true) ||
                        it.levels.any { itemLevel -> itemLevel.contains(query, ignoreCase = true) }
                }
                items(visibleSyllabi) { item -> ExamCatalogCard("${item.subject} · ${item.board}",item.levels.joinToString(" · ").ifBlank { "Levels available in library" }) {
                    syllabus=item; level=null; examSession=null; year=null; papers=emptyList()
                    load { facets=withContext(Dispatchers.IO) { api.loadExamPaperFacets(session,item.id) } }
                } }
                if(!loading && syllabi.isEmpty() && error==null) item { Text("No syllabuses matched your selected subjects. Update your subjects in Profile.",color=MaterialTheme.colorScheme.onSurfaceVariant) }
                else if (!loading && visibleSyllabi.isEmpty()) item { Text("No matching subject or exam board. Try a different search.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            } else {
                item { OutlinedButton(onClick={ syllabus=null; facets=null; level=null; examSession=null; year=null; papers=emptyList() }) { Text("← All subjects") } }
                item { Text("${syllabus!!.subject} · ${syllabus!!.board}",style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold) }
                item { Text("Level",style=MaterialTheme.typography.titleMedium) }
                items((facets?.levels ?: syllabus!!.levels).distinct()) { value -> ExamCatalogCard(value,if(level==value) "Selected" else "Show sessions") {
                    level=value; examSession=null; year=null; papers=emptyList()
                    load { facets=withContext(Dispatchers.IO) { api.loadExamPaperFacets(session,syllabus!!.id,value) } }
                } }
                if(level!=null) {
                    item { Text("Session",style=MaterialTheme.typography.titleMedium) }
                    items(facets?.sessions ?: emptyList()) { value -> ExamCatalogCard(value,if(examSession==value) "Selected" else "Choose session") { examSession=value; year=null; papers=emptyList() } }
                }
                if(examSession!=null) {
                    item { Text("Year",style=MaterialTheme.typography.titleMedium) }
                    items(facets?.years ?: emptyList()) { value -> ExamCatalogCard(value.toString(),if(year==value) "Selected" else "Browse papers") {
                        year=value
                        load { papers=withContext(Dispatchers.IO) { api.loadExamPapers(session,syllabus!!.id,level!!,examSession!!,value) } }
                    } }
                }
                if(year!=null) {
                    item { Text("Papers · ${examSession} ${year}",style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold) }
                    items(papers, key = { it.id }) { paper ->
                        val kind=when(paper.kind) { "qp"->"Question Paper"; "ms"->"Mark Scheme"; "in"->"Insert"; "gt"->"Grade Thresholds"; else->paper.kind.uppercase() }
                        val saved = offlinePapers.any { it.id == paper.id }
                        NativeExamPaperCard(
                            title = "Paper ${paper.paperNumber} / ${paper.variant} · $kind",
                            detail = "${paper.level} · ${paper.session} ${paper.year}" + (paper.pageCount?.let { " · $it pages" } ?: "") + (if (paper.fileSizeBytes > 0L) " · ${String.format(java.util.Locale.ROOT, "%.1f MB", paper.fileSizeBytes / (1024.0 * 1024.0))}" else ""),
                            isSaved = saved,
                            isOpening = openingPaperId == paper.id,
                            isDownloading = downloadingPaperId == paper.id,
                            isBusy = downloadingPaperId != null,
                            isQuestionPaper = paper.kind.lowercase() in listOf("qp", "question_paper", "question-paper"),
                            onStartAttempt = { beginAttempt(paper) },
                            onDownloadBundle = {
                                runWithDataBudgetWarning {
                                    scope.launch {
                                    downloadingPaperId = paper.id
                                    error = null
                                    var savedCount = 0
                                    var skippedCount = 0
                                    val componentGroups = listOf(
                                        setOf("ms", "mark_scheme", "mark-scheme"),
                                        setOf("in", "insert", "inserts"),
                                        setOf("db", "data_booklet", "data-booklet", "formulae_booklet", "formulae-booklet")
                                    )
                                    val candidates = papers.filter { candidate ->
                                        candidate.id != paper.id &&
                                            candidate.paperNumber == paper.paperNumber &&
                                            candidate.variant == paper.variant &&
                                            componentGroups.any { it.contains(candidate.kind.lowercase()) }
                                    }
                                    val bundle = listOf(paper) + componentGroups.mapNotNull { kinds ->
                                        candidates.firstOrNull { it.kind.lowercase() in kinds }
                                    }
                                    try {
                                        for (bundlePaper in bundle.distinctBy { it.id }) {
                                            if (NativeOfflinePaperStore.find(context, session.userId, bundlePaper.id) != null) {
                                                skippedCount++
                                                continue
                                            }
                                            val signedUrl = withContext(Dispatchers.IO) {
                                                api.createSignedExamPaperUrl(session, bundlePaper.id)
                                            }
                                            withContext(Dispatchers.IO) {
                                                NativeOfflinePaperStore.download(
                                                    context, session.userId, bundlePaper,
                                                    syllabus!!.subject, syllabus!!.board, signedUrl,
                                                    explicitlyApproved = true
                                                )
                                            }
                                            savedCount++
                                        }
                                        offlinePapers = withContext(Dispatchers.IO) {
                                            NativeOfflinePaperStore.list(context, session.userId)
                                        }
                                        status = if (savedCount > 0) {
                                            "Saved " + savedCount + " file(s) from this exam bundle offline" +
                                                if (skippedCount > 0) "; " + skippedCount + " already saved." else "."
                                        } else {
                                            "This exam bundle is already saved offline."
                                        }
                                    } catch (e: Exception) {
                                        offlinePapers = withContext(Dispatchers.IO) {
                                            NativeOfflinePaperStore.list(context, session.userId)
                                        }
                                        error = "Bundle partially saved (" + savedCount + " of " + bundle.size +
                                            " new files). " + (e.message ?: "Retry to continue.")
                                    } finally {
                                        downloadingPaperId = null
                                    }
                                    }
                                }
                            },
                            onOpen = {
                                if (saved) {
                                    scope.launch { openNativePaper(paper, syllabus!!.subject, syllabus!!.board) }
                                } else {
                                    runWithDataBudgetWarning { scope.launch { openNativePaper(paper, syllabus!!.subject, syllabus!!.board) } }
                                }
                            },
                            onDownload = {
                                runWithDataBudgetWarning {
                                    scope.launch {
                                    downloadingPaperId = paper.id
                                    error = null
                                    try {
                                        val signedUrl = withContext(Dispatchers.IO) { api.createSignedExamPaperUrl(session, paper.id) }
                                        val savedPaper = withContext(Dispatchers.IO) {
                                            NativeOfflinePaperStore.download(context, session.userId, paper, syllabus!!.subject, syllabus!!.board, signedUrl, explicitlyApproved = true)
                                        }
                                        offlinePapers = NativeOfflinePaperStore.list(context, session.userId)
                                        status = "Saved ${savedPaper.title} for offline use on this device."
                                    } catch (e: Exception) {
                                        error = e.message ?: "Could not save this paper offline."
                                    } finally { downloadingPaperId = null }
                                    }
                                }
                            }
                        )
                    }
                    if(!loading && papers.isEmpty() && error==null) item { Text("No papers are available for this selection yet.",color=MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }

            item {
                Spacer(Modifier.height(12.dp))
                Text("Resource integrations", style=MaterialTheme.typography.headlineSmall, fontWeight=FontWeight.Bold)
                Text("External resource links are intentionally not launched from this native client. Official and third-party sources will be brought into a native, subject-aware resource library with source attribution and availability checks.", color=MaterialTheme.colorScheme.onSurfaceVariant, style=MaterialTheme.typography.bodySmall)
            }
        }
    }
    viewerPaper?.let { saved ->
        NativePdfViewerDialog(
            file = NativeOfflinePaperStore.file(context, saved),
            title = saved.title,
            onDismiss = { viewerPaper = null },
        )
    }

}

 
@Composable
private fun NativeExamPaperCard(
    title: String,
    detail: String,
    isSaved: Boolean,
    isOpening: Boolean,
    isDownloading: Boolean,
    isBusy: Boolean,
    isQuestionPaper: Boolean,
    onOpen: () -> Unit,
    onDownload: () -> Unit,
    onStartAttempt: () -> Unit,
    onDownloadBundle: () -> Unit,
) {
    Card(Modifier.fillMaxWidth(), shape=MaterialTheme.shapes.large, colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface), elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)) {
        Column(Modifier.padding(18.dp), verticalArrangement=Arrangement.spacedBy(10.dp)) {
            Text(title, fontWeight=FontWeight.SemiBold)
            Text(detail, style=MaterialTheme.typography.bodySmall, color=MaterialTheme.colorScheme.onSurfaceVariant)
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                Button(onClick=onOpen, enabled=!isBusy && !isOpening && !isDownloading, shape = MaterialTheme.shapes.medium, modifier = Modifier.weight(1f)) {
                    Text(when { isOpening -> "Opening…"; isSaved -> "Open offline"; else -> "Open paper" })
                }
                OutlinedButton(onClick=onDownload, enabled=!isBusy && !isSaved && !isDownloading && !isOpening, shape = MaterialTheme.shapes.medium, modifier = Modifier.weight(1f)) {
                    Text(when { isDownloading -> "Downloading…"; isSaved -> "Saved offline"; else -> "Download for offline" })
                }
            }
            if (isQuestionPaper) {
                OutlinedButton(onClick=onDownloadBundle, enabled=!isBusy && !isOpening, modifier=Modifier.fillMaxWidth()) {
                    Text(if (isDownloading) "Saving exam bundle…" else "Save complete exam bundle")
                }
                OutlinedButton(onClick=onStartAttempt, enabled=!isBusy, modifier=Modifier.fillMaxWidth()) { Text("Start timed attempt") }
            }
            if (isSaved) Text("Stored on this device. No connection needed to reopen it.", style=MaterialTheme.typography.labelSmall, color=MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun ExternalLearningResourceCard(title:String, detail:String, url:String, onOpen:(String)->Unit) {
    Card(Modifier.fillMaxWidth().clickable { onOpen(url) },shape=MaterialTheme.shapes.medium,colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(15.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
            Text(title,fontWeight=FontWeight.SemiBold)
            Text(detail,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            Text("Open resource ↗",style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun ExamCatalogCard(title:String,detail:String,onClick:()->Unit) {
    Card(Modifier.fillMaxWidth().clickable(onClick=onClick),shape=MaterialTheme.shapes.medium,colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(15.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
            Text(title,fontWeight=FontWeight.SemiBold)
            Text(detail,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
