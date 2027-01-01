package com.shadecode.student

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.Bitmap
import android.media.ExifInterface
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Book
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID
import java.util.Calendar
import java.io.IOException
import java.net.SocketTimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

class MainActivity : ComponentActivity() {
    private var notificationDestination by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        notificationDestination = intent.getStringExtra(NativeNotifications.KEY_DESTINATION)
        setContent { ShadecodeStudentNative(applicationContext, notificationDestination) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        notificationDestination = intent.getStringExtra(NativeNotifications.KEY_DESTINATION)
    }
}

@Composable
private fun ShadecodeStudentNative(context: Context, initialDestination: String?) {
    MaterialTheme(colorScheme = ShadeColorScheme, typography = ShadeTypography, shapes = ShadeShapes) {
        Surface(Modifier.fillMaxSize(), color = ShadeBackground) {
            val store = remember { NativeStore(context) }
            val scope = rememberCoroutineScope()
            var session by remember { mutableStateOf<NativeSession?>(null) }
            var restoring by remember { mutableStateOf(true) }
            LaunchedEffect(Unit) {
                session = withContext(Dispatchers.IO) { store.readSession() }
                NativeSyncWorker.schedule(context)
                restoring = false
            }
            when {
                restoring -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                session == null -> LoginScreen({ session = it }, store)
                else -> StudentShell(
                    session!!,
                    {
                        // Clear the durable login before returning to the sign-in screen.
                        // Keep this in the root callback so onboarding and every destination
                        // follow the same sign-out contract.
                        scope.launch {
                            val signedOutAccountId = session?.userId.orEmpty()
                            if (signedOutAccountId.isNotBlank()) {
                                NativeNotificationSyncWorker.cancel(context, signedOutAccountId)
                                NativeNotifications.cancelAccountReminders(context, signedOutAccountId)
                            }
                            withContext(Dispatchers.IO) { store.clearSession() }
                            session = null
                        }
                    },
                    store,
                    initialDestination,
                )
            }
        }
    }
}

