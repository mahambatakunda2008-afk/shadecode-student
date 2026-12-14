package com.shadecode.student

import androidx.compose.material3.Scaffold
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

    androidx.activity.compose.BackHandler(enabled = showExamHub || showExamSimulation || showVirtualLab || showTasks) {
        when {
            showVirtualLab -> showVirtualLab = false
            showTasks -> showTasks = false
            showExamSimulation -> showExamSimulation = false
            else -> showExamHub = false
        }
    }

    Scaffold(
        containerColor = ShadeBackground,
        bottomBar = {
            if (!showExamHub && !showExamSimulation && !showVirtualLab && !showTasks) {
                StudentBottomNavigation(selected = selected, onSelect = onSelectDestination)
            }
        },
    ) { padding ->
        when {
            showVirtualLab -> NativeVirtualLabScreen(padding, onBack = { showVirtualLab = false })
            showTasks -> NativeTasksScreen(padding, session, api, subjects)
            showExamHub -> NativeExamHubScreen(padding, session, api, subjects, onBack = { showExamHub = false })
            showExamSimulation -> NativeExamSimulationScreen(
                padding, session, api, subjects,
                onBack = { showExamSimulation = false },
                onBrowsePastPapers = { showExamSimulation = false; showExamHub = true },
            )
            else -> when (selected) {
                0 -> DashboardScreen(
                    padding, session, api, profile, subjects, loading, error,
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
}
