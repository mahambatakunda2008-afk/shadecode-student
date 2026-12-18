package com.shadecode.student

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.RecordVoiceOver
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.TextButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue

/**
 * Owns the native destination switch and the app-level scaffold.
 * Screen state and data remain in StudentShell so switching destinations
 * never resets an active learning session or account-scoped data.
 */
@Composable
internal fun StudentDestinationHost(
    selected: Int,
    initialRoute: String?,
    session: NativeSession,
    api: NativeApi,
    profile: NativeProfile?,
    subjects: List<NativeSubjectEntity>,
    loading: Boolean,
    error: String?,
    focusDuration: Int,
    focusRemaining: Int,
    focusRunning: Boolean,
    focusStatus: String?,
    database: NativeDatabase,
    sessionStore: NativeStore,
    onSelectDestination: (Int) -> Unit,
    onFocusDurationSelected: (Int) -> Unit,
    onFocusToggle: () -> Unit,
    onFocusReset: () -> Unit,
    onProfileSaved: (NativeProfile) -> Unit,
    onSignOut: () -> Unit,
) {
    var showExamHub by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var showExamSimulation by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var showVirtualLab by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var showTasks by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var showCalendar by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var showNotifications by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var showAnnouncements by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var showSchoolMessages by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var selectedConversationId by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<String?>(null) }
    var selectedAnnouncementId by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<String?>(null) }
    var unreadNotifications by androidx.compose.runtime.remember { androidx.compose.runtime.mutableIntStateOf(0) }
    var showSpeechStudio by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var speechDraft by androidx.compose.runtime.remember(session.userId) { androidx.compose.runtime.mutableStateOf("") }

    androidx.compose.runtime.LaunchedEffect(initialRoute) {
        val route = initialRoute?.substringBefore("?")?.substringBefore("#")?.trimEnd('/')?.lowercase().orEmpty()
        showTasks = route == "tasks" || route.startsWith("tasks/")
        showCalendar = route == "calendar" || route.startsWith("calendar/")
        showExamHub = route == "past-papers" || route.startsWith("past-papers/") ||
            route == "exam" || route.startsWith("exam/")
        showExamSimulation = route == "exam-sim" || route.startsWith("exam-sim/")
        showVirtualLab = route == "virtual-lab" || route.startsWith("virtual-lab/")
        showNotifications = route == "notifications"
        showAnnouncements = route == "announcements" || route.startsWith("announcements/")
        showSchoolMessages = route == "school-messages" || route.startsWith("school-messages/")
        selectedConversationId = route.substringAfter("school-messages/", "").takeIf { it.matches(Regex("[0-9a-fA-F-]{36}")) }
        selectedAnnouncementId = route.substringAfter("announcements/", "").takeIf { it.matches(Regex("[0-9a-fA-F-]{36}")) }
    }

    androidx.compose.runtime.LaunchedEffect(session.accessToken, showNotifications, selected) {
        if (!showNotifications) {
            runCatching {
                withContext(Dispatchers.IO) {
                    val items = api.loadNotifications(session)
                    val preferences = api.loadNotificationPreferences(session)
                    unreadNotifications = items.count { it.readAt == null && preferencesForType(it.type, preferences) }
                }
            }
        }
    }

    androidx.activity.compose.BackHandler(enabled = showNotifications || showAnnouncements || showSchoolMessages || showExamHub || showExamSimulation || showVirtualLab || showTasks || showCalendar) {
        when {
            showNotifications -> showNotifications = false
            showAnnouncements -> { showAnnouncements = false; selectedAnnouncementId = null }
            showSchoolMessages -> { showSchoolMessages = false; selectedConversationId = null }
            showVirtualLab -> showVirtualLab = false
            showTasks -> showTasks = false
            showCalendar -> showCalendar = false
            showExamSimulation -> showExamSimulation = false
            else -> showExamHub = false
        }
    }

    Scaffold(
        floatingActionButton = {
            FloatingActionButton(onClick = { showSpeechStudio = true }) {
                Icon(Icons.Default.RecordVoiceOver, contentDescription = "Open Shadecode Speech")
            }
        },
        containerColor = ShadeBackground,
        topBar = {
            if (!showNotifications && !showAnnouncements && !showSchoolMessages && !showExamHub && !showExamSimulation && !showVirtualLab && !showTasks && !showCalendar) {
                Row(
                    modifier = Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Shadecode Student", style = androidx.compose.material3.MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.weight(1f))
                    IconButton(onClick = { showSchoolMessages = true; selectedConversationId = null }) {
                        Icon(Icons.Default.Email, contentDescription = "Teacher messages")
                    }
                    IconButton(onClick = { showCalendar = true }) {
                        Icon(Icons.Default.DateRange, contentDescription = "Calendar")
                    }
                    IconButton(onClick = { showNotifications = true }) {
                        BadgedBox(
                            badge = {
                                if (unreadNotifications > 0) {
                                    Badge { Text(if (unreadNotifications > 99) "99+" else unreadNotifications.toString()) }
                                }
                            },
                        ) {
                            Icon(Icons.Default.Notifications, contentDescription = "Notifications")
                        }
                    }
                }
            }
        },
        bottomBar = {
            if (!showNotifications && !showAnnouncements && !showSchoolMessages && !showExamHub && !showExamSimulation && !showVirtualLab && !showTasks) {
                StudentBottomNavigation(selected = selected, onSelect = onSelectDestination)
            }
        },
    ) { padding ->
        when {
            showSchoolMessages -> NativeSchoolMessagesScreen(
                padding = padding, session = session, api = api,
                initialConversationId = selectedConversationId,
                onBack = { showSchoolMessages = false; selectedConversationId = null },
            )
            showAnnouncements -> NativeAnnouncementsScreen(
                padding = padding,
                session = session,
                api = api,
                initialAnnouncementId = selectedAnnouncementId,
                onBack = { showAnnouncements = false; selectedAnnouncementId = null },
            )
            showNotifications -> NativeNotificationCenterScreen(
                padding = padding,
                session = session,
                api = api,
                onBack = { showNotifications = false },
                onNavigate = { href ->
                    val path = href.substringBefore("?").substringBefore("#").trimEnd('/').lowercase()
                    when {
                        path == "/school-messages" || path.startsWith("/school-messages/") -> {
                            selectedConversationId = path.substringAfter("/school-messages/", "").takeIf { it.matches(Regex("[0-9a-f-]{36}")) }
                            showSchoolMessages = true
                        }
                        path == "/announcements" || path.startsWith("/announcements/") -> {
                            selectedAnnouncementId = path.substringAfter("/announcements/", "").takeIf { it.matches(Regex("[0-9a-f-]{36}")) }
                            showAnnouncements = true
                        }
                        path == "/tasks" || path.startsWith("/tasks/") -> showTasks = true
                        path == "/calendar" || path.startsWith("/calendar/") -> showCalendar = true
                        path == "/exam-sim" || path.startsWith("/exam-sim/") -> showExamSimulation = true
                        path == "/exam" || path.startsWith("/exam/") ||
                            path == "/past-papers" || path.startsWith("/past-papers/") -> showExamHub = true
                        path == "/virtual-lab" || path.startsWith("/virtual-lab/") -> showVirtualLab = true
                        else -> onSelectDestination(nativeDestinationIndexForHref(href))
                    }
                    showNotifications = false
                },
            )
            showVirtualLab -> NativeVirtualLabScreen(padding, session, api, onBack = { showVirtualLab = false })
            showTasks -> NativeTasksScreen(padding, session, api, subjects)
            showCalendar -> NativeCalendarScreen(padding = padding, onBack = { showCalendar = false })
            showExamHub -> NativeExamHubScreen(padding, session, api, subjects, onBack = { showExamHub = false })
            showExamSimulation -> NativeExamSimulationScreen(
                padding, session, api, subjects,
                onBack = { showExamSimulation = false },
                onBrowsePastPapers = { showExamSimulation = false; showExamHub = true },
            )
            else -> when (selected) {
                0 -> DashboardScreen(
                    padding, session, api, database, profile, subjects, loading, error,
                    onOpenExamHub = { showExamHub = true },
                    onOpenExamSimulation = { showExamSimulation = true },
                    onOpenVirtualLab = { showVirtualLab = true },
                    onOpenTasks = { showTasks = true },
                )
                5 -> NativeTimetableScreen(padding, session, api, subjects)
                1 -> LearnNativeScreen(padding, session, profile, subjects, database, api, sessionStore)
                2 -> NativePracticeScreen(
                    padding = padding,
                    subjects = subjects,
                    database = database,
                    focusDuration = focusDuration,
                    focusRemaining = focusRemaining,
                    focusRunning = focusRunning,
                    onFocusDurationSelected = onFocusDurationSelected,
                    onFocusToggle = onFocusToggle,
                    onFocusReset = onFocusReset,
                    focusStatus = focusStatus,
                )
                3 -> SnapExtractScreen(padding, session, subjects)
                else -> ProfileNativeScreen(
                    padding = padding,
                    session = session,
                    profile = profile,
                    api = api,
                    sessionStore = sessionStore,
                    onProfileSaved = onProfileSaved,
                    onSignOut = onSignOut,
                )
            }
        }
    }
    if (showSpeechStudio) {
        AlertDialog(
            onDismissRequest = { showSpeechStudio = false },
            title = { Text("Shadecode Speech") },
            text = {
                androidx.compose.foundation.layout.Column(
                    verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(10.dp),
                ) {
                    Text("Use speech from anywhere in Student. Paste or enter text to hear it read aloud.")
                    OutlinedTextField(
                        value = speechDraft,
                        onValueChange = { speechDraft = it },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 3,
                        maxLines = 6,
                        label = { Text("Text to speak") },
                    )
                    if (speechDraft.isNotBlank()) {
                        ShadecodeSpeechSynthesisControls(
                            text = speechDraft,
                            session = session,
                            api = api,
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSpeechStudio = false }) { Text("Close") }
            },
        )
    }
}
