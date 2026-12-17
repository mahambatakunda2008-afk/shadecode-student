package com.shadecode.student

import android.content.Context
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
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.UUID
import java.time.LocalDate
import java.time.LocalTime
import java.util.concurrent.TimeUnit
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
internal fun NativeTasksScreen(
    padding: androidx.compose.foundation.layout.PaddingValues,
    session: NativeSession,
    api: NativeApi,
    subjects: List<NativeSubjectEntity>,
) {
    val context = LocalContext.current.applicationContext
    val store = remember(context) { NativeStore(context) }
    val scope = rememberCoroutineScope()
    var tasks by remember(session.userId) { mutableStateOf<List<NativeTask>>(emptyList()) }
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var dueDate by remember { mutableStateOf("") }
    var selectedSubjectId by remember(subjects) { mutableStateOf(subjects.firstOrNull()?.id.orEmpty()) }
    var loading by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var deadlineNotificationsEnabled by remember(session.userId) { mutableStateOf(true) }

    LaunchedEffect(session.userId, session.accessToken) {
        loading = true
        val cached = withContext(Dispatchers.IO) { store.readTasks(session.userId) }
        tasks = cached
        val notificationPreferences = runCatching { withContext(Dispatchers.IO) { api.loadNotificationPreferences(session) } }.getOrNull()
        deadlineNotificationsEnabled = notificationPreferences?.let { it.enabled && it.deadlines } ?: true
        scheduleTaskReminders(context, cached, deadlineNotificationsEnabled, session.userId)
        if (cached.isNotEmpty()) message = "Showing tasks saved on this device."
        try {
            val latest = withContext(Dispatchers.IO) { api.loadTasks(session) }
            tasks = latest
            scheduleTaskReminders(context, latest, deadlineNotificationsEnabled, session.userId)
            withContext(Dispatchers.IO) { store.saveTasks(session.userId, latest) }
            message = null
        } catch (_: Exception) {
            message = if (cached.isNotEmpty()) {
                "Offline mode. Your saved tasks remain available; new tasks can be queued."
            } else {
                "Tasks could not be refreshed. You can still create tasks while offline."
            }
        } finally {
            loading = false
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding).padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Spacer(Modifier.height(18.dp))
            Text("Tasks", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text(
                "Turn study, assignments and practical work into clear next actions.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = ShadeSurface),
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text("Add a task", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = title,
                        onValueChange = { title = it; message = null },
                        label = { Text("Task title") },
                        placeholder = { Text("e.g. Finish Physics wave questions") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = dueDate,
                        onValueChange = { dueDate = it.trim().take(10); message = null },
                        label = { Text("Deadline (YYYY-MM-DD, optional)") },
                        placeholder = { Text("2026-12-20") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = description,
                        onValueChange = { description = it },
                        label = { Text("Notes (optional)") },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 2,
                        maxLines = 4,
                    )
                    if (subjects.isNotEmpty()) {
                        Text("Subject", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                        subjects.forEach { subject ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                RadioButton(
                                    selected = selectedSubjectId == subject.id,
                                    onClick = { selectedSubjectId = subject.id },
                                )
                                Text(subject.name)
                            }
                        }
                    } else {
                        Text(
                            "No subjects are selected. You can still create a general task.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    Button(
                        onClick = {
                            val cleanTitle = title.trim()
                            val cleanDueDate = dueDate.trim().takeIf { it.isNotBlank() }
                            if (cleanTitle.isBlank() || saving) return@Button
                            if (cleanDueDate != null && runCatching { LocalDate.parse(cleanDueDate) }.isFailure) {
                                message = "Enter the deadline as YYYY-MM-DD."
                                return@Button
                            }
                            saving = true
                            scope.launch {
                                try {
                                    val created = try {
                                        withContext(Dispatchers.IO) {
                                            api.createTask(session, cleanTitle, description.trim(), selectedSubjectId, cleanDueDate)
                                        }
                                    } catch (error: Exception) {
                                        if (!isRetryableSyncFailure(error)) throw error
                                        val localId = "local-task-${UUID.randomUUID()}"
                                        val localTask = NativeTask(
                                            localId, selectedSubjectId, cleanTitle, description.trim(), cleanDueDate, false,
                                        )
                                        val updatedTasks = tasks + localTask
                                        tasks = updatedTasks
                                        withContext(Dispatchers.IO) {
                                            store.saveTasks(session.userId, updatedTasks)
                                            store.enqueuePendingOperation(
                                                session.userId,
                                                "task_create",
                                                JSONObject()
                                                    .put("localId", localId)
                                                    .put("title", cleanTitle)
                                                    .put("description", description.trim())
                                                    .put("subjectId", selectedSubjectId)
                                                    .put("dueDate", cleanDueDate ?: ""),
                                            )
                                        }
                                        NativeSyncWorker.schedule(context)
                                        message = "Saved on this device. Sync is queued for when your connection returns."
                                        localTask
                                    }
                                    val updatedTasks = (tasks + created).distinctBy { it.id }.sortedBy { it.dueDate.orEmpty() }
                                    tasks = updatedTasks
                                    scheduleTaskReminders(context, updatedTasks, deadlineNotificationsEnabled, session.userId)
                                    withContext(Dispatchers.IO) { store.saveTasks(session.userId, updatedTasks) }
                                    if (!created.id.startsWith("local-task-")) message = "Task saved and synced."
                                    title = ""
                                    description = ""
                                    dueDate = ""
                                } catch (_: Exception) {
                                    message = "Task could not be saved. Check your access and try again."
                                } finally {
                                    saving = false
                                }
                            }
                        },
                        enabled = title.isNotBlank() && !saving,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(if (saving) "Saving…" else "Add task")
                    }
                }
            }
        }
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Your task list", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("${tasks.count { !it.completed }} remaining", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (loading && tasks.isEmpty()) {
            item { CircularProgressIndicator() }
        } else if (tasks.isEmpty()) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                    Text(
                        "Nothing on the list yet. Add one small next step above.",
                        modifier = Modifier.padding(16.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
        items(tasks, key = { it.id }) { task ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = MaterialTheme.shapes.medium,
                colors = CardDefaults.cardColors(containerColor = ShadeSurface),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = task.completed,
                        onCheckedChange = { checked ->
                            if (checked && !task.completed) {
                                val completedTasks = tasks.map { if (it.id == task.id) it.copy(completed = true) else it }
                                tasks = completedTasks
                                NativeNotifications.cancelReminder(context, "task-" + task.id)
                                scope.launch {
                                    try {
                                        if (task.id.startsWith("local-task-")) {
                                            // A locally created task must be created remotely before its
                                            // completion can be applied. Queue both in order; the sync
                                            // worker reconciles this local ID after task creation.
                                            withContext(Dispatchers.IO) {
                                                store.saveTasks(session.userId, completedTasks)
                                                store.enqueuePendingOperation(
                                                    session.userId,
                                                    "task_complete",
                                                    JSONObject().put("taskId", task.id),
                                                )
                                            }
                                            NativeSyncWorker.schedule(context)
                                            message = "Completion saved on this device. It will sync after the task is created."
                                        } else {
                                            withContext(Dispatchers.IO) { api.completeTask(session, task.id) }
                                            withContext(Dispatchers.IO) { store.saveTasks(session.userId, completedTasks) }
                                            message = "Task completed and synced."
                                        }
                                    } catch (error: Exception) {
                                        if (isRetryableSyncFailure(error)) {
                                            withContext(Dispatchers.IO) {
                                                store.saveTasks(session.userId, completedTasks)
                                                store.enqueuePendingOperation(
                                                    session.userId,
                                                    "task_complete",
                                                    JSONObject().put("taskId", task.id),
                                                )
                                            }
                                            NativeSyncWorker.schedule(context)
                                            message = "Completion saved on this device. Sync is queued."
                                        } else {
                                            val revertedTasks = tasks.map { if (it.id == task.id) it.copy(completed = false) else it }
                                            tasks = revertedTasks
                                            scheduleTaskReminders(context, revertedTasks, deadlineNotificationsEnabled, session.userId)
                                            withContext(Dispatchers.IO) { store.saveTasks(session.userId, revertedTasks) }
                                            message = "Could not complete this task. Your task remains unchanged."
                                        }
                                    }
                                }
                            }
                        },
                    )
                    Column(Modifier.weight(1f)) {
                        Text(
                            task.title,
                            fontWeight = FontWeight.SemiBold,
                            color = if (task.completed) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                        )
                        ShadecodeSpeechSynthesisControls(
                            text = buildList {
                                add(task.title)
                                if (task.description.isNotBlank()) add(task.description)
                                task.dueDate?.let { add("Due ${taskDeadlineLabel(it)}") }
                                subjects.firstOrNull { it.id == task.subjectId }?.let { add("Subject: ${it.name}") }
                            }.joinToString(". "),
                            session = session,
                            api = api,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                        if (task.description.isNotBlank()) {
                            Text(task.description, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                        }
                        if (task.dueDate != null) {
                            Text(taskDeadlineLabel(task.dueDate), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
                        }
                        subjects.firstOrNull { it.id == task.subjectId }?.let {
                            Text(it.name, color = ShadePrimary, style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }
        }
        if (message != null) {
            item { Text(message!!, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
        }
        item {
            OutlinedButton(
                onClick = {
                    scope.launch {
                        loading = true
                        try {
                            val latest = withContext(Dispatchers.IO) { api.loadTasks(session) }
                            tasks = latest
                            val notificationPreferences = runCatching { withContext(Dispatchers.IO) { api.loadNotificationPreferences(session) } }.getOrNull()
                            deadlineNotificationsEnabled = notificationPreferences?.let { it.enabled && it.deadlines } ?: true
                            scheduleTaskReminders(context, latest, deadlineNotificationsEnabled, session.userId)
                            withContext(Dispatchers.IO) { store.saveTasks(session.userId, latest) }
                            message = "Tasks refreshed."
                        } catch (_: Exception) {
                            message = "Could not refresh. Your saved task list is still available."
                        } finally {
                            loading = false
                        }
                    }
                },
                enabled = !loading,
                modifier = Modifier.fillMaxWidth(),
            ) { Text(if (loading) "Refreshing…" else "Refresh tasks") }
        }
    }
}


private fun taskDeadlineLabel(rawDueDate: String): String {
    val dueDate = runCatching { LocalDate.parse(rawDueDate.take(10)) }.getOrNull()
        ?: return "Deadline set"
    val today = LocalDate.now(ZoneId.systemDefault())
    val formatted = dueDate.format(DateTimeFormatter.ofPattern("d MMM", Locale.getDefault()))
    return when {
        dueDate.isBefore(today) -> "Overdue · $formatted"
        dueDate.isEqual(today) -> "Due today"
        dueDate.isEqual(today.plusDays(1)) -> "Due tomorrow"
        else -> "Due $formatted"
    }
}

/** Schedule one gentle 08:00 local reminder for each dated, incomplete task. */
internal fun scheduleTaskReminders(context: Context, tasks: List<NativeTask>, enabled: Boolean, accountId: String) {
    // Keep scheduled work while OS permission is temporarily denied. The worker
    // defers delivery and can resume once the learner re-enables notifications.
    if (!enabled) {
        tasks.forEach { NativeNotifications.cancelReminder(context, "task-" + it.id) }
        return
    }
    val now = System.currentTimeMillis()
    tasks.forEach { task ->
        val id = "task-" + task.id
        if (task.completed || task.dueDate.isNullOrBlank()) {
            NativeNotifications.cancelReminder(context, id)
        } else {
            val trigger = runCatching {
                val dueDate = LocalDate.parse(task.dueDate.take(10))
                val today = LocalDate.now(ZoneId.systemDefault())
                val scheduled = dueDate.atTime(LocalTime.of(8, 0))
                    .atZone(ZoneId.systemDefault())
                    .toInstant()
                    .toEpochMilli()
                when {
                    dueDate.isBefore(today) -> null
                    dueDate.isEqual(today) && scheduled <= now -> now + TimeUnit.MINUTES.toMillis(2)
                    else -> scheduled
                }
            }.getOrNull()
            if (trigger == null || trigger <= now) {
                NativeNotifications.cancelReminder(context, id)
            } else {
                NativeNotifications.scheduleReminder(
                    context = context,
                    id = id,
                    title = "Task deadline",
                    body = task.title + " is due today. Tap to continue in your task list.",
                    triggerAtMillis = trigger,
                    channel = NativeNotifications.CHANNEL_TASKS,
                    destination = "tasks",
                    accountId = accountId,
                )
            }
        }
    }
}
