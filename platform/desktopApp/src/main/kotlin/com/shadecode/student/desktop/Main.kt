package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import com.shadecode.student.core.CachedLesson
import com.shadecode.student.core.ConnectivityState
import com.shadecode.student.core.LearnerSessionState
import com.shadecode.student.core.SessionUnavailableReason
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import org.json.JSONArray
import org.json.JSONObject

private data class DesktopAppServices(
    val localLearningStore: FileLocalLearningStore,
    val studyPlanStore: FileStudyPlanStore,
    val offlinePlannerStore: FileStudyPlanStore,
    val reminderStore: FileStudyReminderStore,
    val windowsReminderScheduler: WindowsScheduledReminderScheduler?,
    val reminderPreferenceStore: WindowsReminderPreferenceStore,
    val credentialVault: ProtectedCredentialVault?,
    val sessionProvider: SupabaseDesktopSessionProvider?,
    val learningRepository: SupabaseDesktopLearningRepository?,
    val studyPlanRepository: DesktopStudyPlanRepository?,
    val nativeExamApi: DesktopNativeExamApi?,
    val examAttemptStore: DesktopExamAttemptStore,
)

fun main() = application {
    val dataDirectory = DesktopAppPaths.dataDirectory()
    val isWindows = System.getProperty("os.name").startsWith("Windows", ignoreCase = true)
    val credentialVault = if (isWindows) {
        ProtectedCredentialVault(dataDirectory, WindowsDpapiCredentialProtector())
    } else {
        null
    }
    val supabaseConfig = DesktopSupabaseConfiguration.load()
    val sessionProvider = credentialVault?.let { vault ->
        runCatching {
            SupabaseDesktopSessionProvider(
                JdkSupabaseAuthClient(supabaseConfig.url, supabaseConfig.anonKey),
                vault,
            )
        }.getOrNull()
    }
    val localStore = FileLocalLearningStore(dataDirectory)
    val learningRepository = sessionProvider?.let {
        runCatching {
            SupabaseDesktopLearningRepository(
                supabaseConfig.url,
                supabaseConfig.anonKey,
                it,
                localStore,
            )
        }.getOrNull()
    }
    val studyPlanStore = FileStudyPlanStore(dataDirectory)
    val offlinePlannerStore = FileStudyPlanStore(dataDirectory.resolve("offline-planner"))
    val reminderStore = FileStudyReminderStore(dataDirectory.resolve("study-reminders"))
    val windowsReminderScheduler = if (isWindows) WindowsScheduledReminderScheduler(dataDirectory) else null
    val reminderPreferenceStore = WindowsReminderPreferenceStore(dataDirectory.resolve("reminder-preferences"))
    val nativeExamApi = sessionProvider?.let { activeSession ->
        runCatching {
            DesktopNativeExamApi(supabaseConfig.url, supabaseConfig.anonKey, activeSession)
        }.getOrNull()
    }
    val examAttemptStore = DesktopExamAttemptStore(
        dataDirectory.resolve("exam-attempts"),
        protector = if (isWindows) WindowsDpapiCredentialProtector() else null,
    )
    val studyPlanRepository = sessionProvider?.let {
        runCatching {
            DesktopStudyPlanRepository(supabaseConfig.url, supabaseConfig.anonKey, it, studyPlanStore)
        }.getOrNull()
    }
    val services = DesktopAppServices(
        localLearningStore = localStore,
        studyPlanStore = studyPlanStore,
        offlinePlannerStore = offlinePlannerStore,
        reminderStore = reminderStore,
        windowsReminderScheduler = windowsReminderScheduler,
        reminderPreferenceStore = reminderPreferenceStore,
        credentialVault = credentialVault,
        sessionProvider = sessionProvider,
        learningRepository = learningRepository,
        studyPlanRepository = studyPlanRepository,
        nativeExamApi = nativeExamApi,
        examAttemptStore = examAttemptStore,
    )
    Window(onCloseRequest = ::exitApplication, title = "Shadecode Student") {
        MaterialTheme {
            Surface(modifier = Modifier.fillMaxSize()) {
                DesktopFoundationScreen(services)
            }
        }
    }
}