@Composable
private fun NativeSetupScreen(
    session: NativeSession,
    profile: NativeProfile,
    api: NativeApi,
    sessionStore: NativeStore,
    onComplete: (NativeProfile) -> Unit,
    onSignOut: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var displayName by remember(profile.id) { mutableStateOf(profile.displayName.takeUnless { it == "Student" }.orEmpty()) }
    var studyLevel by remember(profile.id) { mutableStateOf(profile.studyLevel.takeUnless { it == "upper-secondary" }.orEmpty()) }
    var selectedCodes by remember(profile.id) { mutableStateOf(profile.subjects.map { NativeSubjectCatalog.codeFor(it) }.toSet()) }
    var search by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val filtered = remember(search) {
        NativeSubjectCatalog.all.distinctBy { it.code }.filter {
            search.isBlank() || it.label.contains(search, true) || it.group.contains(search, true)
        }
    }
    val stages = listOf("Primary", "Lower secondary", "O Level", "AS Level", "A Level", "University", "TVET / Polytechnic", "Independent study")
    val stageCodes = mapOf(
        "Primary" to "primary", "Lower secondary" to "lower-secondary", "O Level" to "o-level",
        "AS Level" to "as-level", "A Level" to "a-level", "University" to "university",
        "TVET / Polytechnic" to "tvet", "Independent study" to "independent"
    )

    Column(Modifier.fillMaxSize().background(ShadeBackground).navigationBarsPadding()) {
        Column(Modifier.fillMaxWidth().background(ShadeSurface).padding(horizontal = 24.dp, vertical = 22.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(48.dp).background(ShadePrimary.copy(alpha = 0.14f), RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
                    Text("S", color = ShadePrimary, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
                }
                Column {
                    Text("SHADECODE STUDENT", style = MaterialTheme.typography.labelLarge, color = ShadePrimary, fontWeight = FontWeight.Bold)
                    Text("Let’s set up your space", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                }
            }
            Spacer(Modifier.height(12.dp))
            Text("A few details help Cortex shape your learning workspace around your real subjects and study level.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                repeat(3) { index ->
                    Box(Modifier.weight(1f).height(4.dp).background(if (index < 3) ShadePrimary else ShadeSurface, RoundedCornerShape(8.dp)))
                }
            }
        }
        LazyColumn(
            Modifier.fillMaxSize().padding(horizontal = 20.dp),
            contentPadding = PaddingValues(top = 18.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                Text("01 · YOU", color = ShadePrimary, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                Text("What should we call you?", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                OutlinedTextField(
                    value = displayName, onValueChange = { displayName = it; error = null },
                    modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("Your name") },
                    placeholder = { Text("Name or nickname") }
                )
            }
            item {
                Spacer(Modifier.height(8.dp))
                Text("02 · YOUR STAGE", color = ShadePrimary, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                Text("Where are you studying?", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("Choose the closest match. You can change it later in Profile.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(8.dp))
                stages.chunked(2).forEach { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        row.forEach { stage ->
                            val code = stageCodes.getValue(stage)
                            val selected = studyLevel.equals(code, true)
                            androidx.compose.material3.FilterChip(
                                selected = selected,
                                onClick = { studyLevel = code; error = null },
                                label = { Text(stage) },
                                modifier = Modifier.weight(1f),
                            )
                        }
                        if (row.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }
            item {
                Spacer(Modifier.height(8.dp))
                Text("03 · YOUR SUBJECTS", color = ShadePrimary, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                Text("Build your subject list", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("${selectedCodes.size} selected · Search across sciences, languages, humanities, business, technology and more.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(
                    value = search, onValueChange = { search = it },
                    modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("Search all subjects") }
                )
            }
            items(filtered, key = { it.code }) { option ->
                Row(
                    Modifier.fillMaxWidth().background(ShadeSurface, RoundedCornerShape(14.dp)).padding(horizontal = 10.dp, vertical = 3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = option.code in selectedCodes,
                        onCheckedChange = { checked ->
                            selectedCodes = if (checked) selectedCodes + option.code else selectedCodes - option.code
                            error = null
                        }
                    )
                    Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
                        Text(option.label, fontWeight = FontWeight.SemiBold)
                        Text(option.group, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            item {
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Button(
                    onClick = {
                        if (studyLevel.isBlank()) { error = "Choose your study level to continue."; return@Button }
                        if (selectedCodes.isEmpty()) { error = "Choose at least one subject. You can add more later."; return@Button }
                        val updated = profile.copy(
                            displayName = displayName.trim().ifBlank { "Student" },
                            studyLevel = studyLevel,
                            subjects = selectedCodes.toList().sorted(),
                            onboardingCompleted = true,
                        )
                        saving = true
                        error = null
                        scope.launch {
                            try {
                                withContext(Dispatchers.IO) { api.saveLearnerProfile(session, updated) }
                                withContext(Dispatchers.IO) { sessionStore.saveProfile(updated) }
                                onComplete(updated)
                            } catch (e: Exception) {
                                error = e.message ?: "Setup could not be saved. Check your connection and try again."
                            } finally {
                                saving = false
                            }
                        }
                    },
                    enabled = !saving,
                    modifier = Modifier.fillMaxWidth().height(54.dp),
                ) {
                    if (saving) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                    else Text("Build my learning space")
                }
                TextButton(onClick = onSignOut, modifier = Modifier.fillMaxWidth()) { Text("Sign out") }
                Text("Subject selection personalizes the workspace. It does not mean every syllabus or topic is already verified.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
private fun LoginScreen(onSignedIn: (NativeSession) -> Unit, sessionStore: NativeStore) {
    val scope = rememberCoroutineScope(); val api = remember { NativeApi() }
    var email by remember { mutableStateOf("") }; var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }; var error by remember { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxSize().padding(28.dp).navigationBarsPadding(), verticalArrangement = Arrangement.Center) {
        Text("Shadecode", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
        Text("Student", style = MaterialTheme.typography.headlineMedium, color = ShadePrimary, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(12.dp)); Text("A native learning workspace built around you.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(32.dp))
        OutlinedTextField(email, { email = it; error = null }, label = { Text("Email") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(password, { password = it; error = null }, label = { Text("Password") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
        if (error != null) { Spacer(Modifier.height(10.dp)); Text(error!!, color = MaterialTheme.colorScheme.error) }
        Spacer(Modifier.height(20.dp))
        Button(onClick = {
            loading = true
            scope.launch {
                try {
                    val result = withContext(Dispatchers.IO) { api.signIn(email.trim(), password) }
                    withContext(Dispatchers.IO) { sessionStore.saveSession(result) }
                    NativeSyncWorker.schedule(sessionStore.context()); onSignedIn(result)
                } catch (e: Exception) { error = e.message ?: "Sign in failed." } finally { loading = false }
            }
        }, enabled = !loading && email.isNotBlank() && password.isNotBlank(), modifier = Modifier.fillMaxWidth().height(52.dp)) {
            if (loading) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp) else Text("Sign in")
        }
        Spacer(Modifier.height(12.dp)); Text("Native Android client. No WebView.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun StudentShell(session: NativeSession, onSignOut: () -> Unit, sessionStore: NativeStore, initialDestination: String?) {
    val appContext = LocalContext.current
    val api = remember { NativeApi() }; val database = remember(session.userId) { NativeDatabase.get(sessionStore.context(), session.userId) }
    var profile by remember { mutableStateOf<NativeProfile?>(null) }; var subjects by remember { mutableStateOf<List<NativeSubjectEntity>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }; var error by remember { mutableStateOf<String?>(null) }; var selected by remember(initialDestination) { mutableStateOf(initialDestination.toNativeDestinationIndex()) }
    var focusDuration by remember { mutableStateOf(25 * 60) }
    var focusSessionId by remember(session.userId) { mutableStateOf(UUID.randomUUID().toString()) }
    var focusRemaining by remember { mutableStateOf(25 * 60) }
    var focusRunning by remember { mutableStateOf(false) }
    var focusCompletionHandled by remember { mutableStateOf(false) }
    var focusStatus by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    // Re-enqueue durable work on app restart. This closes the small crash window
    // between persisting a queued operation and scheduling WorkManager.
    LaunchedEffect(session.userId) {
        val hasPending = withContext(Dispatchers.IO) {
            sessionStore.pendingOperations(session.userId).isNotEmpty()
        }
        if (hasPending) NativeSyncWorker.schedule(appContext)
        // Poll the durable notification inbox so device-level alerts still work
        // when remote FCM delivery is not configured or available.
        NativeNotificationSyncWorker.schedule(appContext, session.userId)
    }

    // Prefetch all selected-subject lessons automatically after onboarding.
    // Learners should not have to open every course once while online to make it
    // available offline later.
    LaunchedEffect(session.userId, subjects.map { it.id }) {
        if (subjects.isNotEmpty()) {
            NativeContentSyncWorker.schedule(appContext, session.userId)
        }
    }

    // Keep the countdown above tab navigation so learners can move into Learn without losing the sprint.
    LaunchedEffect(focusRunning) {
        while (focusRunning && focusRemaining > 0) {
            delay(1_000)
            if (focusRunning && focusRemaining > 0) focusRemaining -= 1
        }
        if (focusRemaining == 0) focusRunning = false
    }

    LaunchedEffect(focusRemaining) {
        if (focusRemaining == 0 && !focusCompletionHandled) {
            focusCompletionHandled = true
            focusRunning = false
            val minutes = (focusDuration / 60).coerceIn(1, 120)
            val earnedXp = if (minutes == 5 || minutes == 15) 0 else kotlin.math.round(minutes * 0.5).toInt()
            focusStatus = "Session complete. Saving progress…"
            scope.launch {
                try {
                    val result = withContext(Dispatchers.IO) {
                        api.completeFocusSession(session, focusSessionId, minutes, minutes.toString() + " min", earnedXp)
                    }
                    focusStatus = if (result.optBoolean("persisted", false)) "Session saved. XP awarded: " + result.optInt("xpAwarded", earnedXp) else "Session finished. Sync is pending."
                } catch (_: Exception) {
                    focusStatus = "Session finished, but sync failed. Check your connection."
                }
            }
        }
    }
    LaunchedEffect(session.accessToken) {
        subjects = withContext(Dispatchers.IO) { database.subjects().all() }
        profile = withContext(Dispatchers.IO) { sessionStore.readProfile(session.userId) }
        try {
            val loaded = withContext(Dispatchers.IO) { api.loadProfile(session) }
            profile = loaded
            withContext(Dispatchers.IO) { sessionStore.saveProfile(loaded) }
            val remoteSubjects = withContext(Dispatchers.IO) { api.loadSubjects(session, loaded) }
            // An explicitly empty profile is authoritative: remove stale cached subjects.
            // If the profile still selects subjects but the catalog has not synced yet,
            // preserve the offline cache until the next successful refresh.
            if (loaded.subjects.isEmpty() || remoteSubjects.isNotEmpty()) {
                withContext(Dispatchers.IO) {
                    database.subjects().replaceSnapshot(remoteSubjects)
                }
            }
            subjects = withContext(Dispatchers.IO) { database.subjects().all() }
            error = null
        } catch (e: Exception) { error = e.message ?: "Could not refresh your profile." } finally { loading = false }
    }
    if (!loading && profile != null && !profile!!.onboardingCompleted) {
        NativeSetupScreen(
            session = session,
            profile = profile!!,
            api = api,
            sessionStore = sessionStore,
            onComplete = { updated ->
                profile = updated
                scope.launch {
                    try {
                        val refreshed = withContext(Dispatchers.IO) { api.loadSubjects(session, updated) }
                        withContext(Dispatchers.IO) {
                            database.subjects().replaceSnapshot(refreshed)
                        }
                        subjects = withContext(Dispatchers.IO) { database.subjects().all() }
                    } catch (_: Exception) {
                        // The setup is saved; the normal shell can refresh the subject cache later.
                    }
                }
            },
            onSignOut = onSignOut,
        )
        return
    }

        StudentDestinationHost(
            selected = selected,
            initialRoute = initialDestination,
            session = session,
            api = api,
            profile = profile,
            subjects = subjects,
            loading = loading,
            error = error,
            focusDuration = focusDuration,
            focusRemaining = focusRemaining,
            focusRunning = focusRunning,
            focusStatus = focusStatus,
            database = database,
            sessionStore = sessionStore,
            onSelectDestination = { selected = it },
            onFocusDurationSelected = { seconds ->
                focusRunning = false
                focusCompletionHandled = false
                focusStatus = null
                focusDuration = seconds
                focusRemaining = seconds
                focusSessionId = UUID.randomUUID().toString()
            },
            onFocusToggle = {
                if (focusRemaining == 0) {
                    focusRemaining = focusDuration
                    focusCompletionHandled = false
                    focusStatus = null
                    focusSessionId = UUID.randomUUID().toString()
                }
                focusRunning = !focusRunning
            },
            onFocusReset = {
                focusRunning = false
                focusCompletionHandled = false
                focusStatus = null
                focusRemaining = focusDuration
                focusSessionId = UUID.randomUUID().toString()
            },
            onProfileSaved = { updated ->
                scope.launch {
                    profile = updated
                    try {
                        val remoteSubjects = withContext(Dispatchers.IO) { api.loadSubjects(session, updated) }
                        withContext(Dispatchers.IO) {
                            database.subjects().replaceSnapshot(remoteSubjects)
                        }
                        subjects = withContext(Dispatchers.IO) { database.subjects().all() }
                    } catch (e: Exception) {
                        error = "Profile saved. Subject list will refresh when you're online."
                    }
                }
            },
            onSignOut = {
                scope.launch { withContext(Dispatchers.IO) { sessionStore.clearSession() }; onSignOut() }
            },
        )
}

@Composable
internal fun NativeTimetableScreen(
    padding: PaddingValues,
    session: NativeSession,
    api: NativeApi,
    subjects: List<NativeSubjectEntity>,
) {
    var slots by remember(session.userId) { mutableStateOf<List<NativeTimetableSlot>>(emptyList()) }
    var loading by remember(session.userId) { mutableStateOf(true) }
    var saving by remember(session.userId) { mutableStateOf(false) }
    var error by remember(session.userId) { mutableStateOf<String?>(null) }
    var message by remember(session.userId) { mutableStateOf<String?>(null) }
    var selectedSubjects by remember(session.userId) { mutableStateOf<List<String>>(emptyList()) }
    var startTime by remember(session.userId) { mutableStateOf("08:00") }
    var duration by remember(session.userId) { mutableStateOf("60") }
    var breakDuration by remember(session.userId) { mutableStateOf("10") }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current.applicationContext
    val store = remember(context) { NativeStore(context) }

    LaunchedEffect(session.accessToken) {
        loading = true
        val cached = withContext(Dispatchers.IO) { store.readTimetable(session.userId) }
        if (cached.isNotEmpty()) {
            slots = cached
            message = "Showing your last saved timetable while we check for updates."
        }
        try {
            val latest = withContext(Dispatchers.IO) { api.loadTimetable(session) }
            slots = latest
            withContext(Dispatchers.IO) { store.saveTimetable(session.userId, latest) }
            error = null
            message = null
        } catch (e: Exception) {
            error = e.message ?: "Could not load your timetable."
            if (cached.isNotEmpty()) message = "Offline: showing the last timetable saved on this device. Changes may need syncing."
        } finally {
            loading = false
        }
    }
    LaunchedEffect(subjects) {
        if (selectedSubjects.isEmpty() && subjects.isNotEmpty()) {
            selectedSubjects = subjects.take(4).map { it.name }
        } else {
            selectedSubjects = selectedSubjects.filter { selected -> subjects.any { it.name == selected } }
        }
    }

    fun makeSchedule() {
        val length = duration.toIntOrNull()
        val breakLength = breakDuration.toIntOrNull()
        val timeParts = startTime.split(":")
        val startHour = timeParts.getOrNull(0)?.toIntOrNull()
        val startMinute = timeParts.getOrNull(1)?.toIntOrNull()
        if (selectedSubjects.isEmpty()) {
            error = "Choose at least one subject."
            return
        }
        if (length == null || length !in 1..240 || breakLength == null || breakLength !in 1..60) {
            error = "Study length must be 1–240 minutes and breaks must be 1–60 minutes."
            return
        }
        if (startHour == null || startHour !in 0..23 || startMinute == null || startMinute !in 0..59 || !startTime.matches(Regex("\\d{2}:\\d{2}"))) {
            error = "Enter a start time in 24-hour HH:MM format, for example 08:00."
            return
        }
        var cursor = startHour * 60 + startMinute
        val generated = mutableListOf<NativeTimetableSlot>()
        fun format(total: Int): String {
            val normalized = ((total % 1440) + 1440) % 1440
            return "%02d:%02d".format(normalized / 60, normalized % 60)
        }
        selectedSubjects.forEachIndexed { index, subject ->
            val end = cursor + length
            generated += NativeTimetableSlot("local-study-$index", subject, format(cursor), format(end), false)
            cursor = end
            if (index < selectedSubjects.lastIndex) {
                val breakEnd = cursor + breakLength
                generated += NativeTimetableSlot("local-break-$index", "Break", format(cursor), format(breakEnd), true)
                cursor = breakEnd
            }
        }
        slots = generated
        error = null
        message = "Schedule generated on this device. Save it to sync across Shadecode."
        scope.launch { withContext(Dispatchers.IO) { store.saveTimetable(session.userId, generated) } }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = PaddingValues(top = 18.dp, bottom = 24.dp),
    ) {
        item {
            Text("Your study plan", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(4.dp))
            Text("Build a timetable around the subjects you actually study. Saving replaces your current timetable atomically.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Choose subjects", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    if (subjects.isEmpty()) {
                        Text("Add your subjects in Profile before generating a timetable.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        subjects.forEach { subject ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(
                                    checked = selectedSubjects.contains(subject.name),
                                    onCheckedChange = { checked ->
                                        selectedSubjects = if (checked) selectedSubjects + subject.name else selectedSubjects - subject.name
                                        message = null
                                    },
                                )
                                Text(subject.name)
                            }
                        }
                    }
                    OutlinedTextField(
                        value = startTime,
                        onValueChange = { startTime = it; error = null },
                        label = { Text("Start time (24-hour)") },
                        placeholder = { Text("08:00") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(
                            value = duration,
                            onValueChange = { duration = it.filter(Char::isDigit).take(3); error = null },
                            label = { Text("Study minutes") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = breakDuration,
                            onValueChange = { breakDuration = it.filter(Char::isDigit).take(2); error = null },
                            label = { Text("Break minutes") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Button(onClick = { makeSchedule() }, modifier = Modifier.fillMaxWidth(), enabled = subjects.isNotEmpty()) {
                        Text("Generate timetable")
                    }
                    Button(
                        onClick = {
                            scope.launch {
                                saving = true
                                error = null
                                message = null
                                try {
                                    withContext(Dispatchers.IO) { store.saveTimetable(session.userId, slots) }
                                    withContext(Dispatchers.IO) { api.saveTimetable(session, slots) }
                                    slots = withContext(Dispatchers.IO) { api.loadTimetable(session) }
                                    withContext(Dispatchers.IO) { store.saveTimetable(session.userId, slots) }
                                    message = "Timetable saved and synced to your Shadecode account."
                                } catch (e: Exception) {
                                    withContext(Dispatchers.IO) { store.saveTimetable(session.userId, slots) }
                                    if (isRetryableSyncFailure(e)) {
                                        withContext(Dispatchers.IO) {
                                            val queuedSlots = org.json.JSONArray()
                                            slots.forEach { slot ->
                                                queuedSlots.put(
                                                    org.json.JSONObject()
                                                        .put("id", slot.id)
                                                        .put("subject", slot.subject)
                                                        .put("startTime", slot.startTime)
                                                        .put("endTime", slot.endTime)
                                                        .put("isBreak", slot.isBreak),
                                                )
                                            }
                                            store.enqueuePendingOperation(
                                                session.userId,
                                                "timetable_replace",
                                                org.json.JSONObject().put("slots", queuedSlots),
                                            )
                                        }
                                        NativeSyncWorker.schedule(context)
                                        error = null
                                        message = "Timetable saved on this device. Sync is queued for when your connection returns."
                                    } else {
                                        error = "Could not sync the timetable. Your local copy is safe, but the server rejected the change. Check your access and try again."
                                    }
                                } finally {
                                    saving = false
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        enabled = slots.isNotEmpty() && !loading && !saving,
                    ) { Text(if (saving) "Saving…" else "Save and sync timetable") }
                    if (loading) CircularProgressIndicator()
                    error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    message?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
                }
            }
        }
        if (!loading && error == null && slots.isEmpty()) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Your timetable is empty", fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(4.dp))
                        Text("Choose subjects above and generate your first schedule.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
        item { Text("Schedule", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        items(slots, key = { it.id }) { slot ->
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Row(
                    Modifier.fillMaxWidth().padding(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.width(94.dp)) {
                        Text(slot.startTime.take(5), fontWeight = FontWeight.Bold, color = ShadePrimary)
                        Text(slot.endTime.take(5), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(slot.subject, fontWeight = FontWeight.SemiBold)
                        Text(if (slot.isBreak) "Break" else "Study session", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

@Composable
internal fun DashboardScreen(padding: PaddingValues, session: NativeSession, api: NativeApi, database: NativeDatabase, profile: NativeProfile?, subjects: List<NativeSubjectEntity>, loading: Boolean, error: String?, onOpenExamHub: () -> Unit, onOpenExamSimulation: () -> Unit, onOpenVirtualLab: () -> Unit, onOpenTasks: () -> Unit, onOpenLearn: () -> Unit, onOpenTopic: (String, String) -> Unit, onResumeLesson: (NativeLessonEntity) -> Unit) {
    var tasks by remember { mutableStateOf<List<NativeTask>>(emptyList()) }
    var subjectProgress by remember(session.userId) { mutableStateOf<Map<String, Pair<Int, Int>>>(emptyMap()) }
    var recentLesson by remember(session.userId) { mutableStateOf<NativeLessonEntity?>(null) }
    var recentLessons by remember(session.userId) { mutableStateOf<List<NativeLessonEntity>>(emptyList()) }
    var recentLessonProgress by remember(session.userId) { mutableStateOf<Map<String, Float>>(emptyMap()) }
    var upcomingExams by remember(session.userId) { mutableStateOf<List<NativeUpcomingExam>>(emptyList()) }
    var examPerformance by remember(session.userId) { mutableStateOf<NativeExamPerformanceSummary?>(null) }
    var examPerformanceLoading by remember(session.userId) { mutableStateOf(true) }
    var examPerformanceUnavailable by remember(session.userId) { mutableStateOf(false) }
    var upcomingExamsLoading by remember(session.userId) { mutableStateOf(true) }
    var upcomingExamsOffline by remember(session.userId) { mutableStateOf(false) }
    var streakSummary by remember(session.userId) { mutableStateOf<NativeStreakSummary?>(null) }
    var streakLoading by remember(session.userId) { mutableStateOf(true) }
    var streakUnavailable by remember(session.userId) { mutableStateOf(false) }
    var streakOffline by remember(session.userId) { mutableStateOf(false) }
    var retentionRiskTopics by remember(session.userId) { mutableStateOf<List<NativeRetentionRiskTopic>>(emptyList()) }
    var retentionRiskLoading by remember(session.userId) { mutableStateOf(true) }
    var retentionRiskUnavailable by remember(session.userId) { mutableStateOf(false) }
    var weeklyGoal by remember(session.userId) { mutableStateOf<NativeWeeklyGoalSummary?>(null) }
    var weeklyGoalLoading by remember(session.userId) { mutableStateOf(true) }
    var weeklyGoalOffline by remember(session.userId) { mutableStateOf(false) }
    var weeklyGoalSaving by remember(session.userId) { mutableStateOf(false) }
    var weeklyGoalEditing by remember(session.userId) { mutableStateOf(false) }
    var weeklyGoalHours by remember(session.userId) { mutableStateOf(5f) }
    var weeklyGoalError by remember(session.userId) { mutableStateOf<String?>(null) }
    var showExportMenu by remember(session.userId) { mutableStateOf(false) }
    var taskTitle by remember { mutableStateOf("") }
    var taskDescription by remember { mutableStateOf("") }
    var selectedTaskSubjectId by remember { mutableStateOf<String?>(null) }
    var tasksLoading by remember { mutableStateOf(false) }
    var taskMessage by remember { mutableStateOf<String?>(null) }
    val taskScope = rememberCoroutineScope()
    val context = LocalContext.current.applicationContext
    val store = remember(context) { NativeStore(context) }
    var dashboardRefreshCycle by remember(session.userId) { mutableStateOf(0) }

    LaunchedEffect(subjects, session.userId, dashboardRefreshCycle) {
        if (selectedTaskSubjectId == null || subjects.none { it.id == selectedTaskSubjectId }) selectedTaskSubjectId = subjects.firstOrNull()?.id
        subjectProgress = withContext(Dispatchers.IO) {
            val records = database.progress().allForAccount(session.userId)
            val cachedLessons = database.lessons().all().associateBy { it.id }
            val unfinishedRecent = records.asSequence()
                .filter { !it.completed && it.progress > 0f }
                .mapNotNull { cachedLessons[it.lessonId] }
                .distinctBy { it.id }
                .take(3)
                .toList()
            recentLessons = unfinishedRecent
            recentLessonProgress = records.associate { it.lessonId to it.progress.coerceIn(0f, 1f) }
            recentLesson = unfinishedRecent.firstOrNull()
            subjects.associate { subject ->
                val total = database.lessons().forSubject(subject.id).size
                val completed = records.count {
                    it.subjectId == subject.id && (it.completed || it.progress >= 0.999f)
                }
                subject.id to (completed to total)
            }
        }
    }

    LaunchedEffect(session.accessToken, dashboardRefreshCycle) {
        tasksLoading = true
        val cached = withContext(Dispatchers.IO) { store.readTasks(session.userId) }
        if (cached.isNotEmpty()) {
            tasks = cached
            taskMessage = "Showing tasks last saved on this device."
        }
        try {
            val latest = withContext(Dispatchers.IO) { api.loadTasks(session) }
            tasks = latest
            withContext(Dispatchers.IO) { store.saveTasks(session.userId, latest) }
            taskMessage = null
        } catch (_: Exception) {
            taskMessage = if (cached.isNotEmpty()) {
                "Offline: showing cached tasks. New changes require a connection."
            } else {
                "Tasks could not sync. Your other study tools remain available."
            }
        } finally {
            tasksLoading = false
        }
    }

    LaunchedEffect(session.accessToken, dashboardRefreshCycle) {
        weeklyGoalLoading = true
        weeklyGoalError = null
        val cached = withContext(Dispatchers.IO) { store.readWeeklyGoalSummary(session.userId) }
        if (cached != null) {
            weeklyGoal = cached
            weeklyGoalOffline = true
            weeklyGoalLoading = false
            cached.weeklyGoalMinutes?.let { weeklyGoalHours = (it / 60f).coerceIn(1f, 30f) }
        }
        try {
            val summary = withContext(Dispatchers.IO) { api.loadWeeklyGoal(session) }
            weeklyGoal = summary
            withContext(Dispatchers.IO) { store.saveWeeklyGoalSummary(session.userId, summary) }
            weeklyGoalOffline = false
            summary.weeklyGoalMinutes?.let { weeklyGoalHours = (it / 60f).coerceIn(1f, 30f) }
        } catch (e: Exception) {
            weeklyGoalError = e.message ?: "Weekly goal could not load."
            weeklyGoalOffline = cached != null
        } finally {
            weeklyGoalLoading = false
        }
    }

    LaunchedEffect(session.accessToken, dashboardRefreshCycle) {
        retentionRiskLoading = true
        retentionRiskUnavailable = false
        try {
            retentionRiskTopics = withContext(Dispatchers.IO) { api.loadRetentionRiskTopics(session) }
        } catch (_: Exception) {
            retentionRiskUnavailable = true
        } finally {
            retentionRiskLoading = false
        }
    }

    LaunchedEffect(session.accessToken, dashboardRefreshCycle) {
        streakLoading = true
        streakUnavailable = false
        val cached = withContext(Dispatchers.IO) { store.readStreakSummary(session.userId) }
        if (cached != null) {
            streakSummary = cached
            streakOffline = true
            streakLoading = false
        }
        try {
            val latest = withContext(Dispatchers.IO) { api.loadStreakSummary(session) }
            streakSummary = latest
            withContext(Dispatchers.IO) { store.saveStreakSummary(session.userId, latest) }
            streakOffline = false
        } catch (_: Exception) {
            streakUnavailable = cached == null
            streakOffline = cached != null
        } finally {
            streakLoading = false
        }
    }

    LaunchedEffect(session.accessToken, dashboardRefreshCycle) {
        examPerformanceLoading = true
        examPerformanceUnavailable = false
        try {
            examPerformance = withContext(Dispatchers.IO) { api.loadExamPerformanceSummary(session) }
        } catch (_: Exception) {
            examPerformanceUnavailable = true
        } finally {
            examPerformanceLoading = false
        }
    }

    LaunchedEffect(session.accessToken, dashboardRefreshCycle) {
        upcomingExamsLoading = true
        val cached = withContext(Dispatchers.IO) { store.readUpcomingExams(session.userId) }
        if (cached.isNotEmpty()) {
            upcomingExams = cached
            upcomingExamsOffline = true
        }
        try {
            val latest = withContext(Dispatchers.IO) { api.loadUpcomingExams(session) }
            upcomingExams = latest
            withContext(Dispatchers.IO) { store.saveUpcomingExams(session.userId, latest) }
            upcomingExamsOffline = false
        } catch (_: Exception) {
            upcomingExamsOffline = cached.isNotEmpty()
        } finally {
            upcomingExamsLoading = false
        }
    }

    val dailyGoals = remember(upcomingExams, recentLesson) {
        buildNativeDailyGoals(
            upcomingExams,
            recentLesson?.let { NativeDailyLesson(it.id, it.title, subjects.firstOrNull { subject -> subject.id == it.subjectId }?.name ?: "Saved lesson", it.progress) },
        )
    }

    LazyColumn(Modifier.fillMaxSize().padding(padding).padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Spacer(Modifier.height(18.dp)); Text("Good to see you.", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text(profile?.displayName ?: "Student", color = ShadePrimary, style = MaterialTheme.typography.titleLarge)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { dashboardRefreshCycle += 1 }) { Text("Refresh dashboard") }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Exam performance", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    when {
                        examPerformanceLoading -> Text("Loading saved exam results…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        examPerformanceUnavailable -> Text("Exam results could not sync. No score has been estimated.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        examPerformance == null -> Text("No exam results saved yet. Complete or record an exam to see your performance here.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        else -> {
                            val performance = examPerformance!!
                            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                                Column {
                                    Text("${performance.averagePercentage}%", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                                    Text("Overall average", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text("${performance.recentAveragePercentage}%", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                                    Text("Recent average", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                }
                            }
                            Text("${performance.examCount} saved exam result${if (performance.examCount == 1) "" else "s"}", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Study streak", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    when {
                        streakLoading -> Text("Checking your study streak…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        streakUnavailable -> Text("Your streak could not sync. Other dashboard data is still available.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        else -> {
                            val streak = streakSummary ?: NativeStreakSummary(0, 0, true)
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("🔥", style = MaterialTheme.typography.headlineMedium)
                                Column(Modifier.weight(1f)) {
                                    Text("${streak.currentStreak} day${if (streak.currentStreak == 1) "" else "s"}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                                    if (streakOffline) Text("Saved on this device · may be out of date", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                    Text(
                                        if (streak.longestStreak > streak.currentStreak) "Personal best: ${streak.longestStreak} days" else if (streak.currentStreak > 0) "Your personal best run" else "Study today to start a new streak",
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        style = MaterialTheme.typography.bodySmall,
                                    )
                                }
                                Text(
                                    if (streak.freezeAvailable) "Freeze ready" else "Freeze used",
                                    color = if (streak.freezeAvailable) ShadePrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.labelMedium,
                                )
                            }
                        }
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Weekly study goal", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                            Text(if (weeklyGoalOffline) "Focused study time this week · saved snapshot" else "Focused study time this week", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                        }
                        if (weeklyGoal?.weeklyGoalMinutes != null && !weeklyGoalEditing) {
                            TextButton(onClick = { weeklyGoalEditing = true }) { Text("Edit") }
                        }
                    }
                    when {
                        weeklyGoalLoading -> Text("Loading focused study time…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        weeklyGoalError != null && weeklyGoal == null -> Text(weeklyGoalError!!, color = MaterialTheme.colorScheme.error)
                        weeklyGoalEditing -> {
                            Text("${weeklyGoalHours.toInt()} hours per week", fontWeight = FontWeight.SemiBold)
                            androidx.compose.material3.Slider(
                                value = weeklyGoalHours,
                                onValueChange = { weeklyGoalHours = it },
                                valueRange = 1f..30f,
                                steps = 28,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                Button(
                                    onClick = {
                                        weeklyGoalSaving = true
                                        weeklyGoalError = null
                                        taskScope.launch {
                                            try {
                                                val saved = withContext(Dispatchers.IO) { api.saveWeeklyGoal(session, weeklyGoalHours.toInt() * 60) }
                                                weeklyGoal = saved
                                                withContext(Dispatchers.IO) { store.saveWeeklyGoalSummary(session.userId, saved) }
                                                weeklyGoalOffline = false
                                                weeklyGoalEditing = false
                                            } catch (e: Exception) {
                                                weeklyGoalError = e.message ?: "Weekly goal could not be saved."
                                            } finally {
                                                weeklyGoalSaving = false
                                            }
                                        }
                                    },
                                    enabled = !weeklyGoalSaving,
                                    modifier = Modifier.weight(1f),
                                ) { Text(if (weeklyGoalSaving) "Saving…" else if (weeklyGoal?.weeklyGoalMinutes == null) "Set goal" else "Update goal") }
                                OutlinedButton(onClick = { weeklyGoalEditing = false }, enabled = !weeklyGoalSaving) { Text("Cancel") }
                            }
                        }
                        else -> {
                            val goal = weeklyGoal ?: NativeWeeklyGoalSummary(null, 0, null, false, false, false)
                            if (goal.weeklyGoalMinutes != null) {
                                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                                    Text("${goal.minutesThisWeek}m", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                                    Text("of ${goal.weeklyGoalMinutes}m goal", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                }
                                LinearProgressIndicator(
                                    progress = { (goal.percentComplete ?: 0) / 100f },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Text(
                                    when {
                                        goal.goalMet -> "Goal reached this week 🎉"
                                        goal.goalSourceHistory -> "Target based on your recent focus sessions"
                                        else -> "Keep building your focused-study time."
                                    },
                                    color = if (goal.goalMet) ShadePrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            } else {
                                Text(
                                    if (goal.minutesThisWeek > 0) "${goal.minutesThisWeek}m focused this week. Set a target to track your progress." else "Your target appears after a couple of focus sessions, or set one yourself.",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.bodySmall,
                                )
                                OutlinedButton(onClick = { weeklyGoalEditing = true }, modifier = Modifier.fillMaxWidth()) { Text("Set my own goal") }
                            }
                            weeklyGoalError?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                        }
                    }
                }
            }
        }
        item { Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Today's goals", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                when {
                    upcomingExamsLoading && dailyGoals.isEmpty() -> Text("Building goals from your saved study data…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    dailyGoals.isEmpty() -> Text("No evidence-backed goals yet. Start a lesson or add an upcoming exam to build your plan.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    else -> dailyGoals.forEach { goal ->
                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Text(goal.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            Text(goal.detail, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                            when (goal.kind) {
                                NativeDailyGoalKind.EXAM_PREP -> Button(onClick = onOpenExamSimulation, modifier = Modifier.fillMaxWidth()) { Text("Practise") }
                                NativeDailyGoalKind.RESUME_LESSON -> Button(
                                    onClick = { recentLesson?.takeIf { it.id == goal.lessonId }?.let(onResumeLesson) },
                                    modifier = Modifier.fillMaxWidth(),
                                ) { Text("Continue lesson") }
                            }
                        }
                    }
                }
                if (upcomingExamsOffline && upcomingExams.isNotEmpty()) {
                    Text(
                        "Offline: showing exam dates saved on this device.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                Text(
                    "Goals use saved exam dates and lesson progress. Evidence-based review and Cortex-ranked recommendations are not connected here yet.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        } }
        item {
            val nextTask = tasks.firstOrNull { !it.completed }
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Your next step", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    if (nextTask != null) {
                        Text("Pick up this task", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(nextTask.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        if (nextTask.dueDate != null) {
                            Text("Due " + nextTask.dueDate.take(10), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                        }
                        Button(onClick = onOpenTasks, modifier = Modifier.fillMaxWidth()) { Text("Open task") }
                    } else {
                        Text(
                            if (tasksLoading) "Checking your tasks. You can still continue a lesson while they load."
                            else "No unfinished tasks. Pick up a lesson and keep building your learning progress.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Button(onClick = onOpenLearn, modifier = Modifier.fillMaxWidth()) { Text("Continue learning") }
                    }
                }
            }
        }
        if (recentLessons.isNotEmpty()) item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Recently touched", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    recentLessons.forEach { lesson ->
                        val progress = recentLessonProgress[lesson.id] ?: lesson.progress
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(lesson.title, fontWeight = FontWeight.SemiBold)
                                Text(
                                    "${subjects.firstOrNull { it.id == lesson.subjectId }?.name ?: "Subject"} · ${(progress * 100).toInt()}% complete",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                            TextButton(onClick = { onResumeLesson(lesson) }) { Text("Resume") }
                        }
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Focus area", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text(
                        "Topics ranked by assessed mastery, time since review and downward trend.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    when {
                        retentionRiskLoading -> Text("Checking assessed topics…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        retentionRiskUnavailable -> Text("Topic risk could not sync. No score has been guessed.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        retentionRiskTopics.isEmpty() -> Text("No assessed topics currently cross the retention-risk threshold.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        else -> retentionRiskTopics.forEach { topic ->
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(topic.topic, fontWeight = FontWeight.SemiBold)
                                        Text(topic.subject, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                    }
                                    Text("${topic.riskScore}/100 risk", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelMedium)
                                }
                                Text(
                                    "${topic.masteryScore}% mastery · last reviewed ${topic.daysSinceReview} day${if (topic.daysSinceReview == 1) "" else "s"} ago",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.bodySmall,
                                )
                                OutlinedButton(onClick = { onOpenTopic(topic.subject, topic.topic) }, modifier = Modifier.fillMaxWidth()) { Text("Review this topic") }
                            }
                        }
                    }
                    Text(
                        "Risk is a prioritisation heuristic, not a prediction of exam performance.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Upcoming exams", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    when {
                        upcomingExamsLoading -> Text("Checking your exam schedule…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        upcomingExams.isNotEmpty() -> upcomingExams.forEach { exam ->
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(exam.subject, modifier = Modifier.weight(1f), fontWeight = FontWeight.Medium)
                                Text(exam.examDate, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        upcomingExamsOffline -> Text(
                            "Your exam schedule could not sync. Check your connection to refresh it.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        else -> Text(
                            "No upcoming exams are scheduled on your account.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
        item { NativeCortexInsightsCard(session) }
        item { NativeLearningAnalyticsCard(database, session, subjects) }
        item { NativeExamHubEntryCard(subjects, onOpenExamHub) }
        item { NativeExamSimulationEntryCard(subjects, onOpenExamSimulation) }
        item { NativeVirtualLabEntryCard(onOpenVirtualLab) }
        item {
            Box {
                OutlinedButton(
                    onClick = { showExportMenu = true },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Export progress summary") }
                androidx.compose.material3.DropdownMenu(
                    expanded = showExportMenu,
                    onDismissRequest = { showExportMenu = false },
                ) {
                    NativeProgressExportFormat.values().forEach { format ->
                        androidx.compose.material3.DropdownMenuItem(
                            text = { Text("Export as ${format.name}") },
                            onClick = {
                                showExportMenu = false
                                val exportData = NativeProgressExportData(
                                    learner = profile?.displayName?.ifBlank { "Student" } ?: "Student",
                                    generatedAt = java.time.Instant.now().toString(),
                                    weeklyFocusMinutes = weeklyGoal?.minutesThisWeek ?: 0,
                                    weeklyGoalMinutes = weeklyGoal?.weeklyGoalMinutes,
                                    subjects = subjects.map { subject ->
                                        val (done, total) = subjectProgress[subject.id] ?: (0 to 0)
                                        NativeProgressExportSubject(subject.name, done, total)
                                    },
                                    upcomingExams = upcomingExams.map { NativeProgressExportExam(it.subject, it.examDate) },
                                )
                                val send = NativeProgressExporter.createShareIntent(context, exportData, format)
                                context.startActivity(
                                    Intent.createChooser(send, "Export progress as ${format.name}")
                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                )
                            },
                        )
                    }
                }
            }
        }
        item { Text("My subjects", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
        if (subjects.isEmpty()) item { Text("No subjects selected yet. Complete onboarding to start learning.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        else items(subjects) { subject ->
            SubjectRow(subject.name, subjectProgress[subject.id])
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("My tasks", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text("Keep the next small step visible. Tasks are shared with your Shadecode account.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    OutlinedButton(onClick = onOpenTasks, modifier = Modifier.fillMaxWidth()) { Text("Open full task list") }
                    Text("Subject", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                    if (subjects.isEmpty()) {
                        Text("Add subjects in Profile before creating subject tasks.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            subjects.forEach { subject ->
                                androidx.compose.material3.FilterChip(
                                    selected = selectedTaskSubjectId == subject.id,
                                    onClick = { selectedTaskSubjectId = subject.id },
                                    label = { Text(subject.name, maxLines = 1) },
                                )
                            }
                        }
                    }
                    OutlinedTextField(
                        value = taskTitle,
                        onValueChange = { taskTitle = it; taskMessage = null },
                        label = { Text("New task") },
                        placeholder = { Text("e.g. Finish Physics wave questions") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = taskDescription,
                        onValueChange = { taskDescription = it },
                        label = { Text("Notes (optional)") },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 2,
                        maxLines = 3,
                    )
                    Button(
                        onClick = {
                            val title = taskTitle.trim()
                            if (title.isEmpty()) {
                                taskMessage = "Enter a task title first."
                            } else {
                                taskScope.launch {
                                    try {
                                        try {
                                            val created = withContext(Dispatchers.IO) { api.createTask(session, title, taskDescription, selectedTaskSubjectId.orEmpty()) }
                                            tasks = (tasks + created).sortedBy { it.dueDate.orEmpty() }
                                            withContext(Dispatchers.IO) { store.saveTasks(session.userId, tasks) }
                                            taskMessage = "Task saved and synced."
                                        } catch (networkError: Exception) {
                                            if (!isRetryableSyncFailure(networkError)) throw networkError
                                            val localId = "local-task-${UUID.randomUUID()}"
                                            val localTask = NativeTask(localId, selectedTaskSubjectId.orEmpty(), title, taskDescription.trim(), null, false)
                                            tasks = (tasks + localTask).sortedBy { it.dueDate.orEmpty() }
                                            withContext(Dispatchers.IO) {
                                                store.saveTasks(session.userId, tasks)
                                                store.enqueuePendingOperation(
                                                    session.userId,
                                                    "task_create",
                                                    org.json.JSONObject()
                                                        .put("localId", localId)
                                                        .put("title", title)
                                                        .put("description", taskDescription)
                                                        .put("subjectId", selectedTaskSubjectId.orEmpty()),
                                                )
                                            }
                                            NativeSyncWorker.schedule(context)
                                            taskMessage = "Saved on this device. It will sync when your connection returns."
                                        }
                                        taskTitle = ""
                                        taskDescription = ""
                                    } catch (_: Exception) {
                                        taskMessage = "Task could not be saved. Check your connection and permissions."
                                    }
                                }
                            }
                        },
                        enabled = taskTitle.isNotBlank() && !tasksLoading && selectedTaskSubjectId != null,
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Add task") }
                    if (tasksLoading) Text("Loading tasks…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (tasks.isEmpty() && !tasksLoading) Text("No tasks yet. Add one small next step above.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    tasks.take(3).forEach { task ->
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(
                                checked = task.completed,
                                onCheckedChange = { checked ->
                                    if (checked && !task.completed) {
                                        tasks = tasks.map { if (it.id == task.id) it.copy(completed = true) else it }
                                        taskScope.launch {
                                            try {
                                                withContext(Dispatchers.IO) { api.completeTask(session, task.id) }
                                                withContext(Dispatchers.IO) { store.saveTasks(session.userId, tasks) }
                                                taskMessage = "Task completed and synced."
                                            } catch (syncError: Exception) {
                                                if (isRetryableSyncFailure(syncError)) {
                                                    withContext(Dispatchers.IO) {
                                                        store.saveTasks(session.userId, tasks)
                                                        store.enqueuePendingOperation(
                                                            session.userId,
                                                            "task_complete",
                                                            org.json.JSONObject().put("taskId", task.id),
                                                        )
                                                    }
                                                    NativeSyncWorker.schedule(context)
                                                    taskMessage = "Completion saved on this device. It will sync when your connection returns."
                                                } else {
                                                    tasks = tasks.map { if (it.id == task.id) it.copy(completed = false) else it }
                                                    taskMessage = "Could not complete this task. Check your permissions and try again."
                                                }
                                            }
                                        }
                                    }
                                },
                            )
                            Spacer(Modifier.width(8.dp))
                            Column(Modifier.weight(1f)) {
                                Text(task.title, fontWeight = FontWeight.SemiBold)
                                if (task.description.isNotBlank()) Text(task.description, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                if (task.dueDate != null) Text("Due " + task.dueDate.take(10), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                    if (tasks.size > 3) {
                        Text(
                            "Showing 3 of ${tasks.size} tasks. Open the full list to see everything.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    taskMessage?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }
        }
    }
}

@Composable
private fun SubjectRow(subject: String, progress: Pair<Int, Int>?) {
    val completed = progress?.first ?: 0
    val total = progress?.second ?: 0
    val fraction = if (total > 0) (completed.toFloat() / total).coerceIn(0f, 1f) else 0f
    Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = RoundedCornerShape(16.dp)) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(40.dp).background(ShadePrimary.copy(alpha = 0.14f), RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) { Icon(Icons.Default.Book, null, tint = ShadePrimary) }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(subject.replace('_', ' ').replaceFirstChar { it.uppercase() }, fontWeight = FontWeight.SemiBold)
                    Text(
                        if (total > 0) "$completed of $total lessons completed" else "Lesson progress will appear after this subject syncs",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (total > 0) Text("${(fraction * 100).toInt()}%", fontWeight = FontWeight.Bold, color = ShadePrimary)
            }
            if (total > 0) {
                LinearProgressIndicator(progress = { fraction }, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
internal fun LearnNativeScreen(
    padding: PaddingValues,
    session: NativeSession,
    profile: NativeProfile?,
    subjects: List<NativeSubjectEntity>,
    database: NativeDatabase,
    api: NativeApi,
    sessionStore: NativeStore,
    resumeLesson: NativeLessonEntity? = null,
    onResumeLessonConsumed: () -> Unit = {},
    topicRequest: Pair<String, String>? = null,
    onTopicRequestConsumed: () -> Unit = {},
) {
    val context = LocalContext.current
    val cortex = remember { NativeCortexOrchestrator() }
    var selectedSubjectId by remember { mutableStateOf(resumeLesson?.subjectId) }
    var lessons by remember { mutableStateOf<List<NativeLessonEntity>>(emptyList()) }
    var activeLesson by remember { mutableStateOf(resumeLesson) }
    var refreshing by remember { mutableStateOf(false) }; var offline by remember { mutableStateOf(false) }
    var localAvailable by remember { mutableStateOf(false) }
    var localTopic by remember { mutableStateOf(topicRequest?.second.orEmpty()) }
    var generating by remember { mutableStateOf(false) }
    var regeneratingActiveLesson by remember { mutableStateOf(false) }
    var generationMessage by remember { mutableStateOf<String?>(null) }
    var retryLessonSync by remember { mutableStateOf<NativeLessonEntity?>(null) }
    var retryingLessonSync by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    DisposableEffect(cortex) { onDispose { cortex.close() } }
    LaunchedEffect(Unit) {
        localAvailable = withContext(Dispatchers.IO) { cortex.warmLocalModel() }
    }
    LaunchedEffect(resumeLesson?.id) {
        if (resumeLesson != null) {
            selectedSubjectId = resumeLesson.subjectId
            activeLesson = resumeLesson
            onResumeLessonConsumed()
        }
    }
    LaunchedEffect(subjects) { if (selectedSubjectId == null || subjects.none { it.id == selectedSubjectId }) selectedSubjectId = subjects.firstOrNull()?.id }
    LaunchedEffect(topicRequest, subjects) {
        val requestedSubject = topicRequest?.first ?: return@LaunchedEffect
        subjects.firstOrNull { it.name.equals(requestedSubject, true) }?.let { selectedSubjectId = it.id }
    }
    LaunchedEffect(selectedSubjectId, topicRequest) {
        val subjectId = selectedSubjectId ?: return@LaunchedEffect
        lessons = withContext(Dispatchers.IO) { database.lessons().forSubject(subjectId) }; refreshing = true
        try {
            val remote = withContext(Dispatchers.IO) { api.loadLessons(session, subjectId) }
            withContext(Dispatchers.IO) {
                // Replace the remote snapshot atomically, including an authoritative
                // empty response. Local lessons survive; failed requests never reach
                // this point and leave the existing cache untouched.
                database.lessons().replaceRemoteSubject(subjectId, remote)
            }
            lessons = withContext(Dispatchers.IO) { database.lessons().forSubject(subjectId) }
            offline = false
        } catch (_: Exception) { offline = true } finally { refreshing = false }
        val requestedTopic = topicRequest?.second?.trim().orEmpty()
        if (topicRequest != null) {
            val resolution = resolveNativeTopicReview(
                selectedSubjectName = subjects.firstOrNull { it.id == subjectId }?.name,
                requestedSubjectName = topicRequest.first,
                requestedTopic = requestedTopic,
                lessons = lessons.map { it.topic to it.title },
            )
            if (resolution != null) {
                resolution.matchedLessonIndex?.let { index -> activeLesson = lessons[index] }
                resolution.generationTopic?.let { localTopic = it }
                onTopicRequestConsumed()
            }
        }
    }
    if (activeLesson != null) {
        val currentLesson = activeLesson!!
        NativeLessonReader(
            context = context,
            session = session,
            lesson = currentLesson,
            database = database,
            api = api,
            regenerating = regeneratingActiveLesson,
            onRegenerate = {
                if (regeneratingActiveLesson) return@NativeLessonReader
                val lessonSubject = subjects.firstOrNull { it.id == currentLesson.subjectId }
                if (lessonSubject == null) {
                    generationMessage = "This lesson's subject is no longer available in your profile."
                } else {
                    regeneratingActiveLesson = true
                    scope.launch {
                        try {
                            val rebuilt = withContext(Dispatchers.IO) {
                                cortex.generateLesson(
                                    session = session,
                                    subjectId = currentLesson.subjectId,
                                    subject = lessonSubject.name,
                                    topic = currentLesson.topic.ifBlank { currentLesson.title },
                                    level = profile?.studyLevel.orEmpty(),
                                )
                            } ?: throw IllegalStateException("Cortex could not rebuild this lesson. Your saved copy has been kept.")
                            val saved = rebuilt.copy(
                                id = currentLesson.id,
                                subjectId = currentLesson.subjectId,
                                progress = currentLesson.progress,
                            )
                            val cloudBacked = isCloudBackedNativeLessonId(saved.id)
                            if (cloudBacked) {
                                withContext(Dispatchers.IO) {
                                    sessionStore.enqueuePendingOperation(
                                        session.userId,
                                        "lesson_create",
                                        buildNativeLessonSyncPayload(saved).toJson(),
                                    )
                                }
                                NativeSyncWorker.schedule(context)
                            }
                            withContext(Dispatchers.IO) {
                                database.lessons().replaceAll(listOf(saved))
                            }
                            lessons = withContext(Dispatchers.IO) {
                                database.lessons().forSubject(saved.subjectId)
                            }
                            activeLesson = saved
                            generationMessage = if (cloudBacked) {
                                "Lesson rebuilt and saved. Cloud sync is queued safely."
                            } else {
                                "Lesson rebuilt on this device and saved for offline study."
                            }
                        } catch (error: Exception) {
                            generationMessage = error.message ?: "Cortex could not rebuild this lesson."
                        } finally {
                            regeneratingActiveLesson = false
                        }
                    }
                }
            },
            onBack = { activeLesson = null },
        )
        return
    }
    LazyColumn(Modifier.fillMaxSize().padding(padding).padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Spacer(Modifier.height(18.dp))
            Text("Learn", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text("Your courses, guided lessons and saved study material.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (offline) {
                Text(
                    "Offline library · showing lessons saved on this device",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(top = 6.dp),
                )
            }
        }
        if (subjects.isEmpty()) item { Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) { Text("No subjects are configured for this account yet. Complete onboarding first.", Modifier.padding(20.dp)) } }
        else {
            item {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Your subjects", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Text("${subjects.size} selected", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    subjects.forEach { subject ->
                        androidx.compose.material3.FilterChip(
                            selected = subject.id == selectedSubjectId,
                            onClick = { selectedSubjectId = subject.id },
                            label = { Text(subject.name, maxLines = 1) },
                            leadingIcon = if (subject.id == selectedSubjectId) {
                                { Icon(Icons.Default.Book, contentDescription = null, modifier = Modifier.size(16.dp)) }
                            } else null,
                        )
                    }
                }
            }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                    Column(Modifier.padding(18.dp)) {
                        Text("Cortex", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            if (localAvailable) "Local-first generation is ready. Cortex tries the on-device model first, then uses cloud Cortex only if needed."
                            else "This device cannot use the local model right now. Cortex will use cloud generation when connected, or stay cached-only offline.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = localTopic,
                            onValueChange = { localTopic = it; generationMessage = null },
                            label = { Text("What do you want to learn?") },
                            placeholder = { Text("e.g. Trigonometric identities") },
                            singleLine = true,
                            enabled = !generating,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                val subject = subjects.firstOrNull { it.id == selectedSubjectId } ?: return@Button
                                val topic = localTopic.trim()
                                if (topic.isBlank()) { generationMessage = "Enter a topic first."; return@Button }
                                generating = true; generationMessage = null
                                scope.launch {
                                    val generated = withContext(Dispatchers.IO) {
                                        cortex.generateLesson(
                                            session = session,
                                            subjectId = subject.id,
                                            subject = subject.name,
                                            topic = topic,
                                            level = profile?.studyLevel.orEmpty(),
                                        )
                                    }
                                    if (generated == null) {
                                        generationMessage = if (localAvailable) "Local Cortex could not complete that lesson, and cloud fallback was unavailable." else "Cloud Cortex could not complete that lesson. Cached lessons remain available offline."
                                    } else {
                                        val saved = generated.copy(subjectId = subject.id)
                                        val syncState = withContext(Dispatchers.IO) {
                                            val cloudBackedId = isCloudBackedNativeLessonId(saved.id)
                                            val queued = if (cloudBackedId) runCatching {
                                                sessionStore.enqueuePendingOperation(
                                                    session.userId,
                                                    "lesson_create",
                                                    buildNativeLessonSyncPayload(saved).toJson(),
                                                )
                                            }.isSuccess else false
                                            // Queue before exposing the new cache row. If Android is
                                            // killed after this point, WorkManager can finish the save.
                                            database.lessons().replaceAll(listOf(saved))
                                            cloudBackedId to queued
                                        }
                                        if (syncState.second) NativeSyncWorker.schedule(context)
                                        retryLessonSync = if (syncState.first && !syncState.second) saved else null
                                        lessons = withContext(Dispatchers.IO) { database.lessons().forSubject(subject.id) }
                                        generationMessage = when {
                                            syncState.second -> "Lesson saved on this device. Cloud sync is queued and will retry safely."
                                            syncState.first -> "Lesson saved on this device, but cloud sync could not be queued. Use Retry cloud sync below."
                                            else -> "Generated on-device and saved locally for offline study."
                                        }
                                        activeLesson = saved
                                    }
                                    generating = false
                                }
                            },
                            enabled = !generating && localTopic.isNotBlank(),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            if (generating) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(if (localAvailable) "Generate with Cortex" else "Generate with Cortex")
                        }
                        if (generationMessage != null) Text(generationMessage!!, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
                        retryLessonSync?.let { pendingLesson ->
                            TextButton(
                                onClick = {
                                    if (retryingLessonSync) return@TextButton
                                    retryingLessonSync = true
                                    scope.launch {
                                        val queued = withContext(Dispatchers.IO) {
                                            runCatching {
                                                sessionStore.enqueuePendingOperation(
                                                    session.userId,
                                                    "lesson_create",
                                                    buildNativeLessonSyncPayload(pendingLesson).toJson(),
                                                )
                                            }.isSuccess
                                        }
                                        if (queued) {
                                            NativeSyncWorker.schedule(context)
                                            retryLessonSync = null
                                            generationMessage = "Cloud sync is queued. Your lesson remains saved on this device."
                                        } else {
                                            generationMessage = "Could not queue cloud sync yet. Your local lesson is still safe. Try again."
                                        }
                                        retryingLessonSync = false
                                    }
                                },
                                enabled = !retryingLessonSync,
                            ) {
                                Text(if (retryingLessonSync) "Queueing cloud sync…" else "Retry cloud sync")
                            }
                        }
                    }
                }
            }
            item {
                Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) { Text("Lessons", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold); if (refreshing) { Spacer(Modifier.width(10.dp)); CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) } }
                if (offline) Text("Offline: showing lessons already cached on this device.", color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 5.dp))
            }
            if (lessons.isEmpty()) item { Text(if (offline) "No cached lessons for this subject yet." else "No saved lessons for this subject yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            else items(lessons) { lesson -> NativeLessonRow(lesson) { activeLesson = lesson } }
        }
    }
}

@Composable
private fun NativeLessonRow(lesson: NativeLessonEntity, onOpen: () -> Unit) {
    Card(onClick = onOpen, colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.fillMaxWidth().padding(18.dp)) {
            Text(lesson.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            if (lesson.description.isNotBlank()) { Spacer(Modifier.height(6.dp)); Text(lesson.description, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            Spacer(Modifier.height(10.dp)); Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Text(lesson.difficulty.replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.labelMedium, color = ShadePrimary); Text("${(lesson.progress * 100).toInt()}%", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}

@Composable
internal fun ProfileNativeScreen(
    padding: PaddingValues,
    session: NativeSession,
    profile: NativeProfile?,
    api: NativeApi,
    sessionStore: NativeStore,
    onProfileSaved: (NativeProfile) -> Unit,
    onSignOut: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var notificationsEnabled by remember { mutableStateOf(NativeNotifications.notificationsAllowed(context)) }
    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                // The learner may have changed app notification permission or a
                // channel setting in Android Settings while Shadecode was paused.
                notificationsEnabled = NativeNotifications.notificationsAllowed(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val notificationPermissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        notificationsEnabled = granted && NativeNotifications.notificationsAllowed(context)
    }
    var notificationPreferences by remember(session.userId) { mutableStateOf(NativeNotificationPreferences()) }
    var notificationPreferencesLoading by remember(session.userId) { mutableStateOf(true) }
    var notificationPreferencesSaving by remember { mutableStateOf(false) }
    var notificationCategoriesExpanded by remember { mutableStateOf(false) }
    var notificationPreferenceError by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(session.accessToken) {
        notificationPreferences = withContext(Dispatchers.IO) { sessionStore.readNotificationPreferencesCache(session.userId) }
        try {
            notificationPreferences = withContext(Dispatchers.IO) { api.loadNotificationPreferences(session) }
            withContext(Dispatchers.IO) { sessionStore.saveNotificationPreferencesCache(session.userId, notificationPreferences) }
            notificationPreferenceError = null
        } catch (error: Exception) {
            notificationPreferenceError = error.message ?: "Notification preferences could not be loaded."
        } finally {
            notificationPreferencesLoading = false
        }
    }
    LaunchedEffect(
        notificationsEnabled,
        notificationPreferencesLoading,
        notificationPreferences.enabled,
        notificationPreferences.deadlines,
        session.userId,
    ) {
        if (!notificationPreferencesLoading &&
            (notificationsEnabled || !notificationPreferences.enabled || !notificationPreferences.deadlines)
        ) {
            val cachedTasks = withContext(Dispatchers.IO) { sessionStore.readTasks(session.userId) }
            scheduleTaskReminders(
                context,
                cachedTasks,
                notificationPreferences.enabled && notificationPreferences.deadlines,
                session.userId,
            )
        }
    }
    fun updateNotificationPreferences(updated: NativeNotificationPreferences) {
        if (notificationPreferencesSaving || notificationPreferencesLoading) return
        val previous = notificationPreferences
        notificationPreferences = updated
        notificationPreferencesSaving = true
        notificationPreferenceError = null
        scope.launch {
            try {
                notificationPreferences = withContext(Dispatchers.IO) { api.saveNotificationPreferences(session, updated) }
                withContext(Dispatchers.IO) { sessionStore.saveNotificationPreferencesCache(session.userId, notificationPreferences) }
            } catch (error: Exception) {
                notificationPreferences = previous
                notificationPreferenceError = error.message ?: "Could not save notification preferences."
            } finally {
                notificationPreferencesSaving = false
            }
        }
    }
    var displayName by remember(profile?.id, profile?.displayName) { mutableStateOf(profile?.displayName.orEmpty()) }
    var studyLevel by remember(profile?.id, profile?.studyLevel) { mutableStateOf(profile?.studyLevel ?: "upper-secondary") }
    var selectedCodes by remember(profile?.id, profile?.subjects) {
        mutableStateOf((profile?.subjects ?: emptyList()).map { NativeSubjectCatalog.codeFor(it) }.toSet())
    }
    var query by remember { mutableStateOf("") }
    var customSubject by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    var cortexAiHealth by remember(session.userId) { mutableStateOf<NativeCortexAiHealth?>(null) }
    var checkingCortexAi by remember(session.userId) { mutableStateOf(false) }
    var cortexAiFailure by remember(session.userId) { mutableStateOf<String?>(null) }
    val catalogue = remember(selectedCodes) {
        val known = NativeSubjectCatalog.all.distinctBy { it.code }
        known + selectedCodes.filterNot { code -> known.any { it.code == code } }.map { code ->
            NativeSubjectOption(code, NativeSubjectCatalog.labelFor(code), "Custom / saved")
        }
    }
    val filtered = remember(query, catalogue) {
        val term = query.trim()
        if (term.isBlank()) catalogue
        else catalogue.filter {
            it.label.contains(term, ignoreCase = true) || it.group.contains(term, ignoreCase = true)
        }
    }

    LazyColumn(
        Modifier.fillMaxSize().padding(padding).padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Spacer(Modifier.height(18.dp))
            Text("Your learning profile", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text(profile?.email ?: session.email, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = displayName,
                onValueChange = { displayName = it; message = null },
                label = { Text("Display name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            Text("Study stage", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
            val studyStages = listOf(
                "Primary" to "primary",
                "Lower secondary" to "lower-secondary",
                "O Level" to "o-level",
                "AS Level" to "as-level",
                "A Level" to "a-level",
                "University" to "university",
                "TVET / Polytechnic" to "tvet",
                "Independent study" to "independent",
            )
            studyStages.chunked(2).forEach { stageRow ->
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    stageRow.forEach { (label, code) ->
                        androidx.compose.material3.FilterChip(
                            selected = studyLevel.equals(code, ignoreCase = true),
                            onClick = { studyLevel = code; message = null },
                            label = { Text(label, maxLines = 1) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (stageRow.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
        item {
            Spacer(Modifier.height(8.dp))
            Text("My subjects", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text("${selectedCodes.size} selected. Subject availability does not guarantee verified syllabus coverage.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(6.dp))
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                label = { Text("Search subjects") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        items(filtered, key = { it.code }) { option ->
            Row(
                Modifier.fillMaxWidth().background(ShadeSurface, MaterialTheme.shapes.medium).padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(
                    checked = option.code in selectedCodes,
                    onCheckedChange = { checked ->
                        selectedCodes = if (checked) selectedCodes + option.code else selectedCodes - option.code
                        message = null
                    },
                )
                Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
                    Text(option.label, fontWeight = FontWeight.SemiBold)
                    Text(option.group, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        item {
            Spacer(Modifier.height(6.dp))
            Text("Can't find a subject?", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            OutlinedTextField(
                value = customSubject,
                onValueChange = { customSubject = it },
                label = { Text("Add a custom subject") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            TextButton(
                onClick = {
                    val custom = customSubject.trim()
                    if (custom.length >= 2) {
                        selectedCodes = selectedCodes + NativeSubjectCatalog.codeFor(custom)
                        customSubject = ""
                        message = "Custom subject added to your selection. Curriculum coverage is not yet verified."
                        failure = null
                    }
                },
                enabled = customSubject.trim().length >= 2,
            ) { Text("Add subject") }
            if (failure != null) Text(failure!!, color = MaterialTheme.colorScheme.error)
            if (message != null) Text(message!!, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Column(
                Modifier.fillMaxWidth().background(ShadeSurface, MaterialTheme.shapes.medium).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Notifications", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(
                    if (notificationsEnabled) "Notifications are enabled on this device."
                    else "Enable reminders for study sessions, task deadlines and exam practice. You control each category in Android settings.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
                Button(
                    onClick = {
                        if (Build.VERSION.SDK_INT >= 33 &&
                            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
                        ) {
                            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        } else {
                            context.startActivity(
                                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                            )
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (notificationsEnabled) "Manage notification settings" else "Enable notifications")
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    Column(Modifier.weight(1f)) {
                        Text("In-app notifications", fontWeight = FontWeight.SemiBold)
                        Text("Control what appears in your notification centre.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                    androidx.compose.material3.Switch(
                        checked = notificationPreferences.enabled,
                        onCheckedChange = { updateNotificationPreferences(notificationPreferences.copy(enabled = it)) },
                        enabled = !notificationPreferencesLoading && !notificationPreferencesSaving,
                    )
                }
                TextButton(onClick = { notificationCategoriesExpanded = !notificationCategoriesExpanded }) {
                    Text(if (notificationCategoriesExpanded) "Hide categories" else "Choose notification categories")
                }
                if (notificationCategoriesExpanded) {
                    NativeNotificationPreferenceRow("Study reminders", notificationPreferences.studyReminders, notificationPreferences.enabled && !notificationPreferencesLoading && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(studyReminders = it)) }
                    NativeNotificationPreferenceRow("Streaks", notificationPreferences.streaks, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(streaks = it)) }
                    NativeNotificationPreferenceRow("Achievements", notificationPreferences.achievements, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(achievements = it)) }
                    NativeNotificationPreferenceRow("Cortex insights", notificationPreferences.cortexInsights, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(cortexInsights = it)) }
                    NativeNotificationPreferenceRow("Lessons ready", notificationPreferences.lessonReady, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(lessonReady = it)) }
                    NativeNotificationPreferenceRow("Exams ready", notificationPreferences.examReady, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(examReady = it)) }
                    NativeNotificationPreferenceRow("Exam results", notificationPreferences.examResults, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(examResults = it)) }
                    NativeNotificationPreferenceRow("Deadlines", notificationPreferences.deadlines, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(deadlines = it)) }
                    NativeNotificationPreferenceRow("Announcements", notificationPreferences.announcements, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(announcements = it)) }
                    NativeNotificationPreferenceRow("System updates", notificationPreferences.system, notificationPreferences.enabled && !notificationPreferencesSaving) { updateNotificationPreferences(notificationPreferences.copy(system = it)) }
                }
                if (notificationPreferenceError != null) Text(notificationPreferenceError!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                Text(
                    "Device categories: Study reminders · Tasks and deadlines · Exam sessions · Announcements · Shadecode updates",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
                OutlinedButton(
                    onClick = {
                        val calendar = Calendar.getInstance()
                        android.app.DatePickerDialog(
                            context,
                            { _, year, month, day ->
                                calendar.set(Calendar.YEAR, year)
                                calendar.set(Calendar.MONTH, month)
                                calendar.set(Calendar.DAY_OF_MONTH, day)
                                android.app.TimePickerDialog(
                                    context,
                                    { _, hour, minute ->
                                        calendar.set(Calendar.HOUR_OF_DAY, hour)
                                        calendar.set(Calendar.MINUTE, minute)
                                        calendar.set(Calendar.SECOND, 0)
                                        calendar.set(Calendar.MILLISECOND, 0)
                                        if (calendar.timeInMillis <= System.currentTimeMillis()) {
                                            message = "Choose a future time for your reminder."
                                        } else {
                                            NativeNotifications.scheduleReminder(
                                                context = context,
                                                id = "study-" + UUID.randomUUID().toString(),
                                                title = "Study session",
                                                body = "Your planned study time starts now.",
                                                triggerAtMillis = calendar.timeInMillis,
                                                channel = NativeNotifications.CHANNEL_STUDY,
                                                destination = "focus",
                                                accountId = session.userId,
                                            )
                                            message = "Study reminder scheduled on this device."
                                        }
                                    },
                                    calendar.get(Calendar.HOUR_OF_DAY),
                                    calendar.get(Calendar.MINUTE),
                                    true,
                                ).show()
                            },
                            calendar.get(Calendar.YEAR),
                            calendar.get(Calendar.MONTH),
                            calendar.get(Calendar.DAY_OF_MONTH),
                        ).show()
                    },
                    enabled = notificationsEnabled && notificationPreferences.enabled && notificationPreferences.studyReminders,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("Schedule a study reminder") }
            }
            Column(
                Modifier.fillMaxWidth().background(ShadeSurface, MaterialTheme.shapes.medium).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Cortex AI", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("Check which secure AI providers are configured for native Learn. This never displays API keys.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                Button(
                    onClick = {
                        checkingCortexAi = true
                        cortexAiFailure = null
                        scope.launch {
                            try {
                                cortexAiHealth = withContext(Dispatchers.IO) { api.loadCortexAiHealth(session) }
                            } catch (e: Exception) {
                                cortexAiFailure = e.message ?: "Could not check provider configuration."
                            } finally {
                                checkingCortexAi = false
                            }
                        }
                    },
                    enabled = !checkingCortexAi,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    if (checkingCortexAi) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                    else Text("Check provider configuration")
                }
                if (cortexAiFailure != null) Text(cortexAiFailure!!, color = MaterialTheme.colorScheme.error)
                cortexAiHealth?.let { health ->
                    Text("Runtime: " + health.status.replace('_', ' '), fontWeight = FontWeight.SemiBold)
                    Text("Fallback order: " + health.providerOrder.joinToString(" → "), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    health.providerOrder.forEach { provider ->
                        val configured = health.providers[provider]?.configured == true
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(provider.replaceFirstChar { it.uppercase() })
                            Text(if (configured) "Configured" else "Not configured", color = if (configured) ShadePrimary else MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    health.maxChainMs?.let { Text("Maximum generation + repair budget: ${it / 1000}s", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
                }
            }
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = {
                    val current = profile ?: NativeProfile(session.userId, session.email, "Student", "upper-secondary", emptyList(), false)
                    val updated = current.copy(
                        displayName = displayName.trim().ifBlank { "Student" },
                        studyLevel = studyLevel.trim().ifBlank { "upper-secondary" },
                        subjects = selectedCodes.toList().sorted(),
                        onboardingCompleted = true,
                    )
                    saving = true
                    failure = null
                    message = null
                    scope.launch {
                        try {
                            withContext(Dispatchers.IO) { api.saveLearnerProfile(session, updated) }
                            withContext(Dispatchers.IO) { sessionStore.saveProfile(updated) }
                            onProfileSaved(updated)
                            message = "Profile saved. Your selected subjects will sync with Shadecode."
                        } catch (e: Exception) {
                            failure = e.message ?: "Could not save your profile. Check your connection and try again."
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = !saving && studyLevel.isNotBlank(),
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) {
                if (saving) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text("Save learning profile")
            }
            TextButton(onClick = onSignOut) { Text("Sign out") }
            Spacer(Modifier.height(24.dp))
        }
    }
}


@Composable
internal fun SnapExtractScreen(padding: PaddingValues, session: NativeSession, subjects: List<NativeSubjectEntity>) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val extractStore = remember(session.userId) { NativeExtractStore(context, session.userId) }
    val offlineRubricStore = remember { NativeOfflineRubricStore(context) }
    val verifyApi = remember { NativeVerifyApi() }
    val localModelManager = remember { NativeLocalModelManager(context) }
    val localModelRuntime = remember { runCatching { LlamaCppRuntime(context) }.getOrNull() }
    var localModelInstalled by remember { mutableStateOf(false) }
    var localModelDownloading by remember { mutableStateOf(false) }
    var localModelDownloadBytes by remember { mutableStateOf(0L) }
    var localHelpRunning by remember { mutableStateOf(false) }
    var localHelpResult by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        localModelInstalled = withContext(Dispatchers.IO) {
            localModelManager.isInstalled(NativeLocalModelCatalog.models.first { it.id == "gemma-3-270m-it-q4" })
        }
    }
    DisposableEffect(localModelRuntime) {
        onDispose { localModelRuntime?.close() }
    }
    var verifyMode by remember { mutableStateOf("check") }
    var helpLevel by remember { mutableStateOf("hint") }
    var verifyQuestion by remember { mutableStateOf("") }
    var verifySubjectId by remember { mutableStateOf(subjects.firstOrNull()?.id.orEmpty()) }
    var cloudVerifyConsent by remember { mutableStateOf(false) }
    var verifying by remember { mutableStateOf(false) }
    var verifyMessage by remember { mutableStateOf<String?>(null) }
    var verifyResult by remember { mutableStateOf<org.json.JSONObject?>(null) }
    var offlineMarkResult by remember { mutableStateOf<NativeOfflineMarkResult?>(null) }
    var rubricQuestionId by remember { mutableStateOf("") }
    var rubricSyllabusIdentity by remember { mutableStateOf("") }
    var savedArtifacts by remember { mutableStateOf<List<NativeExtractArtifact>>(emptyList()) }
    var artifactSearch by remember { mutableStateOf("") }
    var activeArtifactId by remember { mutableStateOf<String?>(null) }
    var artifactTitle by remember { mutableStateOf("") }
    LaunchedEffect(Unit) {
        savedArtifacts = withContext(Dispatchers.IO) { extractStore.list() }
    }
    LaunchedEffect(subjects) {
        if (subjects.none { it.id == verifySubjectId }) verifySubjectId = subjects.firstOrNull()?.id.orEmpty()
    }
    var selectedImage by remember { mutableStateOf<Uri?>(null) }
    var imagePreview by remember { mutableStateOf<ImageBitmap?>(null) }
    var visualSourceBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var rawOcr by remember { mutableStateOf("") }
    var editableText by remember { mutableStateOf("") }
    var extractionRegions by remember { mutableStateOf<List<NativeExtractRegion>>(emptyList()) }
    var visualRegions by remember { mutableStateOf<List<NativeVisualRegion>>(emptyList()) }
    var selectedVisualRegionIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var visualCropBytes by remember { mutableStateOf<Map<String, ByteArray>>(emptyMap()) }
    var visualCropPreviews by remember { mutableStateOf<Map<String, ImageBitmap>>(emptyMap()) }
    var visualLabel by remember { mutableStateOf("Diagram or graph") }
    var visualAnnotation by remember { mutableStateOf("") }
    var visualOcrLinks by remember { mutableStateOf<Set<Int>>(emptySet()) }
    var dragStart by remember { mutableStateOf<Offset?>(null) }
    var dragEnd by remember { mutableStateOf<Offset?>(null) }
    var extractionEngine by remember { mutableStateOf<String?>(null) }
    var redactionTerms by remember { mutableStateOf("") }
    var processing by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("Choose an image. OCR runs on this device and does not upload it.") }
    val screenActive = remember { AtomicBoolean(true) }
    val activeRecognizer = remember { AtomicReference<com.google.mlkit.vision.text.TextRecognizer?>(null) }
    DisposableEffect(Unit) {
        screenActive.set(true)
        onDispose {
            screenActive.set(false)
            activeRecognizer.getAndSet(null)?.close()
        }
    }
    LaunchedEffect(selectedImage) {
        val uri = selectedImage ?: run {
            imagePreview = null
            visualSourceBitmap = null
            return@LaunchedEffect
        }
        val decoded = withContext(Dispatchers.IO) {
            try {
                val resolver = context.contentResolver
                val orientation = resolver.openInputStream(uri)?.use { stream ->
                    ExifInterface(stream).getAttributeInt(
                        ExifInterface.TAG_ORIENTATION,
                        ExifInterface.ORIENTATION_NORMAL,
                    )
                } ?: ExifInterface.ORIENTATION_NORMAL
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@withContext null
                var previewSample = 1
                while (bounds.outWidth / previewSample > 1200 || bounds.outHeight / previewSample > 1200) previewSample *= 2
                var cropSample = 1
                while (bounds.outWidth / cropSample > 4096 || bounds.outHeight / cropSample > 4096) cropSample *= 2
                val previewBitmap = resolver.openInputStream(uri)?.use {
                    BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = previewSample })
                }?.let { orientNativeBitmap(it, orientation) }
                val cropSource = resolver.openInputStream(uri)?.use {
                    BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = cropSample })
                }?.let { orientNativeBitmap(it, orientation) }
                if (previewBitmap == null || cropSource == null) null else previewBitmap.asImageBitmap() to cropSource
            } catch (_: Exception) { null }
        }
        imagePreview = decoded?.first
        visualSourceBitmap = decoded?.second
        val sourceBitmap = decoded?.second
        if (sourceBitmap == null) {
            processing = false
            message = "Could not decode this image. Choose another photo or screenshot."
            return@LaunchedEffect
        }
        try {
            val image = InputImage.fromBitmap(sourceBitmap, 0)
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            activeRecognizer.getAndSet(recognizer)?.close()
            recognizer.process(image)
                .addOnSuccessListener { result ->
                    if (screenActive.get() && selectedImage == uri) {
                        rawOcr = result.text
                        editableText = result.text
                        extractionEngine = "Google ML Kit Text Recognition (bundled Latin model)"
                        extractionRegions = result.textBlocks.flatMap { block ->
                            block.lines.mapNotNull { line ->
                                val bounds = line.boundingBox ?: return@mapNotNull null
                                NativeExtractRegion(
                                    text = line.text,
                                    left = (bounds.left.toFloat() / image.width).coerceIn(0f, 1f),
                                    top = (bounds.top.toFloat() / image.height).coerceIn(0f, 1f),
                                    right = (bounds.right.toFloat() / image.width).coerceIn(0f, 1f),
                                    bottom = (bounds.bottom.toFloat() / image.height).coerceIn(0f, 1f),
                                )
                            }
                        }
                        message = if (result.text.isBlank()) {
                            "No readable text found. You can still crop and save visual evidence."
                        } else {
                            "Extracted locally. Check equations, handwriting, tables and diagram labels before relying on them."
                        }
                        processing = false
                    }
                    if (activeRecognizer.compareAndSet(recognizer, null)) recognizer.close()
                }
                .addOnFailureListener { error ->
                    if (screenActive.get() && selectedImage == uri) {
                        message = "Could not read this image: ${error.localizedMessage ?: "OCR failed"}"
                        processing = false
                    }
                    if (activeRecognizer.compareAndSet(recognizer, null)) recognizer.close()
                }
        } catch (error: Exception) {
            if (screenActive.get() && selectedImage == uri) {
                message = "Could not start local OCR: ${error.localizedMessage ?: "OCR unavailable"}"
                processing = false
            }
        }
    }

    fun processSelectedImage(uri: Uri) {
        selectedImage = uri
        activeArtifactId = null
        artifactTitle = ""
        rawOcr = ""
        editableText = ""
        extractionRegions = emptyList()
        visualRegions = emptyList()
        selectedVisualRegionIds = emptySet()
        visualCropBytes = emptyMap()
        visualCropPreviews = emptyMap()
        extractionEngine = null
        processing = true
        message = "Preparing image and reading it locally…"
    }

        var cameraCaptureUri by remember { mutableStateOf<Uri?>(null) }
    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { captured ->
        val uri = cameraCaptureUri
        if (captured && uri != null) {
            processSelectedImage(uri)
        } else {
            uri?.let { runCatching { context.contentResolver.delete(it, null, null) } }
            message = "Camera capture cancelled. Your existing extract is unchanged."
        }
        cameraCaptureUri = null
    }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) processSelectedImage(uri)
    }

    val redactedPreview = remember(editableText, redactionTerms) {
        redactionTerms.split(",")
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .fold(editableText) { text, term ->
                text.replace(Regex(Regex.escape(term), RegexOption.IGNORE_CASE), "[REDACTED]")
            }
    }

    val filteredArtifacts = remember(savedArtifacts, artifactSearch) {
        val query = artifactSearch.trim()
        if (query.isBlank()) savedArtifacts else savedArtifacts.filter { artifact ->
            artifact.title.contains(query, ignoreCase = true) ||
                artifact.editedText.contains(query, ignoreCase = true) ||
                artifact.rawOcr.contains(query, ignoreCase = true)
        }
    }

    fun copyText(value: String) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("Shadecode extracted text", value))
        message = "Copied the selected text representation. The source image was not changed."
    }

    fun readVisualCrop(regionId: String) {
        if (processing) return
        processing = true
        message = "Reading the selected board region locally…"
        scope.launch {
            val bitmap = withContext(Dispatchers.IO) {
                val bytes = visualCropBytes[regionId]
                    ?: activeArtifactId?.let { extractStore.loadVisualCrop(it, regionId) }
                    ?: return@withContext null
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            }
            if (bitmap == null) {
                processing = false
                message = "The selected crop is not available. Save the extract or select the region again."
                return@launch
            }
            val image = InputImage.fromBitmap(bitmap, 0)
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            activeRecognizer.getAndSet(recognizer)?.close()
            recognizer.process(image)
                .addOnSuccessListener { result ->
                    if (screenActive.get()) {
                        val extracted = result.text.trim()
                        if (extracted.isNotBlank()) {
                            if (!rawOcr.contains(extracted, ignoreCase = true)) {
                                rawOcr = listOf(rawOcr.trim(), extracted).filter { it.isNotBlank() }.joinToString("\n\n")
                            }
                            if (!editableText.contains(extracted, ignoreCase = true)) {
                                editableText = listOf(editableText.trim(), extracted).filter { it.isNotBlank() }.joinToString("\n\n")
                            }
                            message = "Added text from the selected region. Review the equations and labels before using them."
                        } else {
                            message = "No readable text found in this crop. Keep it as visual evidence instead."
                        }
                        processing = false
                    }
                    if (activeRecognizer.compareAndSet(recognizer, null)) recognizer.close()
                }
                .addOnFailureListener { error ->
                    if (screenActive.get()) {
                        processing = false
                        message = "Could not read this crop: ${error.localizedMessage ?: "OCR failed"}"
                    }
                    if (activeRecognizer.compareAndSet(recognizer, null)) recognizer.close()
                }
        }
    }

    LazyColumn(
        Modifier.fillMaxSize().padding(padding).padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Spacer(Modifier.height(18.dp))
            Text("Snap & Extract", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text("Snipping Tool-inspired capture, local OCR and text cleanup.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        item {
            ShadecodeSpeechCapturePanel(session) { captions, engine ->
                scope.launch {
                    try {
                        withContext(Dispatchers.IO) {
                            extractStore.save(
                                id = null,
                                title = "Shadecode Speech transcript",
                                rawOcr = captions,
                                editedText = captions,
                                sourceUri = null,
                                extractionEngine = engine,
                            )
                        }
                        savedArtifacts = withContext(Dispatchers.IO) { extractStore.list() }
                        message = "Shadecode Speech transcript saved privately on this device."
                    } catch (error: Exception) {
                        message = error.message ?: "Could not save the transcript."
                    }
                }
            }
        }
        item {
            NativeLiveCaptionsPanel { captions ->
                scope.launch {
                    try {
                        withContext(Dispatchers.IO) {
                            extractStore.save(
                                id = null,
                                title = "Class captions",
                                rawOcr = captions,
                                editedText = captions,
                                sourceUri = null,
                                extractionEngine = "Android on-device speech recognition",
                            )
                        }
                        savedArtifacts = withContext(Dispatchers.IO) { extractStore.list() }
                        message = "Class captions saved privately on this device."
                    } catch (error: Exception) {
                        message = error.message ?: "Could not save the captions."
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp)) {
                    Text("1. Capture board or page", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        if (selectedImage == null) "Screenshots, photos and scanned pages are supported as OCR input."
                        else "Image selected. OCR is processed locally; the source image is not uploaded.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    imagePreview?.let { preview ->
                        Spacer(Modifier.height(12.dp))
                        Box(Modifier.fillMaxWidth().height(260.dp).pointerInput(preview) {
                            detectDragGestures(
                                onDragStart = { dragStart = it; dragEnd = it },
                                onDrag = { change, amount -> change.consume(); dragEnd = (dragEnd ?: change.position) + amount },
                                onDragEnd = {
                                    val startPoint = dragStart
                                    val endPoint = dragEnd
                                    if (startPoint != null && endPoint != null) {
                                        val scale = minOf(size.width / preview.width.toFloat(), size.height / preview.height.toFloat())
                                        val rw = preview.width * scale
                                        val rh = preview.height * scale
                                        val ox = (size.width - rw) / 2f
                                        val oy = (size.height - rh) / 2f
                                        val l = (minOf(startPoint.x, endPoint.x) - ox).coerceIn(0f, rw)
                                        val t = (minOf(startPoint.y, endPoint.y) - oy).coerceIn(0f, rh)
                                        val r = (maxOf(startPoint.x, endPoint.x) - ox).coerceIn(0f, rw)
                                        val b = (maxOf(startPoint.y, endPoint.y) - oy).coerceIn(0f, rh)
                                        if (r-l >= 12f && b-t >= 12f) {
                                            val bitmap = visualSourceBitmap ?: preview.asAndroidBitmap()
                                            val nx1 = (l/rw).coerceIn(0f,1f)
                                            val ny1 = (t/rh).coerceIn(0f,1f)
                                            val nx2 = (r/rw).coerceIn(0f,1f)
                                            val ny2 = (b/rh).coerceIn(0f,1f)
                                            val x = (nx1 * bitmap.width).toInt().coerceIn(0, bitmap.width-1)
                                            val y = (ny1 * bitmap.height).toInt().coerceIn(0, bitmap.height-1)
                                            val right = (nx2 * bitmap.width).toInt().coerceIn(x+1, bitmap.width)
                                            val bottom = (ny2 * bitmap.height).toInt().coerceIn(y+1, bitmap.height)
                                            val w = right-x
                                            val h = bottom-y
                                            val regionId = UUID.randomUUID().toString()
                                            val crop = Bitmap.createBitmap(bitmap, x, y, w, h)
                                            val output = java.io.ByteArrayOutputStream()
                                            crop.compress(Bitmap.CompressFormat.WEBP_LOSSY, 88, output)
                                            crop.recycle()
                                            val bytes = output.toByteArray()
                                            if (bytes.size <= 4*1024*1024) {
                                                visualRegions = visualRegions + NativeVisualRegion(
                                                    regionId, visualLabel.ifBlank { "Visual evidence" }.take(100), visualAnnotation.take(1000),
                                                    (l/rw).coerceIn(0f,1f), (t/rh).coerceIn(0f,1f), (r/rw).coerceIn(0f,1f), (b/rh).coerceIn(0f,1f),
                                                    null, visualOcrLinks.toList()
                                                )
                                                visualCropBytes = visualCropBytes + (regionId to bytes)
                                                selectedVisualRegionIds = emptySet()
                                                cloudVerifyConsent = false
                                                message = "Visual crop added locally. Save the extract, then save its visual evidence."
                                            } else message = "That crop exceeds 4 MB. Select a smaller area."
                                        }
                                    }
                                    dragStart = null
                                    dragEnd = null
                                }
                            )
                        }) {
                            Image(bitmap = preview, contentDescription = "Drag to select a diagram, graph, table or other visual evidence", contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
                            Canvas(Modifier.fillMaxSize()) {
                                val scale = minOf(size.width / preview.width, size.height / preview.height)
                                val rw = preview.width * scale
                                val rh = preview.height * scale
                                val ox = (size.width-rw)/2f
                                val oy = (size.height-rh)/2f
                                extractionRegions.forEach { region ->
                                    val l=ox+region.left*rw; val t=oy+region.top*rh; val r=ox+region.right*rw; val b=oy+region.bottom*rh
                                    if(r>l && b>t) drawRect(ShadePrimary, Offset(l,t), Size(r-l,b-t), style=Stroke(2.dp.toPx()))
                                }
                                visualRegions.forEach { region ->
                                    val l=ox+region.left*rw; val t=oy+region.top*rh; val r=ox+region.right*rw; val b=oy+region.bottom*rh
                                    drawRect(ShadeAccent, Offset(l,t), Size(r-l,b-t), style=Stroke(3.dp.toPx()))
                                }
                                val a=dragStart; val z=dragEnd
                                if(a!=null && z!=null) drawRect(ShadeAccent, Offset(minOf(a.x,z.x),minOf(a.y,z.y)), Size(kotlin.math.abs(z.x-a.x),kotlin.math.abs(z.y-a.y)), style=Stroke(3.dp.toPx()))
                            }
                        }
                        Text("Drag to capture a visual region. Blue outlines are OCR text; purple outlines are your selections.", color=MaterialTheme.colorScheme.onSurfaceVariant, style=MaterialTheme.typography.bodySmall)
                        OutlinedTextField(value=visualLabel, onValueChange={visualLabel=it}, label={Text("New region label")}, singleLine=true, modifier=Modifier.fillMaxWidth())
                        OutlinedTextField(value=visualAnnotation, onValueChange={visualAnnotation=it}, label={Text("Diagram notes: labels, arrows, connections")}, modifier=Modifier.fillMaxWidth())
                        if(extractionRegions.isNotEmpty()) {
                            Text("Link OCR labels to the next visual region", style=MaterialTheme.typography.labelLarge, color=MaterialTheme.colorScheme.onSurfaceVariant)
                            extractionRegions.forEachIndexed { index, region ->
                                Row(verticalAlignment=Alignment.CenterVertically) {
                                    Checkbox(checked=index in visualOcrLinks, onCheckedChange={checked ->
                                        visualOcrLinks=if(checked) visualOcrLinks+index else visualOcrLinks-index
                                    })
                                    Text(region.text.take(90), style=MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                        visualRegions.forEach { region ->
                            Column(Modifier.fillMaxWidth().background(ShadeSurfaceVariant, MaterialTheme.shapes.small).padding(10.dp)) {
                                val cropPreview = visualCropPreviews[region.id]
                                if (cropPreview != null) {
                                    Image(bitmap=cropPreview, contentDescription=region.label, modifier=Modifier.fillMaxWidth().height(170.dp), contentScale=ContentScale.Fit)
                                } else {
                                    Text(if (region.cropFile == null) "No saved crop preview." else "Saved crop preview unavailable on this device.", color=MaterialTheme.colorScheme.onSurfaceVariant, style=MaterialTheme.typography.bodySmall)
                                }
                                OutlinedTextField(value=region.label, onValueChange={value -> visualRegions=visualRegions.map { if(it.id==region.id) it.copy(label=value.take(100)) else it }}, label={Text("Region label")}, singleLine=true, modifier=Modifier.fillMaxWidth())
                                OutlinedTextField(value=region.annotation, onValueChange={value -> visualRegions=visualRegions.map { if(it.id==region.id) it.copy(annotation=value.take(1000)) else it }}, label={Text("Visual interpretation notes")}, modifier=Modifier.fillMaxWidth())
                                val linkedLabels = region.linkedOcrRegionIndices.mapNotNull { extractionRegions.getOrNull(it)?.text?.takeIf { text -> text.isNotBlank() } }
                                Text(if(linkedLabels.isEmpty()) "No OCR labels linked." else "Linked OCR labels: " + linkedLabels.joinToString(" · "), style=MaterialTheme.typography.bodySmall, color=MaterialTheme.colorScheme.onSurfaceVariant)
                                TextButton(onClick = { readVisualCrop(region.id) }, enabled = !processing && (visualCropBytes.containsKey(region.id) || region.cropFile != null)) { Text("Read text from this crop") }
                                TextButton(onClick={visualRegions=visualRegions.filterNot{it.id==region.id}; selectedVisualRegionIds=selectedVisualRegionIds-region.id; cloudVerifyConsent=false; visualCropBytes=visualCropBytes-region.id; visualCropPreviews=visualCropPreviews-region.id}) { Text("Remove region") }
                            }
                        }
                        if(visualRegions.isNotEmpty()) Button(onClick={
                            val artifactId=activeArtifactId
                            if(artifactId==null) message="Save this extract first, then save visual evidence."
                            else scope.launch {
                                try {
                                    val updated=withContext(Dispatchers.IO){extractStore.saveVisualRegions(artifactId,visualRegions,visualCropBytes)}
                                    visualRegions=updated.visualRegions
                                    visualCropBytes=emptyMap()
                                    visualCropPreviews=withContext(Dispatchers.IO) {
                                        updated.visualRegions.mapNotNull { region ->
                                            extractStore.loadVisualCrop(artifactId, region.id)?.let { bytes -> BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()?.let { region.id to it } }
                                        }.toMap()
                                    }
                                    savedArtifacts=withContext(Dispatchers.IO){extractStore.list()}
                                    message="Saved " + updated.visualRegions.size + " visual region(s) privately on this device."
                                } catch(error:Exception){message=error.message ?: "Could not save visual evidence."}
                            }
                        }, enabled=activeArtifactId!=null, modifier=Modifier.fillMaxWidth()){Text("Save visual evidence on this device")}
                        if (extractionRegions.isNotEmpty()) {
                            Text(
                                "Outlined areas show where the on-device OCR engine found text.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                    if (selectedImage != null && imagePreview == null && !processing) {
                        Spacer(Modifier.height(6.dp))
                        Text("Preview unavailable, but you can still retry OCR or choose another image.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(
                            onClick = {
                                runCatching {
                                    val directory = File(context.cacheDir, "camera-captures").apply { mkdirs() }
                                    val file = File.createTempFile("board-capture-", ".jpg", directory)
                                    val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
                                    cameraCaptureUri = uri
                                    cameraLauncher.launch(uri)
                                }.onFailure { error ->
                                    message = "Could not start the camera: ${error.localizedMessage ?: "camera unavailable"}"
                                }
                            },
                            enabled = !processing,
                            modifier = Modifier.weight(1f),
                        ) { Text("Take photo") }
                        Button(
                            onClick = { imagePicker.launch("image/*") },
                            enabled = !processing,
                            modifier = Modifier.weight(1f),
                        ) { Text("Choose image") }
                    }
                    if (processing) { Spacer(Modifier.height(8.dp)); CircularProgressIndicator(Modifier.size(24.dp)) }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp)) {
                    Text("2. Review and edit", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    Text(message, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = editableText,
                        onValueChange = { editableText = it; cloudVerifyConsent = false; localHelpResult = null }, 
                        label = { Text("Extracted text") },
                        placeholder = { Text("OCR text appears here. You can edit it.") },
                        modifier = Modifier.fillMaxWidth().height(240.dp),
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = { editableText = rawOcr; message = "Restored the original OCR output." }, enabled = rawOcr.isNotEmpty()) { Text("Restore OCR") }
                        TextButton(
                            onClick = {
                                editableText = editableText
                                    .replace(Regex("[ \\t]+"), " ")
                                    .replace(Regex("\\n{3,}"), "\n\n")
                                    .trim()
                                message = "Whitespace cleanup applied. Review the result; mathematical meaning was not corrected."
                            },
                            enabled = editableText.isNotBlank(),
                        ) { Text("Clean spacing") }
                    }
                    Button(onClick = { copyText(editableText) }, enabled = editableText.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
                        Text("Copy extracted text")
                    }
                    TextButton(
                        onClick = {
                            val intent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, editableText)
                            }
                            context.startActivity(Intent.createChooser(intent, "Share extracted text"))
                        },
                        enabled = editableText.isNotBlank(),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Share extracted text") }
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = artifactTitle,
                        onValueChange = { artifactTitle = it },
                        label = { Text("Name this extract (optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(8.dp))
                    Button(
                        onClick = {
                            if (rawOcr.isBlank() && editableText.isBlank()) {
                                message = "Extract or enter some text before saving."
                            } else {
                                scope.launch {
                                    try {
                                        val saved = withContext(Dispatchers.IO) {
                                            extractStore.save(
                                                activeArtifactId, artifactTitle, rawOcr, editableText, selectedImage,
                                                extractionEngine = extractionEngine,
                                                extractionConfidence = null,
                                                extractionRegions = extractionRegions,
                                            )
                                        }
                                        activeArtifactId = saved.id
                                        artifactTitle = saved.title
                                        savedArtifacts = withContext(Dispatchers.IO) { extractStore.list() }
                                        message = "Saved privately on this device, including a private copy of the source image (maximum 8 MB)."
                                    } catch (error: Exception) {
                                        message = error.message ?: "Could not save this extract."
                                    }
                                }
                            }
                        },
                        enabled = !processing && (rawOcr.isNotBlank() || editableText.isNotBlank()),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text(if (activeArtifactId == null) "Save to this device" else "Update saved extract") }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp)) {
                    Text("3. Use in Cortex Verify", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Text("Your reviewed extraction becomes the working submitted to Cortex. Choose a mode and subject.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(10.dp))
                    androidx.compose.material3.SingleChoiceSegmentedButtonRow(
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        listOf("check" to "Mark Mode", "help" to "Help Mode").forEachIndexed { index, option ->
                            SegmentedButton(
                                selected = verifyMode == option.first,
                                onClick = {
                                    verifyMode = option.first
                                    verifyResult = null
                                    cloudVerifyConsent = false
                                    localHelpResult = null
                                },
                                shape = androidx.compose.material3.SegmentedButtonDefaults.itemShape(index = index, count = 2),
                            ) { Text(option.second, maxLines = 1) }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Text("Subject", fontWeight = FontWeight.SemiBold)
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        subjects.forEach { subject ->
                            androidx.compose.material3.FilterChip(
                                selected = verifySubjectId == subject.id,
                                onClick = {
                                    verifySubjectId = subject.id
                                    cloudVerifyConsent = false
                                    localHelpResult = null
                                },
                                label = { Text(subject.name, maxLines = 1) },
                            )
                        }
                    }
                    OutlinedTextField(
                        value = verifyQuestion,
                        onValueChange = { verifyQuestion = it; cloudVerifyConsent = false; localHelpResult = null },
                        label = { Text("Question (recommended)") },
                        placeholder = { Text("Type or paste the original question") },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 2,
                    )
                    if (verifyMode == "check") {
                        Spacer(Modifier.height(12.dp))
                        Text("Offline Mark", fontWeight = FontWeight.SemiBold)
                        Text(
                            "Uses only a verified, locally installed answer rubric. It checks reviewed text only, not handwriting, diagrams or selected image crops.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        OutlinedTextField(
                            value = rubricQuestionId,
                            onValueChange = { rubricQuestionId = it; offlineMarkResult = null },
                            label = { Text("Question / resource ID") },
                            placeholder = { Text("Exact ID from the marking pack") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OutlinedTextField(
                            value = rubricSyllabusIdentity,
                            onValueChange = { rubricSyllabusIdentity = it; offlineMarkResult = null },
                            label = { Text("Syllabus identity") },
                            placeholder = { Text("Exact syllabus key from the marking pack") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            onClick = {
                                offlineMarkResult = null
                                val chosen = subjects.firstOrNull { it.id == verifySubjectId }
                                if (chosen == null) {
                                    verifyMessage = "Choose one of your enrolled subjects."
                                } else if (rubricQuestionId.isBlank() || rubricSyllabusIdentity.isBlank()) {
                                    verifyMessage = "Enter the exact question ID and syllabus identity used by an installed marking pack."
                                } else if (editableText.isBlank()) {
                                    verifyMessage = "Review or enter your answer text before offline marking."
                                } else {
                                    scope.launch {
                                        val result = withContext(Dispatchers.IO) {
                                            val entry = offlineRubricStore.find(
                                                chosen.id, rubricSyllabusIdentity.trim(), rubricQuestionId.trim(),
                                            )
                                            entry?.let { NativeOfflineMarker.mark(verifyQuestion.ifBlank { rubricQuestionId }, editableText, it.rubric) }
                                        }
                                        offlineMarkResult = result
                                        verifyMessage = if (result == null) {
                                            "No matching verified offline rubric is installed for this subject, syllabus and question. No marks were invented."
                                        } else {
                                            "Offline rubric check complete. This is a deterministic local answer-key check, not a full examiner assessment."
                                        }
                                    }
                                }
                            },
                            enabled = rubricQuestionId.isNotBlank() && rubricSyllabusIdentity.isNotBlank() && editableText.isNotBlank(),
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text("Mark offline with verified rubric") }
                        offlineMarkResult?.let { result ->
                            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.fillMaxWidth().padding(14.dp)) {
                                    Text("Offline result: ${result.earnedMarks}/${result.totalMarks} marks (${result.percentage}%)", fontWeight = FontWeight.Bold)
                                    Text(result.feedback, modifier = Modifier.padding(top = 6.dp))
                                    result.steps.forEach { step ->
                                        Text("${step.earnedMarks}/${step.availableMarks} · ${step.description}", fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp))
                                        Text(step.note, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                    }
                                    Text("Source: ${result.sourceEvidenceId} · Syllabus: ${result.syllabusIdentity}", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp))
                                    result.limitations.forEach { limitation ->
                                        Text("Limitation: $limitation", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }
                    if (verifyMode == "help") {
                        Text("Help level", fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp))
                        androidx.compose.material3.SingleChoiceSegmentedButtonRow(
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            listOf("hint", "method", "solution").forEachIndexed { index, level ->
                                SegmentedButton(
                                    selected = helpLevel == level,
                                    onClick = {
                                        helpLevel = level
                                        verifyResult = null
                                        cloudVerifyConsent = false
                                        localHelpResult = null
                                    },
                                    shape = androidx.compose.material3.SegmentedButtonDefaults.itemShape(index = index, count = 3),
                                ) { Text(level.replaceFirstChar { it.uppercase() }, maxLines = 1) }
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        Text("Offline Help", fontWeight = FontWeight.SemiBold)
                        Text(
                            "Optional on-device text help. The first download is about 253 MB and needs internet and storage. It requires at least 2 GB device RAM and sufficient free memory. After download, text-only help can run without sending your work to the cloud. This small model may make mistakes.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        if (!localModelInstalled) {
                            Button(
                                onClick = {
                                    if (!localModelDownloading) {
                                        localModelDownloading = true
                                        localModelDownloadBytes = 0L
                                        localHelpResult = null
                                        scope.launch {
                                            try {
                                                withContext(Dispatchers.IO) {
                                                    localModelManager.downloadGemma270m { downloaded, _ ->
                                                        scope.launch(Dispatchers.Main) {
                                                            localModelDownloadBytes = downloaded
                                                        }
                                                    }
                                                }
                                                localModelInstalled = true
                                                verifyMessage = "Offline Help model downloaded and integrity-checked."
                                            } catch (error: Exception) {
                                                verifyMessage = error.message ?: "Could not download the offline model."
                                            } finally {
                                                localModelDownloading = false
                                            }
                                        }
                                    }
                                },
                                enabled = !localModelDownloading,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(if (localModelDownloading) "Downloading offline model…" else "Download offline Help model")
                            }
                            if (localModelDownloading) {
                                val downloadedMb = localModelDownloadBytes / (1024 * 1024)
                                Text("$downloadedMb MB downloaded. Keep Shadecode open until the download finishes.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        } else {
                            Button(
                                onClick = {
                                    val chosen = subjects.firstOrNull { it.id == verifySubjectId }
                                    if (chosen == null) {
                                        verifyMessage = "Choose one of your enrolled subjects."
                                    } else if (verifyQuestion.isBlank() && editableText.isBlank()) {
                                        verifyMessage = "Add a question or reviewed working before requesting offline help."
                                    } else if (localModelRuntime == null) {
                                        verifyMessage = "The on-device inference runtime could not be loaded on this device."
                                    } else {
                                        localHelpRunning = true
                                        localHelpResult = null
                                        verifyMessage = "Preparing on-device Help…"
                                        scope.launch {
                                            try {
                                                val prompt = buildString {
                                                    append("You are Cortex, a careful study tutor. Work offline. ")
                                                    append("Subject: ").append(chosen.name).append(". ")
                                                    append("Study level: not supplied. Do not assume a board or syllabus. ")
                                                    append("Assistance level: ").append(helpLevel).append(". ")
                                                    append("Do not invent syllabus facts. If information is missing, say so. ")
                                                    append("For hint, give only a small next step. For method, explain the approach without revealing the final answer. ")
                                                    append("For solution, give a concise worked explanation. ")
                                                    append("Question: ").append(verifyQuestion.ifBlank { "Not supplied" }).append("\n")
                                                    append("Student working: ").append(editableText.ifBlank { "Not supplied" })
                                                }
                                                val result = withContext(Dispatchers.IO) {
                                                    val readiness = localModelManager.gemmaDeviceReadiness()
                                                    check(readiness.supported) {
                                                        readiness.reason ?: "This device does not currently meet the offline model memory requirements."
                                                    }
                                                    check(localModelRuntime.isReady("gemma-3-270m-it-q4")) {
                                                        "The offline model could not be loaded. Close other apps and try again."
                                                    }
                                                    localModelRuntime.generate("gemma-3-270m-it-q4", prompt, 320)
                                                }
                                                localHelpResult = result ?: "The local model could not produce a response. Try a shorter question or use online Help when available."
                                                verifyMessage = "Generated on this device. No question, working or image was sent to Shadecode cloud AI."
                                            } catch (error: Exception) {
                                                verifyMessage = error.message ?: "Offline Help could not run."
                                            } finally {
                                                localHelpRunning = false
                                            }
                                        }
                                    }
                                },
                                enabled = !localHelpRunning && !localModelDownloading,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(if (localHelpRunning) "Thinking on this device…" else "Get offline help")
                            }
                        }
                        localHelpResult?.let { result ->
                            Text("On-device guidance", fontWeight = FontWeight.SemiBold)
                            Text(result, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(
                        if (verifyMode == "check") "Mark Mode assesses the reasoning in your reviewed working. It does not treat OCR text as automatically correct."
                        else "Help Mode gives a hint, method or full solution based on the question and your reviewed working.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    val attachableVisualRegions = visualRegions.filter { it.cropFile != null }
                    if (attachableVisualRegions.isNotEmpty()) {
                        Text("Choose visual evidence to attach (up to five)", fontWeight = FontWeight.SemiBold)
                        attachableVisualRegions.forEach { region ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(
                                    checked = region.id in selectedVisualRegionIds,
                                    enabled = region.id in selectedVisualRegionIds || selectedVisualRegionIds.size < 5,
                                    onCheckedChange = { checked ->
                                        cloudVerifyConsent = false
                                        if (checked) {
                                            val proposed = selectedVisualRegionIds + region.id
                                            val totalBytes = visualRegions
                                                .filter { it.id in proposed }
                                                .sumOf { visualCropBytes[it.id]?.size?.toLong() ?: 0L }
                                            if (totalBytes > 8L * 1024L * 1024L) {
                                                verifyMessage = "Selected visual crops exceed the 8 MB combined upload limit. Remove a crop or select smaller regions."
                                            } else {
                                                selectedVisualRegionIds = proposed
                                                verifyMessage = null
                                            }
                                        } else {
                                            selectedVisualRegionIds = selectedVisualRegionIds - region.id
                                            verifyMessage = null
                                        }
                                    },
                                )
                                visualCropPreviews[region.id]?.let { crop ->
                                    Image(bitmap = crop, contentDescription = region.label, modifier = Modifier.size(64.dp).padding(end = 8.dp), contentScale = ContentScale.Crop)
                                }
                                Column(Modifier.weight(1f)) {
                                    Text(region.label, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                                    if (region.annotation.isNotBlank()) Text(region.annotation, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                        Text("${selectedVisualRegionIds.size} of 5 visual crops selected. Only selected crops are attached.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = cloudVerifyConsent, onCheckedChange = { cloudVerifyConsent = it })
                        Text(
                            if (selectedVisualRegionIds.isEmpty()) "I agree to send the question and reviewed text to Shadecode cloud AI when I press the button. This requires internet."
                            else "I agree to send the question, reviewed text and only the selected visual crops, labels and notes to Shadecode cloud AI when I press the button. This requires internet. Offline visual marking and help are not yet available.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    Button(
                        onClick = {
                            val chosen = subjects.firstOrNull { it.id == verifySubjectId }
                            if (chosen == null) {
                                verifyMessage = "Choose one of your enrolled subjects."
                            } else {
                                verifying = true
                                verifyMessage = "Sending reviewed text securely to Cortex Verify…"
                                verifyResult = null
                                scope.launch {
                                    try {
                                        val result = withContext(Dispatchers.IO) {
                                            val visualEvidence = activeArtifactId?.let { artifactId ->
                                                visualRegions.filter { it.id in selectedVisualRegionIds }.take(5).mapNotNull { region ->
                                                    extractStore.loadVisualCrop(artifactId, region.id)?.let { bytes ->
                                                        NativeVerifyVisualEvidence(region.label, region.annotation, bytes)
                                                    }
                                                }
                                            }.orEmpty()
                                            verifyApi.submit(
                                                session = session,
                                                subject = chosen.name,
                                                subjectId = chosen.id,
                                                mode = verifyMode,
                                                question = verifyQuestion,
                                                studentAnswer = editableText,
                                                helpLevel = helpLevel,
                                                visualEvidence = visualEvidence,
                                            )
                                        }
                                        verifyResult = result
                                        verifyMessage = "Cortex response received. Review the guidance carefully."
                                    } catch (error: Exception) {
                                        verifyMessage = error.message ?: "Cortex Verify could not complete the request."
                                    } finally {
                                        verifying = false
                                    }
                                }
                            }
                        },
                        enabled = !verifying && cloudVerifyConsent && !processing && (editableText.isNotBlank() || verifyQuestion.isNotBlank() || selectedVisualRegionIds.isNotEmpty()) && subjects.isNotEmpty(),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(if (verifying) "Verifying…" else if (verifyMode == "check") "Mark my work" else "Help me understand")
                    }
                    verifyMessage?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp)) }
                    verifyResult?.let { result ->
                        Spacer(Modifier.height(10.dp))
                        if (verifyMode == "check") {
                            Text(if (result.optBoolean("correct")) "Cortex verdict: Correct" else "Cortex verdict: Review needed", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                            if (result.has("score")) Text("Estimated score: ${result.optDouble("score").toInt()}%")
                            result.optString("cortexInsight").takeIf { it.isNotBlank() }?.let { Text(it, modifier = Modifier.padding(top = 6.dp)) }
                            result.optJSONArray("steps")?.let { steps ->
                                for (index in 0 until steps.length()) {
                                    val step = steps.optJSONObject(index) ?: continue
                                    Text("Step ${index + 1} · ${step.optString("status").uppercase()}", fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp))
                                    Text(step.optString("description"))
                                    step.optString("note").takeIf { it.isNotBlank() }?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                                }
                            }
                            result.optString("feedback").takeIf { it.isNotBlank() }?.let { Text("Next improvement: $it", fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp)) }
                        } else {
                            val helpText = result.optString("hint").ifBlank { result.optString("method") }.ifBlank { result.optString("solution") }
                            Text("Cortex guidance", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                            Text(helpText, modifier = Modifier.padding(top = 6.dp))
                            result.optString("finalAnswer").takeIf { it.isNotBlank() }?.let { Text("Final answer: $it", fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp)) }
                        }
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp)) {
                    Text("Saved extracts on this device", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(6.dp))
                    Text("Private to this app on this device. Up to 20 recent extracts and their source images are kept; older ones are removed automatically.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = artifactSearch,
                        onValueChange = { artifactSearch = it },
                        label = { Text("Search saved extracts") },
                        placeholder = { Text("Search titles or extracted text") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(8.dp))
                    if (savedArtifacts.isEmpty()) {
                        Text("Nothing saved yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else if (filteredArtifacts.isEmpty()) {
                        Text("No saved extracts match that search.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        filteredArtifacts.forEach { artifact ->
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(artifact.title, fontWeight = FontWeight.SemiBold)
                                    Text(artifact.editedText.lineSequence().firstOrNull().orEmpty().take(90).ifBlank { "Empty text extract" }, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                }
                                TextButton(onClick = {
                                    selectedImage = null
                                    activeArtifactId = artifact.id
                                    artifactTitle = artifact.title
                                    rawOcr = artifact.rawOcr
                                    editableText = artifact.editedText
                                    extractionEngine = artifact.extractionEngine
                                    extractionRegions = artifact.extractionRegions
                                    visualRegions = artifact.visualRegions
                                    selectedVisualRegionIds = emptySet()
                                    visualCropBytes = emptyMap()
                                    visualCropPreviews = emptyMap()
                                    redactionTerms = ""
                                    verifyResult = null
                                    scope.launch {
                                        val restored = withContext(Dispatchers.IO) {
                                            val sourceBitmap = extractStore.loadSourceImage(artifact.id)?.let { bytes -> BitmapFactory.decodeByteArray(bytes, 0, bytes.size) }
                                            val sourcePreview = sourceBitmap?.let { bitmap ->
                                                val scale = minOf(1f, 1200f / maxOf(bitmap.width, bitmap.height).toFloat())
                                                if (scale < 1f) Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt().coerceAtLeast(1), (bitmap.height * scale).toInt().coerceAtLeast(1), true).asImageBitmap() else bitmap.asImageBitmap()
                                            }
                                            val crops = artifact.visualRegions.mapNotNull { region ->
                                                extractStore.loadVisualCrop(artifact.id, region.id)?.let { bytes -> BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()?.let { region.id to it } }
                                            }.toMap()
                                            Triple(sourceBitmap, sourcePreview, crops)
                                        }
                                        visualSourceBitmap = restored.first
                                        imagePreview = restored.second
                                        visualCropPreviews = restored.third
                                        message = buildString {
                                            append(if (imagePreview != null) "Loaded saved extract and its private source image." else "Loaded saved text. This older extract has no saved source image.")
                                            artifact.extractionEngine?.let { append(" OCR engine: ").append(it).append(".") }
                                            append(" ").append(artifact.extractionRegions.size).append(" source text regions retained.")
                                        }
                                    }
                                }, enabled = !processing) { Text("Open") }
                                TextButton(onClick = {
                                    scope.launch {
                                        val deleted = withContext(Dispatchers.IO) { extractStore.delete(artifact.id) }
                                        savedArtifacts = withContext(Dispatchers.IO) { extractStore.list() }
                                        if (activeArtifactId == artifact.id) activeArtifactId = null
                                        message = if (deleted) "Saved extract deleted from this device." else "Could not delete that extract."
                                    }
                                }) { Text("Delete") }
                            }
                        }
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface), shape = MaterialTheme.shapes.large) {
                Column(Modifier.fillMaxWidth().padding(18.dp)) {
                    Text("3. Redact text before sharing", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Text("Enter exact names or phrases separated by commas. This creates a redacted text copy only; it does not erase pixels or redact the original image.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = redactionTerms,
                        onValueChange = { redactionTerms = it },
                        label = { Text("Phrases to redact") },
                        placeholder = { Text("e.g. student name, phone number") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))
                    Text("Redacted preview", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        if (redactedPreview.isBlank()) "The redacted text preview will appear here."
                        else redactedPreview,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(10.dp))
                    Button(
                        onClick = { copyText(redactedPreview) },
                        enabled = editableText.isNotBlank() && redactionTerms.split(",").any { it.trim().isNotEmpty() },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Copy redacted text") }
                }
            }
        }
        item {
            Text(
                "Local-first privacy: the selected image is processed on this device. This first version extracts text only; it does not yet understand graphs/diagrams, translate offline, transcribe audio/video, or redact source-image pixels. Always check OCR output before using it for exam work.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(24.dp))
        }
    }
}


internal fun isRetryableSyncFailure(error: Throwable): Boolean {
    if (error is IOException || error is SocketTimeoutException) return true
    val message = error.message.orEmpty()
    return Regex("Request failed \\((429|5[0-9]{2})\\)").containsMatchIn(message) ||
        message.contains("timed out", ignoreCase = true) ||
        message.contains("unable to resolve host", ignoreCase = true) ||
        message.contains("failed to connect", ignoreCase = true)
}


private fun String?.toNativeDestinationIndex(): Int =
    this?.takeIf { it.isNotBlank() }?.let { nativeDestinationIndexForHref("/" + it.trimStart('/')) } ?: 0

@Composable
private fun NativeNotificationPreferenceRow(label: String, checked: Boolean, enabled: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().height(44.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium)
        androidx.compose.material3.Switch(checked = checked, onCheckedChange = onCheckedChange, enabled = enabled)
    }
}
