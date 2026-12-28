package com.shadecode.student.desktop

import com.shadecode.student.core.StudyPlanSnapshot
import com.shadecode.student.core.StudySession
import com.shadecode.student.core.StudySessionState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.DayOfWeek
import java.time.temporal.TemporalAdjusters
import java.time.format.DateTimeFormatter
import java.util.UUID
import javax.swing.JFileChooser
import java.io.File

internal fun isWithinPlannerWeek(startsAtEpochMillis: Long, weekStart: LocalDate, zoneId: ZoneId): Boolean {
    val day = Instant.ofEpochMilli(startsAtEpochMillis).atZone(zoneId).toLocalDate()
    return !day.isBefore(weekStart) && !day.isAfter(weekStart.plusDays(6))
}

/** Native planner: authenticated cloud plan plus a clearly separate local-only quick-session lane. */
@Composable
internal fun DesktopStudyPlanner(
    learnerId: String,
    quickStore: FileStudyPlanStore,
    cloudRepository: DesktopStudyPlanRepository?,
    reminderStore: FileStudyReminderStore,
    windowsReminderScheduler: WindowsScheduledReminderScheduler?,
    reminderPreferenceStore: WindowsReminderPreferenceStore,
) {
    val scope = rememberCoroutineScope()
    val formatter = remember { DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm") }
    val zoneId = remember { ZoneId.systemDefault() }
    var weekStart by remember(learnerId) {
        mutableStateOf(LocalDate.now(zoneId).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)))
    }
    var cloudPlan by remember(learnerId) { mutableStateOf<StudyPlanSnapshot?>(null) }
    var quickPlan by remember(learnerId) { mutableStateOf<StudyPlanSnapshot?>(null) }
    var title by remember(learnerId) { mutableStateOf("My quick sessions") }
    var subject by remember(learnerId) { mutableStateOf("") }
    var topic by remember(learnerId) { mutableStateOf("") }
    var startsAt by remember(learnerId) {
        mutableStateOf(LocalDateTime.now().plusHours(1).withSecond(0).withNano(0).format(formatter))
    }
    var duration by remember(learnerId) { mutableStateOf("45") }
    var loading by remember(learnerId) { mutableStateOf(true) }
    var saving by remember(learnerId) { mutableStateOf(false) }
    var message by remember(learnerId) { mutableStateOf<String?>(null) }
    var reminderSessionIds by remember(learnerId) { mutableStateOf<Set<String>>(emptySet()) }
    var backgroundNotificationsEnabled by remember(learnerId) { mutableStateOf(false) }
    var reminderPreferenceLoaded by remember(learnerId) { mutableStateOf(false) }
    var activeTimerSessionId by remember(learnerId) { mutableStateOf<String?>(null) }
    var timerStartedAtNanos by remember(learnerId) { mutableStateOf<Long?>(null) }
    var elapsedTimerSeconds by remember(learnerId) { mutableStateOf(0L) }

    LaunchedEffect(activeTimerSessionId, timerStartedAtNanos) {
        val started = timerStartedAtNanos ?: return@LaunchedEffect
        while (activeTimerSessionId != null) {
            elapsedTimerSeconds = ((System.nanoTime() - started).coerceAtLeast(0L) / 1_000_000_000L)
            delay(1_000)
        }
    }

    LaunchedEffect(learnerId, reminderStore, reminderPreferenceStore) {
        val initiallyPending = withContext(Dispatchers.IO) { reminderStore.list(learnerId) }
        val notificationsEnabled = withContext(Dispatchers.IO) {
            reminderPreferenceStore.isEnabled(learnerId)
        }
        backgroundNotificationsEnabled = notificationsEnabled
        reminderPreferenceLoaded = true
        withContext(Dispatchers.IO) {
            initiallyPending.filter { reminder ->
                windowsReminderScheduler?.consumeDeliveredMarker(learnerId, reminder.sessionId) == true
            }.forEach { reminder -> reminderStore.cancel(learnerId, reminder.sessionId) }
        }
        val pendingReminders = withContext(Dispatchers.IO) { reminderStore.list(learnerId) }
        reminderSessionIds = pendingReminders.map { it.sessionId }.toSet()
        runCatching {
            withContext(Dispatchers.IO) {
                if (notificationsEnabled) {
                    windowsReminderScheduler?.reconcile(pendingReminders)
                } else {
                    pendingReminders.forEach { reminder ->
                        windowsReminderScheduler?.cancel(learnerId, reminder.sessionId)
                    }
                }
            }
        }.onFailure {
            message = "Some Windows reminder tasks could not be reconciled. Your local reminders remain saved."
        }
        while (true) {
            val id = learnerId
            if (id != null) {
                val deliveredAt = System.currentTimeMillis()
                val deliveredByWindows = withContext(Dispatchers.IO) {
                    reminderStore.list(id).filter { reminder ->
                        windowsReminderScheduler?.consumeDeliveredMarker(id, reminder.sessionId) == true
                    }.also { delivered ->
                        delivered.forEach { reminder -> reminderStore.cancel(id, reminder.sessionId) }
                    }
                }
                if (deliveredByWindows.isNotEmpty()) {
                    reminderSessionIds = reminderSessionIds - deliveredByWindows.map { it.sessionId }.toSet()
                }
                val due = withContext(Dispatchers.IO) {
                    reminderStore.claimDue(id, deliveredAt)
                }
                if (due.isNotEmpty()) {
                    reminderSessionIds = reminderSessionIds - due.map { it.sessionId }.toSet()
                    // If the in-app poll wins the race with Task Scheduler, cancel the OS task
                    // before surfacing the same reminder here.
                    due.forEach { reminder ->
                        runCatching {
                            withContext(Dispatchers.IO) {
                                windowsReminderScheduler?.cancel(id, reminder.sessionId)
                            }
                        }
                    }
                    message = due.joinToString(
                        prefix = "Study reminder(s): ",
                        separator = " · ",
                    ) { reminder ->
                        val remaining = (reminder.startsAtEpochMillis - deliveredAt).coerceAtLeast(0L)
                        val minutes = (remaining + 59_999L) / 60_000L
                        "${reminder.title} (${if (minutes == 0L) "starting now" else "in $minutes min"})"
                    }
                    // Acknowledge only after the reminder has been surfaced in the running app.
                    // A persistence failure must not terminate this polling coroutine: the lease
                    // expires and the reminder can be retried on a later poll.
                    var acknowledgementFailed = false
                    due.forEach { reminder ->
                        try {
                            withContext(Dispatchers.IO) {
                                reminderStore.markDelivered(
                                id,
                                reminder.sessionId,
                                requireNotNull(reminder.claimToken),
                                deliveredAt,
                            )
                            }
                        } catch (cancelled: kotlinx.coroutines.CancellationException) {
                            throw cancelled
                        } catch (_: Exception) {
                            acknowledgementFailed = true
                        }
                    }
                    if (acknowledgementFailed) {
                        message = "Study reminder shown, but its delivery status could not be saved. It may appear again after retry."
                    }
                }
            }
            delay(15_000)
        }
    }

    LaunchedEffect(learnerId, quickStore, cloudRepository) {
        loading = true
        try {
            cloudPlan = cloudRepository?.loadPlan(learnerId)
            quickPlan = withContext(Dispatchers.IO) { quickStore.readPlan(learnerId) }
            if (quickPlan != null) title = quickPlan!!.title
        } catch (_: Exception) {
            message = "Your planner could not be refreshed. Saved offline sessions remain on this device."
            quickPlan = withContext(Dispatchers.IO) { quickStore.readPlan(learnerId) }
        } finally {
            loading = false
        }
    }

    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Study Planner", style = MaterialTheme.typography.titleLarge)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Button(onClick = { weekStart = weekStart.minusWeeks(1) }, enabled = !saving) {
                Text("Previous week")
            }
            Column(horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally) {
                Text(
                    "${weekStart.format(DateTimeFormatter.ofPattern("d MMM"))} – ${weekStart.plusDays(6).format(DateTimeFormatter.ofPattern("d MMM yyyy"))}",
                    style = MaterialTheme.typography.titleSmall,
                )
                Button(onClick = {
                    weekStart = LocalDate.now(zoneId).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
                }, enabled = !saving) { Text("This week") }
            }
            Button(onClick = { weekStart = weekStart.plusWeeks(1) }, enabled = !saving) {
                Text("Next week")
            }
        }
        Text(
            "Your signed-in study plan syncs through Shadecode. Quick sessions are stored separately on this device.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.secondary,
        )
        if (windowsReminderScheduler != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Checkbox(
                    checked = backgroundNotificationsEnabled,
                    enabled = reminderPreferenceLoaded && !saving,
                    onCheckedChange = { enabled ->
                        scope.launch {
                            val preferenceSaved = runCatching {
                                withContext(Dispatchers.IO) {
                                    reminderPreferenceStore.setEnabled(learnerId, enabled)
                                }
                            }
                            if (preferenceSaved.isFailure) {
                                message = "Could not save the Windows notification preference. No reminder tasks were changed."
                                return@launch
                            }
                            backgroundNotificationsEnabled = enabled
                            val taskUpdate = runCatching {
                                withContext(Dispatchers.IO) {
                                    val pending = reminderStore.list(learnerId)
                                    if (enabled) {
                                        windowsReminderScheduler.reconcile(pending)
                                    } else {
                                        pending.forEach { reminder ->
                                            windowsReminderScheduler.cancel(learnerId, reminder.sessionId)
                                        }
                                    }
                                }
                            }
                            message = when {
                                taskUpdate.isFailure && enabled ->
                                    "Windows notifications are enabled, but some reminders could not be scheduled. Your local reminders remain saved."
                                taskUpdate.isFailure ->
                                    "Windows notifications are disabled. Some old Windows tasks could not be cancelled; review them before relying on this device."
                                enabled ->
                                    "Windows notifications enabled. Upcoming study reminders may appear while Shadecode Student is closed."
                                else ->
                                    "Windows notifications disabled. Your reminders remain saved and will appear while the app is running."
                            }
                        }
                    },
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text("Windows notifications", style = MaterialTheme.typography.bodyLarge)
                    Text(
                        "Allow study reminders while the app is closed. Off by default; local in-app reminders remain available.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.secondary,
                    )
                }
            }
        }
        Button(
            enabled = !loading && !saving,
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                val chooser = JFileChooser().apply {
                    dialogTitle = "Import calendar events"
                    fileFilter = javax.swing.filechooser.FileNameExtensionFilter("iCalendar files (*.ics)", "ics")
                }
                if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                    val selected = chooser.selectedFile
                    saving = true
                    scope.launch {
                        try {
                            val current = quickPlan
                            val planId = current?.id ?: UUID.randomUUID().toString()
                            val now = System.currentTimeMillis()
                            val parsed = withContext(Dispatchers.IO) {
                                require(selected.isFile && selected.length() <= 2L * 1024L * 1024L) {
                                    "Choose an iCalendar file no larger than 2 MB."
                                }
                                IcsStudyCalendarImporter.parse(
                                    content = selected.readText(Charsets.UTF_8),
                                    learnerId = learnerId,
                                    planId = planId,
                                    defaultZone = zoneId,
                                )
                            }
                            val existingIds = current?.sessions.orEmpty().map { it.id }.toSet()
                            val additions = parsed.sessions.filterNot { it.id in existingIds }
                            if (additions.isNotEmpty()) {
                                val updated = StudyPlanSnapshot(
                                    id = planId,
                                    learnerId = learnerId,
                                    title = current?.title ?: "Imported calendar events",
                                    timeZoneId = zoneId.id,
                                    revision = (current?.revision ?: 0L) + 1L,
                                    updatedAtEpochMillis = now,
                                    sessions = current?.sessions.orEmpty() + additions,
                                )
                                withContext(Dispatchers.IO) { quickStore.savePlan(updated) }
                                quickPlan = updated
                            }
                            message = "Imported ${additions.size} new event(s) locally. ${parsed.sessions.size - additions.size} duplicate(s) ignored; ${parsed.skippedRecurringEvents} recurring event(s) skipped."
                        } catch (error: Exception) {
                            message = error.message ?: "The calendar file could not be imported."
                        } finally {
                            saving = false
                        }
                    }
                }
            },
        ) { Text("Import calendar events (.ics)") }
        Button(
            enabled = !loading && !saving,
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                val chooser = JFileChooser().apply {
                    dialogTitle = "Export this study week"
                    selectedFile = File("shadecode-study-week-${weekStart}.ics")
                    fileFilter = javax.swing.filechooser.FileNameExtensionFilter("iCalendar files (*.ics)", "ics")
                }
                if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                    val target = chooser.selectedFile.let {
                        if (it.extension.equals("ics", ignoreCase = true)) it else File(it.parentFile, "${it.name}.ics")
                    }
                    val cloudSessions = cloudPlan?.let { current ->
                        val planZone = runCatching { ZoneId.of(current.timeZoneId) }.getOrDefault(zoneId)
                        current.sessions.filter { isWithinPlannerWeek(it.startsAtEpochMillis, weekStart, planZone) }
                    }.orEmpty()
                    val localSessions = quickPlan?.sessions.orEmpty().filter {
                        isWithinPlannerWeek(it.startsAtEpochMillis, weekStart, zoneId)
                    }
                    val calendar = IcsStudyCalendarExporter.createCalendar(cloudSessions, localSessions)
                    saving = true
                    scope.launch {
                        try {
                            withContext(Dispatchers.IO) { target.writeText(calendar, Charsets.UTF_8) }
                            message = "Study week exported to ${target.name}. No calendar account was accessed."
                        } catch (_: Exception) {
                            message = "The calendar file could not be saved. Your study sessions remain unchanged."
                        } finally {
                            saving = false
                        }
                    }
                }
            },
        ) { Text("Export this week to calendar (.ics)") }
        if (loading) {
            CircularProgressIndicator()
        } else {
            cloudPlan?.let { current ->
                Text("Your study plan", style = MaterialTheme.typography.titleMedium)
                val completed = current.sessions.count { it.state == StudySessionState.COMPLETED }
                Text("${current.sessions.size} scheduled · $completed completed · ${current.sessions.size - completed} remaining")
                if (current.sessions.isEmpty()) Text("Your cloud plan has no scheduled sessions yet.")
                if (current.sessions.isNotEmpty() && cloudRepository != null) {
                    Button(
                        enabled = !saving,
                        onClick = {
                            saving = true
                            scope.launch {
                                try {
                                    val synced = withContext(Dispatchers.IO) {
                                        cloudRepository.syncPendingProgress(learnerId)
                                    }
                                    message = if (synced) {
                                        "Study plan progress sync check completed."
                                    } else {
                                        "Study progress remains saved locally and will retry when connectivity returns."
                                    }
                                } catch (_: Exception) {
                                    message = "Study progress remains saved locally. Sync can be retried later."
                                } finally {
                                    saving = false
                                }
                            }
                        },
                    ) {
                        if (saving) CircularProgressIndicator() else Text("Retry study plan sync")
                    }
                }
                val planZone = runCatching { ZoneId.of(current.timeZoneId) }.getOrDefault(zoneId)
                val orderedSessions = current.sessions.filter { session ->
                    isWithinPlannerWeek(session.startsAtEpochMillis, weekStart, planZone)
                }.sortedBy { it.startsAtEpochMillis }
                Text("${orderedSessions.size} session(s) this week", style = MaterialTheme.typography.bodySmall)
                orderedSessions.forEachIndexed { index, session ->
                    val sessionDay = Instant.ofEpochMilli(session.startsAtEpochMillis).atZone(planZone).toLocalDate()
                    val previousDay = orderedSessions.getOrNull(index - 1)?.let {
                        Instant.ofEpochMilli(it.startsAtEpochMillis).atZone(planZone).toLocalDate()
                    }
                    if (index == 0 || previousDay != sessionDay) {
                        val today = java.time.LocalDate.now(planZone)
                        val dayLabel = when (sessionDay) {
                            today -> "Today"
                            today.plusDays(1) -> "Tomorrow"
                            else -> sessionDay.format(DateTimeFormatter.ofPattern("EEEE, d MMMM"))
                        }
                        Text(dayLabel, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                    }
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        val date = Instant.ofEpochMilli(session.startsAtEpochMillis)
                            .atZone(runCatching { ZoneId.of(current.timeZoneId) }.getOrDefault(zoneId))
                            .format(DateTimeFormatter.ofPattern("EEE, d MMM yyyy"))
                        Text(session.subject, style = MaterialTheme.typography.bodyLarge)
                        Text(session.topic ?: session.title)
                        Text(
                            "$date · ${session.durationMinutes} min",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.secondary,
                        )
                        if (session.state != StudySessionState.COMPLETED) {
                        Button(
                            enabled = !saving,
                            onClick = {
                                val now = System.currentTimeMillis()
                                if (session.startsAtEpochMillis <= now) {
                                    message = "This session has already started. Choose an upcoming session for a reminder."
                                } else {
                                    val remindAt = maxOf(now, session.startsAtEpochMillis - 10L * 60L * 1000L)
                                    scope.launch {
                                        val reminder = DesktopStudyReminder(
                                            learnerId = learnerId,
                                            sessionId = session.id,
                                            title = "${session.subject}: ${session.topic ?: session.title}",
                                            startsAtEpochMillis = session.startsAtEpochMillis,
                                            remindAtEpochMillis = remindAt,
                                        )
                                        val saved = runCatching {
                                            withContext(Dispatchers.IO) { reminderStore.schedule(reminder) }
                                        }
                                        if (saved.isFailure) {
                                            message = "Could not save this study reminder."
                                        } else {
                                            reminderSessionIds = reminderSessionIds + session.id
                                            val osSchedule = runCatching {
                                                withContext(Dispatchers.IO) {
                                    backgroundNotificationsEnabled && windowsReminderScheduler?.schedule(reminder) == true
                                }
                                            }
                                            message = when {
                                                windowsReminderScheduler == null ->
                                                    "Reminder saved locally. It will appear while Shadecode Student is running."
                                                !backgroundNotificationsEnabled ->
                                                    "Reminder saved locally. Windows notifications are off; it will appear while Shadecode Student is running."
                                                osSchedule.getOrDefault(false) ->
                                                    "Windows background reminder scheduled. Delivery depends on Windows settings and device availability; overdue reminders are checked when the app opens."
                                                osSchedule.isSuccess && remindAt <= now ->
                                                    "Reminder saved locally. It is due now and will be surfaced while Shadecode Student is running."
                                                else ->
                                                    "Reminder saved locally, but Windows could not schedule its background notification. It will still be checked while the app is running."
                                            }
                                        }
                                    }
                                }
                            },
                        ) { Text("Remind me") }
                        if (session.id in reminderSessionIds) {
                            Button(
                                enabled = !saving,
                                onClick = {
                                    scope.launch {
                                        runCatching {
                                            withContext(Dispatchers.IO) {
                                                windowsReminderScheduler?.cancel(learnerId, session.id)
                                                reminderStore.cancel(learnerId, session.id)
                                            }
                                        }.onSuccess {
                                            reminderSessionIds = reminderSessionIds - session.id
                                            message = "Study reminder cancelled."
                                        }.onFailure {
                                            message = "Could not fully cancel this study reminder. Check the reminder again before relying on it."
                                        }
                                    }
                                },
                            ) { Text("Cancel reminder") }
                        }
                        }
                        if (session.state == StudySessionState.COMPLETED) {
                            Text("Completed", color = MaterialTheme.colorScheme.primary)
                        } else if (activeTimerSessionId == session.id) {
                            val minutes = elapsedTimerSeconds / 60
                            val seconds = elapsedTimerSeconds % 60
                            Text("Focus timer: %02d:%02d".format(minutes, seconds))
                            Button(
                                enabled = !saving && cloudRepository != null,
                                onClick = {
                                    val repository = cloudRepository ?: return@Button
                                    val actualMinutes = (elapsedTimerSeconds / 60).coerceIn(1, 1440).toInt()
                                    saving = true
                                    scope.launch {
                                        try {
                                            cloudPlan = withContext(Dispatchers.IO) {
                                                repository.completeSession(
                                                    learnerId = learnerId,
                                                    planId = current.id,
                                                    sessionId = session.id,
                                                    actualDurationMinutes = actualMinutes,
                                                )
                                            }
                                            val reminderCancelled = runCatching {
                                                withContext(Dispatchers.IO) {
                                                    windowsReminderScheduler?.cancel(learnerId, session.id)
                                                    reminderStore.cancel(learnerId, session.id)
                                                }
                                            }.isSuccess
                                            if (reminderCancelled) {
                                                reminderSessionIds = reminderSessionIds - session.id
                                            }
                                            activeTimerSessionId = null
                                            timerStartedAtNanos = null
                                            elapsedTimerSeconds = 0L
                                            message = if (reminderCancelled) {
                                                "Session completed. Recorded study time: $actualMinutes minute(s)."
                                            } else {
                                                "Session completed and study time recorded, but its reminder could not be cleared."
                                            }
                                        } catch (error: Exception) {
                                            message = error.message ?: "Could not save study completion."
                                        } finally {
                                            saving = false
                                        }
                                    }
                                },
                            ) {
                                if (saving) CircularProgressIndicator() else Text("Finish session")
                            }
                        } else {
                            Button(
                                enabled = !saving && cloudRepository != null,
                                onClick = {
                                    activeTimerSessionId = session.id
                                    timerStartedAtNanos = System.nanoTime()
                                    elapsedTimerSeconds = 0L
                                },
                            ) {
                                Text("Start focus timer")
                            }
                        }
                    }
                }
            } ?: Text("No active cloud study plan was found. Your quick sessions still work offline.")
            Text("Quick offline sessions", style = MaterialTheme.typography.titleMedium)
            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Plan name") },
                enabled = !saving,
            )
            OutlinedTextField(
                value = subject,
                onValueChange = { subject = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Subject") },
                enabled = !saving,
            )
            OutlinedTextField(
                value = topic,
                onValueChange = { topic = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Topic (optional)") },
                enabled = !saving,
            )
            OutlinedTextField(
                value = startsAt,
                onValueChange = { startsAt = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Start (YYYY-MM-DDTHH:MM)") },
                supportingText = { Text("Local time: ${zoneId.id}") },
                enabled = !saving,
            )
            OutlinedTextField(
                value = duration,
                onValueChange = { duration = it.filter(Char::isDigit).take(4) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Duration in minutes") },
                enabled = !saving,
            )
            Button(
                onClick = {
                    val parsedStart = runCatching { LocalDateTime.parse(startsAt, formatter) }.getOrNull()
                    val parsedDuration = duration.toIntOrNull()
                    if (title.isBlank() || subject.isBlank() || parsedStart == null || parsedDuration == null || parsedDuration !in 1..1440) {
                        message = "Enter a plan name, subject, valid local start time and duration (1–1440 minutes)."
                    } else {
                        val sessionDuration = parsedDuration ?: 45
                        saving = true
                        scope.launch {
                            try {
                                val current = quickPlan
                                val planId = current?.id ?: UUID.randomUUID().toString()
                                val now = System.currentTimeMillis()
                                val session = StudySession(
                                    id = UUID.randomUUID().toString(),
                                    learnerId = learnerId,
                                    planId = planId,
                                    title = topic.trim().ifBlank { subject.trim() },
                                    subject = subject.trim(),
                                    topic = topic.trim().takeIf { it.isNotBlank() },
                                    startsAtEpochMillis = parsedStart.atZone(zoneId).toInstant().toEpochMilli(),
                                    durationMinutes = sessionDuration,
                                )
                                val updated = StudyPlanSnapshot(
                                    id = planId,
                                    learnerId = learnerId,
                                    title = title.trim(),
                                    timeZoneId = zoneId.id,
                                    revision = (current?.revision ?: 0L) + 1L,
                                    updatedAtEpochMillis = now,
                                    sessions = current?.sessions.orEmpty() + session,
                                )
                                withContext(Dispatchers.IO) { quickStore.savePlan(updated) }
                                quickPlan = updated
                                subject = ""
                                topic = ""
                                startsAt = LocalDateTime.now().plusHours(1).withSecond(0).withNano(0).format(formatter)
                                message = "Quick session saved on this device. It is separate from your cloud plan."
                            } catch (_: Exception) {
                                message = "The quick session could not be saved. Your previous sessions remain available."
                            } finally {
                                saving = false
                            }
                        }
                    }
                },
                enabled = !saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (saving) CircularProgressIndicator() else Text("Add quick session")
            }
            quickPlan?.let { current ->
                val orderedQuickSessions = current.sessions.filter { session ->
                    isWithinPlannerWeek(session.startsAtEpochMillis, weekStart, zoneId)
                }.sortedBy { it.startsAtEpochMillis }
                Text("${orderedQuickSessions.size} quick session(s) this week", style = MaterialTheme.typography.bodySmall)
                orderedQuickSessions.forEachIndexed { index, session ->
                    val sessionDay = Instant.ofEpochMilli(session.startsAtEpochMillis).atZone(zoneId).toLocalDate()
                    val previousDay = orderedQuickSessions.getOrNull(index - 1)?.let {
                        Instant.ofEpochMilli(it.startsAtEpochMillis).atZone(zoneId).toLocalDate()
                    }
                    if (index == 0 || previousDay != sessionDay) {
                        val today = java.time.LocalDate.now(zoneId)
                        val dayLabel = when (sessionDay) {
                            today -> "Today"
                            today.plusDays(1) -> "Tomorrow"
                            else -> sessionDay.format(DateTimeFormatter.ofPattern("EEEE, d MMMM"))
                        }
                        Text(dayLabel, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(session.title)
                            Text(
                                "${session.subject} · ${session.durationMinutes} min",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.secondary,
                            )
                        }
                        Column(horizontalAlignment = androidx.compose.ui.Alignment.End) {
                            if (session.state != StudySessionState.COMPLETED) {
                            Button(
                                enabled = !saving,
                                onClick = {
                                    val now = System.currentTimeMillis()
                                    if (session.startsAtEpochMillis <= now) {
                                        message = "This session has already started. Choose an upcoming session for a reminder."
                                    } else {
                                        val remindAt = maxOf(now, session.startsAtEpochMillis - 10L * 60L * 1000L)
                                        scope.launch {
                                            runCatching {
                                                withContext(Dispatchers.IO) {
                                                    reminderStore.schedule(
                                                        DesktopStudyReminder(
                                                            learnerId = learnerId,
                                                            sessionId = session.id,
                                                            title = session.title,
                                                            startsAtEpochMillis = session.startsAtEpochMillis,
                                                            remindAtEpochMillis = remindAt,
                                                        ),
                                                    )
                                                }
                                            }.onSuccess {
                                                reminderSessionIds = reminderSessionIds + session.id
                                                message = if (remindAt == now) {
                                                    "Reminder saved locally for this session. It appears while Shadecode Student is running."
                                                } else {
                                                    "10-minute reminder saved locally. It appears while Shadecode Student is running; overdue reminders are checked next time you open the app."
                                                }
                                            }.onFailure {
                                                message = "Could not save this study reminder."
                                            }
                                        }
                                    }
                                },
                            ) { Text("Remind me") }
                            if (session.id in reminderSessionIds) {
                                Button(
                                    enabled = !saving,
                                    onClick = {
                                        scope.launch {
                                            runCatching {
                                                withContext(Dispatchers.IO) {
                                                    reminderStore.cancel(learnerId, session.id)
                                                }
                                            }.onSuccess {
                                                reminderSessionIds = reminderSessionIds - session.id
                                                message = "Study reminder cancelled."
                                            }.onFailure {
                                                message = "Could not cancel this study reminder."
                                            }
                                        }
                                    },
                                ) { Text("Cancel reminder") }
                            }
                            }
                            if (session.state == StudySessionState.COMPLETED) {
                                Text("Done", color = MaterialTheme.colorScheme.primary)
                            } else {
                                Button(
                                    enabled = !saving,
                                    onClick = {
                                    saving = true
                                    scope.launch {
                                        try {
                                            val now = System.currentTimeMillis()
                                            val updated = current.copy(
                                                revision = current.revision + 1,
                                                updatedAtEpochMillis = now,
                                                sessions = current.sessions.map {
                                                    if (it.id == session.id) it.copy(
                                                        state = StudySessionState.COMPLETED,
                                                        completedAtEpochMillis = now,
                                                        actualDurationMinutes = null,
                                                    ) else it
                                                },
                                            )
                                            withContext(Dispatchers.IO) { quickStore.savePlan(updated) }
                                            quickPlan = updated
                                            val reminderCancelled = runCatching {
                                                withContext(Dispatchers.IO) {
                                                    reminderStore.cancel(learnerId, session.id)
                                                }
                                            }.isSuccess
                                            if (reminderCancelled) {
                                                reminderSessionIds = reminderSessionIds - session.id
                                            }
                                            message = if (reminderCancelled) {
                                                "Quick-session completion saved locally."
                                            } else {
                                                "Quick-session completion saved locally, but its reminder could not be cleared."
                                            }
                                        } catch (_: Exception) {
                                            message = "Could not save quick-session completion."
                                        } finally {
                                            saving = false
                                        }
                                    }
                                },
                                ) { Text("Done") }
                            }
                        }
                    }
                }
            }
        }
        message?.let { Text(it, color = MaterialTheme.colorScheme.secondary) }
    }
}