@Composable
private fun DesktopFoundationScreen(services: DesktopAppServices) {
    val provider = services.sessionProvider
    var sessionState by remember(provider) {
        mutableStateOf<LearnerSessionState>(
            if (provider == null) {
                LearnerSessionState.Unavailable(SessionUnavailableReason.CONFIGURATION)
            } else {
                LearnerSessionState.Restoring
            },
        )
    }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var workspace by remember { mutableStateOf<DesktopLearningWorkspace?>(null) }
    var selectedLesson by remember { mutableStateOf<DesktopLesson?>(null) }
    var cachedLessons by remember { mutableStateOf<List<CachedLesson>>(emptyList()) }
    var workspaceLoading by remember { mutableStateOf(false) }
    var workspaceRefreshKey by remember { mutableStateOf(0) }
    var pendingSyncCount by remember { mutableStateOf(0) }
    var syncBusy by remember { mutableStateOf(false) }
    val progressSyncMutex = remember { Mutex() }
    var networkAdapterAvailable by remember { mutableStateOf<Boolean?>(null) }
    val scope = rememberCoroutineScope()
    val learnerId = (sessionState as? LearnerSessionState.SignedIn)?.learner?.id

    LaunchedEffect(provider) {
        if (provider != null) {
            sessionState = withContext(Dispatchers.IO) { provider.currentState() }
        }
    }

    LaunchedEffect(learnerId, services.learningRepository, services.studyPlanRepository) {
        val id = learnerId ?: return@LaunchedEffect
        val repository = services.learningRepository ?: return@LaunchedEffect
        val transitionTracker = NetworkAvailabilityTransitionTracker()
        while (true) {
            val available = withContext(Dispatchers.IO) {
                DesktopNetworkAvailabilityMonitor.hasActiveNetworkAdapter()
            }
            networkAdapterAvailable = available
            if (transitionTracker.shouldRetry(available) && progressSyncMutex.tryLock()) {
                syncBusy = true
                try {
                    withContext(Dispatchers.IO) { repository.syncPendingProgress(id) }
                    withContext(Dispatchers.IO) { services.studyPlanRepository?.syncPendingProgress(id) }
                    pendingSyncCount = withContext(Dispatchers.IO) {
                        services.localLearningStore.listPendingProgress(id).size
                    }
                } catch (_: Exception) {
                    // Keep the durable queue untouched; a later recovery or manual retry can try again.
                } finally {
                    syncBusy = false
                    progressSyncMutex.unlock()
                }
            }
            delay(15_000)
        }
    }

    LaunchedEffect(learnerId, services.learningRepository, workspaceRefreshKey) {
        workspace = null
        cachedLessons = emptyList()
        val id = learnerId ?: return@LaunchedEffect
        val repository = services.learningRepository ?: return@LaunchedEffect
        workspaceLoading = true
        message = null
        try {
            workspace = withContext(Dispatchers.IO) { repository.loadWorkspace(id) }
            // Retry any offline progress queue as soon as this learner has a usable session.
            if (progressSyncMutex.tryLock()) {
                try {
                    runCatching { repository.syncPendingProgress(id) }
                    runCatching { services.studyPlanRepository?.syncPendingProgress(id) }
                }
                finally { progressSyncMutex.unlock() }
            }
            pendingSyncCount = withContext(Dispatchers.IO) {
                services.localLearningStore.listPendingProgress(id).size
            }
        } catch (error: Exception) {
            message = error.message ?: "Could not load your learning workspace."
            cachedLessons = withContext(Dispatchers.IO) {
                services.localLearningStore.listCachedLessons(id)
            }
            pendingSyncCount = withContext(Dispatchers.IO) {
                services.localLearningStore.listPendingProgress(id).size
            }
        } finally {
            workspaceLoading = false
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 32.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("Shadecode Student", style = MaterialTheme.typography.headlineLarge)
                Text("Study smarter. Live sharper.", style = MaterialTheme.typography.titleMedium)
                Text("Shared Kotlin domain: ready")
                Text("Network adapter: " + (networkAdapterAvailable?.let { if (it) "available" else "offline" } ?: ConnectivityState.UNKNOWN.name.lowercase()))
            }
        }

        when (val state = sessionState) {
            LearnerSessionState.Restoring -> item {
                CircularProgressIndicator()
                Text("Restoring your learner session…")
            }
            LearnerSessionState.SignedOut,
            is LearnerSessionState.Unavailable -> {
                item {
                    Text("Sign in to your learning space", style = MaterialTheme.typography.titleLarge)
                }
                item {
                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = it; message = null },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text("Email") },
                        enabled = !busy && provider != null,
                    )
                }
                item {
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it; message = null },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        label = { Text("Password") },
                        enabled = !busy && provider != null,
                    )
                }
                if (state is LearnerSessionState.Unavailable) {
                    item { Text(unavailableMessage(state.reason), color = MaterialTheme.colorScheme.error) }
                }
                if (provider == null) {
                    item {
                        Text(
                            "This build has no valid public Supabase configuration or Windows credential vault. " +
                                "Build with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                }
                message?.let { error -> item { Text(error, color = MaterialTheme.colorScheme.error) } }
                item {
                    Button(
                        onClick = {
                            val activeProvider = provider ?: return@Button
                            if (email.isBlank() || password.isBlank()) {
                                message = "Enter your email and password."
                            } else {
                                busy = true
                                message = null
                                scope.launch {
                                    sessionState = withContext(Dispatchers.IO) {
                                        activeProvider.signIn(email.trim(), password)
                                    }
                                    password = ""
                                    busy = false
                                }
                            }
                        },
                        enabled = !busy && provider != null,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        if (busy) CircularProgressIndicator()
                        else Text("Sign in")
                    }
                }
            }
            is LearnerSessionState.SignedIn -> {
                item {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text("Welcome, ${state.learner.displayName}", style = MaterialTheme.typography.headlineSmall)
                        Text("Your learning space")
                        Text(
                            if (pendingSyncCount == 0) "Progress sync: up to date"
                            else "Progress sync: $pendingSyncCount update(s) waiting for a connection",
                            color = MaterialTheme.colorScheme.secondary,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        if (pendingSyncCount > 0) {
                            Button(
                                onClick = {
                                    val repository = services.learningRepository ?: return@Button
                                    if (!progressSyncMutex.tryLock()) return@Button
                                    syncBusy = true
                                    scope.launch {
                                        try {
                                        runCatching {
                                            withContext(Dispatchers.IO) {
                                                repository.syncPendingProgress(state.learner.id)
                                            services.studyPlanRepository?.syncPendingProgress(state.learner.id)
                                            }
                                        }
                                        pendingSyncCount = withContext(Dispatchers.IO) {
                                            services.localLearningStore.listPendingProgress(state.learner.id).size
                                        }
                                        } finally {
                                            syncBusy = false
                                            progressSyncMutex.unlock()
                                        }
                                    }
                                },
                                enabled = !syncBusy && !workspaceLoading && services.learningRepository != null,
                            ) {
                                if (syncBusy) CircularProgressIndicator()
                                else Text("Retry progress sync")
                            }
                        }
                    }
                }
                item {
                    DesktopExamSimulation(
                        learnerId = state.learner.id,
                        subjects = workspace?.profile?.subjects.orEmpty(),
                        api = services.nativeExamApi,
                        store = services.examAttemptStore,
                    )
                }
                item {
                    DesktopLocalExamAttempts(
                        learnerId = state.learner.id,
                        store = services.examAttemptStore,
                    )
                }
                item {
                    DesktopStudyPlanner(
                        learnerId = state.learner.id,
                        quickStore = services.offlinePlannerStore,
                        cloudRepository = services.studyPlanRepository,
                        reminderStore = services.reminderStore,
                        windowsReminderScheduler = services.windowsReminderScheduler,
                        reminderPreferenceStore = services.reminderPreferenceStore,
                    )
                }
                if (workspaceLoading) {
                    item {
                        CircularProgressIndicator()
                        Text("Loading your profile, subjects and lessons…")
                    }
                }
                if (selectedLesson != null) {
                    item {
                        DesktopLessonReader(
                            learnerId = state.learner.id,
                            lesson = selectedLesson!!,
                            localStore = services.localLearningStore,
                            onBack = { selectedLesson = null },
                            onProgressChanged = { updatedProgress ->
                                selectedLesson = selectedLesson?.copy(progress = updatedProgress)
                                workspace = workspace?.let { current ->
                                    current.copy(
                                        lessons = current.lessons.map { lesson ->
                                            if (lesson.id == selectedLesson?.id) {
                                                lesson.copy(progress = updatedProgress)
                                            } else lesson
                                        },
                                    )
                                }
                            },
                            onProgressSaved = {
                                val synced = if (progressSyncMutex.tryLock()) {
                                    syncBusy = true
                                    try {
                                        services.learningRepository?.syncPendingProgress(state.learner.id) ?: 0
                                    } finally {
                                        syncBusy = false
                                        progressSyncMutex.unlock()
                                    }
                                } else {
                                    0
                                }
                                pendingSyncCount = withContext(Dispatchers.IO) {
                                    services.localLearningStore.listPendingProgress(state.learner.id).size
                                }
                                synced
                            },
                        )
                    }
                } else {
                if (workspace == null && !workspaceLoading && cachedLessons.isNotEmpty()) {
                    item { HorizontalDivider() }
                    item { Text("Saved on this device", style = MaterialTheme.typography.titleLarge) }
                    item {
                        Text(
                            "The network catalogue is unavailable. These lesson records belong to this signed-in learner.",
                            color = MaterialTheme.colorScheme.secondary,
                        )
                    }
                    items(cachedLessons, key = { "offline-${it.lessonId}" }) { lesson ->
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Text(lesson.title, style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Saved version ${lesson.contentVersion} · ${lesson.content.length} characters",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.secondary,
                            )
                            Button(
                                onClick = {
                                    selectedLesson = DesktopLesson(
                                        id = lesson.lessonId,
                                        subjectId = "cached",
                                        subjectName = "Saved offline",
                                        title = lesson.title,
                                        topic = "",
                                        description = "",
                                        difficulty = "offline",
                                        progress = 0f,
                                        blocksJson = lesson.content,
                                        contentVersion = lesson.contentVersion,
                                    )
                                },
                            ) {
                                Text("Open offline lesson")
                            }
                        }
                        HorizontalDivider()
                    }
                }
                workspace?.let { loaded ->
                    item {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text("Study level: ${loaded.profile.studyLevel}")
                            Text("Subjects: ${loaded.profile.subjects.size} · Lessons: ${loaded.lessons.size}")
                            Text("Lessons cached on this device: ${loaded.cachedLessonCount}")
                            if (!loaded.profile.onboardingCompleted) {
                                Text(
                                    "Finish onboarding to complete your learner profile.",
                                    color = MaterialTheme.colorScheme.secondary,
                                )
                            }
                        }
                    }
                    item { HorizontalDivider() }
                    item { HorizontalDivider() }
                    item { Text("Your subjects", style = MaterialTheme.typography.titleLarge) }
                    items(loaded.profile.subjects, key = { "subject-${it.id}" }) { subject ->
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(subject.name, style = MaterialTheme.typography.titleMedium)
                            Text(
                                "${loaded.lessons.count { it.subjectId == subject.id }} lessons available",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.secondary,
                            )
                        }
                    }
                    item { HorizontalDivider() }
                    item { Text("Lesson library", style = MaterialTheme.typography.titleLarge) }
                    if (loaded.lessons.isEmpty()) {
                        item { Text("No readable lessons are available for your selected subjects yet.") }
                    } else {
                        items(loaded.lessons, key = { "lesson-${it.id}" }) { lesson ->
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                verticalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Text(lesson.title, style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "${lesson.subjectName} · ${lesson.difficulty}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.secondary,
                                )
                                Text(
                                    "Progress: ${(lesson.progress * 100).toInt()}%",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.secondary,
                                )
                                if (lesson.description.isNotBlank()) {
                                    Text(lesson.description, style = MaterialTheme.typography.bodyMedium)
                                }
                                Text(
                                    "Offline copy saved · ${lesson.blocksJson.length} characters of lesson blocks",
                                    style = MaterialTheme.typography.labelSmall,
                                )
                                Button(onClick = { selectedLesson = lesson }) {
                                    Text("Open lesson")
                                }
                            }
                            HorizontalDivider()
                        }
                    }
                }

                }
                message?.let { error ->
                    item {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(error, color = MaterialTheme.colorScheme.error)
                            Button(
                                onClick = { workspaceRefreshKey++ },
                                enabled = !workspaceLoading,
                            ) {
                                Text("Retry loading learning space")
                            }
                        }
                    }
                }
                item {
                    Button(
                        onClick = {
                            val activeProvider = provider ?: return@Button
                            busy = true
                            scope.launch {
                                val signedOut = runCatching {
                                    withContext(Dispatchers.IO) { activeProvider.signOut() }
                                }.isSuccess
                                sessionState = if (signedOut) {
                                    LearnerSessionState.SignedOut
                                } else {
                                    LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
                                }
                                message = if (signedOut) null else {
                                    "The saved sign-in could not be securely cleared. Please retry before closing the app."
                                }
                                password = ""
                                workspace = null
                                selectedLesson = null
                                cachedLessons = emptyList()
                                busy = false
                            }
                        },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        if (busy) CircularProgressIndicator() else Text("Sign out")
                    }
                }
            }
        }

        item {
            Spacer(Modifier.height(4.dp))
            Text(
                if (services.credentialVault != null) {
                    "Windows credential storage: current-user DPAPI"
                } else {
                    "Secure Windows credential storage is unavailable on this operating system"
                },
                style = MaterialTheme.typography.bodySmall,
            )
            Text(
                "Local learning storage: ${services.localLearningStore.javaClass.simpleName}",
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

@Composable
private fun DesktopLocalExamAttempts(
    learnerId: String,
    store: DesktopExamAttemptStore,
) {
    val scope = rememberCoroutineScope()
    var attempts by remember(learnerId, store) { mutableStateOf<List<DesktopExamAttempt>>(emptyList()) }
    var selected by remember(learnerId, store) { mutableStateOf<DesktopExamAttempt?>(null) }
    var loading by remember(learnerId, store) { mutableStateOf(false) }
    var loadError by remember(learnerId, store) { mutableStateOf<String?>(null) }

    suspend fun refresh() {
        loading = true
        loadError = null
        try {
            attempts = withContext(Dispatchers.IO) { store.list(learnerId) }
            selected = selected?.let { current ->
                attempts.firstOrNull { it.attemptId == current.attemptId }
            }
        } catch (error: Exception) {
            loadError = error.message ?: "Could not read saved exam attempts."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(learnerId, store) { refresh() }

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        HorizontalDivider()
        Text("Saved exam attempts", style = MaterialTheme.typography.titleLarge)
        Text(
            "These recovery snapshots are stored on this Windows device and isolated to the signed-in learner.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.secondary,
        )
        if (loading) CircularProgressIndicator()
        if (loadError != null) Text(loadError!!, color = MaterialTheme.colorScheme.error)
        if (!loading && attempts.isEmpty()) {
            Text("No saved exam attempts on this device.")
        }
        attempts.forEach { attempt ->
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(attempt.subject, style = MaterialTheme.typography.titleMedium)
                Text(
                    "${attempt.status.name.lowercase().replace('_', ' ')} · revision ${attempt.revision} · " +
                        "${if (attempt.taking) "${attempt.remainingSeconds / 60} min remaining at last save" else "not currently timed"}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.secondary,
                )
                Button(onClick = { selected = attempt }) {
                    Text(if (selected?.attemptId == attempt.attemptId) "Snapshot selected" else "Inspect saved snapshot")
                }
            }
        }
        selected?.let { attempt ->
            HorizontalDivider()
            val paperTitle = runCatching {
                JSONObject(attempt.paperJson).optString("title").takeIf { it.isNotBlank() }
            }.getOrNull() ?: "Saved paper"
            Text(paperTitle, style = MaterialTheme.typography.titleMedium)
            Text(
                "Saved answers and questions are readable here. Full Windows exam-taking, timer controls, submission, marking and cloud sync are not connected yet.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.secondary,
            )
            val questions = runCatching { JSONArray(attempt.questionsJson) }.getOrNull()
            val answers = runCatching { JSONObject(attempt.answersJson) }.getOrNull()
            if (questions != null) {
                for (index in 0 until questions.length()) {
                    val question = questions.optJSONObject(index) ?: continue
                    val questionId = question.optString("id")
                    Text("${index + 1}. ${question.optString("question")}")
                    Text(
                        "Saved answer: ${answers?.optString(questionId)?.takeIf { it.isNotBlank() } ?: "No answer saved"}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
            Button(onClick = { selected = null }) { Text("Close snapshot") }
        }
        Button(onClick = { scope.launch { refresh() } }, enabled = !loading) {
            Text("Refresh saved attempts")
        }
    }
}

private fun unavailableMessage(reason: SessionUnavailableReason): String = when (reason) {
    SessionUnavailableReason.NETWORK -> "Could not reach the sign-in service. Check your connection and retry."
    SessionUnavailableReason.CONFIGURATION -> "The app is missing its public Supabase configuration."
    SessionUnavailableReason.EXPIRED -> "Your saved session has expired. Please sign in again."
    SessionUnavailableReason.INVALID_CREDENTIALS -> "The email or password is incorrect."
    SessionUnavailableReason.UNKNOWN -> "Sign-in is temporarily unavailable. Please try again."
}
