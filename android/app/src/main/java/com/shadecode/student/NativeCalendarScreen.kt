package com.shadecode.student

import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
internal fun NativeCalendarScreen(
    padding: androidx.compose.foundation.layout.PaddingValues,
    onBack: () -> Unit,
) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    val provider = remember(context) { com.shadecode.student.calendar.AndroidCalendarProvider(context) }
    val store = remember(context) { NativeStore(context) }
    var permissionGranted by remember { mutableStateOf(provider.hasReadPermission()) }
    var events by remember { mutableStateOf<List<com.shadecode.student.calendar.AndroidCalendarProvider.Event>>(emptyList()) }
    var taskDeadlines by remember { mutableStateOf<List<NativeTask>>(emptyList()) }
    var studyPlanSessions by remember { mutableStateOf<List<NativeStudyPlanSession>>(emptyList()) }
    var studyPlanReminderTime by remember { mutableStateOf("") }
    var studyReminderCategoryEnabled by remember { mutableStateOf(true) }
    var loading by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }

    suspend fun reconcileStudyPlanReminders(
        session: NativeSession,
        previous: List<NativeStudyPlanSession>,
        latest: List<NativeStudyPlanSession>,
    ) {
        val preferences = runCatching {
            withContext(Dispatchers.IO) { NativeApi().loadNotificationPreferences(session) }
        }.getOrElse {
            withContext(Dispatchers.IO) { store.readNotificationPreferencesCache(session.userId) }
        }
        withContext(Dispatchers.IO) { store.saveNotificationPreferencesCache(session.userId, preferences) }
        studyReminderCategoryEnabled = preferences.enabled && preferences.studyReminders
        val configuredTime = withContext(Dispatchers.IO) { store.readStudyPlanReminderTime(session.userId) }
        studyPlanReminderTime = configuredTime
        val localTime = runCatching { LocalTime.parse(configuredTime) }.getOrNull()
        val zone = ZoneId.systemDefault()
        val now = Instant.now()
        val desired = if (studyReminderCategoryEnabled && localTime != null) {
            latest.filter { study ->
                if (study.completed) return@filter false
                val trigger = runCatching { LocalDate.parse(study.date).atTime(localTime).atZone(zone).toInstant() }.getOrNull()
                trigger != null && trigger.isAfter(now) && !trigger.isAfter(now.plusSeconds(90L * 24L * 60L * 60L))
            }
        } else emptyList()
        val desiredIds = desired.mapTo(mutableSetOf()) { "study-plan:${it.planId}:${it.id}" }
        (previous + latest).distinctBy { "${it.planId}:${it.id}" }.forEach { study ->
            val id = "study-plan:${study.planId}:${study.id}"
            if (id !in desiredIds) NativeNotifications.cancelReminder(context, id)
        }
        desired.forEach { study ->
            val trigger = LocalDate.parse(study.date).atTime(localTime!!).atZone(zone).toInstant().toEpochMilli()
            NativeNotifications.scheduleReminder(
                context = context,
                id = "study-plan:${study.planId}:${study.id}",
                title = "Study session · ${study.subject}",
                body = listOf(study.topic, "${study.durationMinutes} minutes").filter { it.isNotBlank() }.joinToString(" · "),
                triggerAtMillis = trigger,
                channel = NativeNotifications.CHANNEL_STUDY,
                destination = "study-plan",
                accountId = session.userId,
            )
        }
    }

    suspend fun loadTaskDeadlines() {
        val session = runCatching { store.readSession() }.getOrNull()
        if (session == null) {
            taskDeadlines = emptyList()
            studyPlanSessions = emptyList()
            return
        }
        taskDeadlines = runCatching {
            withContext(Dispatchers.IO) { store.readTasks(session.userId) }
                .filter { !it.completed && !it.dueDate.isNullOrBlank() }
                .filter { task ->
                    runCatching {
                        val date = LocalDate.parse(task.dueDate!!.take(10))
                        val today = LocalDate.now(ZoneId.systemDefault())
                        !date.isBefore(today.minusDays(7)) && !date.isAfter(today.plusDays(90))
                    }.getOrDefault(false)
                }
                .sortedBy { it.dueDate }
        }.getOrDefault(emptyList())
        val cachedStudyPlan = withContext(Dispatchers.IO) { store.readStudyPlanSessions(session.userId) }
        studyPlanSessions = cachedStudyPlan
        runCatching {
            val latest = withContext(Dispatchers.IO) { NativeApi().loadStudyPlanSessions(session) }
            reconcileStudyPlanReminders(session, cachedStudyPlan, latest)
            withContext(Dispatchers.IO) { store.saveStudyPlanSessions(session.userId, latest) }
            studyPlanSessions = latest
        }.onFailure {
            // Cached calendar data remains usable offline. Existing scheduled reminders are left intact.
        }
    }

    fun refresh() {
        scope.launch {
            loading = true
            message = null
            try {
                loadTaskDeadlines()
                if (permissionGranted) {
                    events = withContext(Dispatchers.IO) {
                        val now = System.currentTimeMillis()
                        provider.events(now - 7L * 86_400_000L, now + 90L * 86_400_000L)
                    }
                }
                message = "Calendar refreshed from this device's local task cache and available calendar providers."
            } catch (error: Exception) {
                message = error.message ?: "Calendar refresh failed."
            } finally {
                loading = false
            }
        }
    }

    val requestPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        permissionGranted = granted
        if (!granted) message = "Calendar access was not granted. Shadecode deadlines remain available here."
    }

    LaunchedEffect(permissionGranted) {
        refresh()
    }

    val zone = ZoneId.systemDefault()
    val formatter = DateTimeFormatter.ofPattern("EEE, d MMM · HH:mm").withZone(zone)
    LazyColumn(
        modifier = Modifier.fillMaxWidth().padding(padding).padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column(Modifier.weight(1f)) {
                    Text("Calendar", style = MaterialTheme.typography.headlineSmall)
                    Text(
                        "Device calendars and your Shadecode study deadlines, together.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                OutlinedButton(onClick = onBack) { Text("Back") }
            }
        }

        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("SHADECODE DEADLINES", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                Text("${taskDeadlines.size} open", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
            }
        }
        if (taskDeadlines.isEmpty()) {
            item {
                Text("No upcoming Shadecode task deadlines.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            }
        } else {
            items(taskDeadlines, key = { "shadecode-task:" + it.id }) { task ->
                val date = runCatching { LocalDate.parse(task.dueDate!!.take(10)) }.getOrNull()
                if (date != null) {
                    Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(task.title, style = MaterialTheme.typography.titleMedium)
                            Text(
                                date.format(DateTimeFormatter.ofPattern("EEE, d MMM", Locale.getDefault())) + " · Deadline",
                                color = MaterialTheme.colorScheme.primary,
                            )
                            if (task.description.isNotBlank()) {
                                Text(task.description, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                            }
                            Text(
                                "Shadecode task · reminder managed by Tasks",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                style = MaterialTheme.typography.labelSmall,
                            )
                        }
                    }
                }
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Study-plan reminders", style = MaterialTheme.typography.titleMedium)
                    Text(
                        if (!studyReminderCategoryEnabled) "Study reminders are switched off in your notification preferences."
                        else "Choose a local time for unfinished study sessions. This setting applies on this device and respects notification quiet hours.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    OutlinedTextField(
                        value = studyPlanReminderTime,
                        onValueChange = { studyPlanReminderTime = it.take(5) },
                        label = { Text("Reminder time (HH:mm)") },
                        placeholder = { Text("16:00") },
                        singleLine = true,
                        enabled = studyReminderCategoryEnabled,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            val requested = studyPlanReminderTime.trim()
                            val parsed = if (requested.isBlank()) null else runCatching { LocalTime.parse(requested) }.getOrNull()
                            if (requested.isNotBlank() && parsed == null) {
                                message = "Enter a valid 24-hour time, such as 16:00, or clear the field to disable plan reminders."
                            } else {
                                scope.launch {
                                    val session = runCatching { store.readSession() }.getOrNull()
                                    if (session == null) {
                                        message = "Sign in to configure study-plan reminders."
                                    } else {
                                        withContext(Dispatchers.IO) {
                                            store.saveStudyPlanReminderTime(session.userId, parsed?.toString().orEmpty())
                                        }
                                        message = if (parsed == null) "Study-plan reminders disabled on this device."
                                            else "Study-plan reminder time saved. Refreshing scheduled sessions."
                                        refresh()
                                    }
                                }
                            }
                        },
                        enabled = studyReminderCategoryEnabled,
                    ) { Text("Save reminder time") }
                    Text(
                        "Clear the time and save to cancel plan reminders on this device. Notification preferences and quiet hours are still respected.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
            }
        }

        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("STUDY PLAN", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                Text("${studyPlanSessions.count { !it.completed }} planned", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
            }
        }
        val visibleStudySessions = studyPlanSessions.filter { session ->
            runCatching {
                val date = LocalDate.parse(session.date)
                val today = LocalDate.now(zone)
                !date.isBefore(today.minusDays(7)) && !date.isAfter(today.plusDays(90))
            }.getOrDefault(false)
        }
        if (visibleStudySessions.isEmpty()) {
            item {
                Text("No study-plan sessions in this range. Your saved plan will appear here when available.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            }
        } else {
            items(visibleStudySessions, key = { "study-plan:${it.planId}:${it.id}" }) { study ->
                val date = LocalDate.parse(study.date)
                Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                    Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(study.subject + if (study.topic.isBlank()) "" else " · ${study.topic}", style = MaterialTheme.typography.titleMedium)
                        Text(date.format(DateTimeFormatter.ofPattern("EEE, d MMM", Locale.getDefault())) + " · ${study.durationMinutes} min · ${study.type.replaceFirstChar { it.uppercase() }}",
                            color = MaterialTheme.colorScheme.primary)
                        Text(if (study.completed) "Completed study-plan session" else "Planned study session · calendar view only, no extra reminder created",
                            color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }

        if (!permissionGranted) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Connect calendars on this device", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "Allow read-only access to events already synced to Android. Shadecode does not receive your account password and cannot edit or delete these events.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Button(onClick = { requestPermission.launch(Manifest.permission.READ_CALENDAR) }) {
                            Text("Allow calendar access")
                        }
                    }
                }
            }
        } else {
            item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("${events.size} device events · past 7 days and next 90 days", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    OutlinedButton(onClick = { refresh() }, enabled = !loading) {
                        Text(if (loading) "Refreshing…" else "Refresh")
                    }
                }
            }
            if (events.isEmpty() && !loading) {
                item {
                    Text(
                        "No device events found in this range. Check that your calendar accounts are synced in Android settings.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            items(events, key = { it.id }) { event ->
                Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                    Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(event.title.ifBlank { "Untitled event" }, style = MaterialTheme.typography.titleMedium)
                        Text(
                            if (event.allDay) "All day · ${Instant.ofEpochMilli(event.startAt).atZone(zone).toLocalDate()}"
                            else "${formatter.format(Instant.ofEpochMilli(event.startAt))} – ${formatter.format(Instant.ofEpochMilli(event.endAt))}",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        val account = event.accountName.ifBlank { event.calendarName.ifBlank { "Device calendar" } }
                        Text("${event.calendarName.ifBlank { "Calendar" }} · $account", style = MaterialTheme.typography.bodySmall)
                        if (event.location.isNotBlank()) Text(event.location, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
        item {
            OutlinedButton(onClick = { refresh() }, enabled = !loading, modifier = Modifier.fillMaxWidth()) {
                Text(if (loading) "Refreshing…" else "Refresh calendar")
            }
        }
        message?.let { status ->
            item { Text(status, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
        }
    }
}
