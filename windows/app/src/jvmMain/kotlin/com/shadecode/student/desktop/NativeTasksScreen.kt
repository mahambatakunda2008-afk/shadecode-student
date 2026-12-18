package com.shadecode.student.desktop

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
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.storage.DesktopCalendarEvent
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopTask
import java.util.UUID
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
fun NativeTasksScreen(database: DesktopDatabase, contentRevision: Int) {
    var revision by remember(contentRevision) { mutableIntStateOf(contentRevision) }
    var title by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var dueAtInput by remember { mutableStateOf("") }
    var feedback by remember { mutableStateOf<String?>(null) }
    var showCompleted by remember { mutableStateOf(false) }
    val allTasks = remember(revision) { database.tasks(includeCompleted = true) }
    val tasks = remember(allTasks, showCompleted) {
        if (showCompleted) allTasks else allTasks.filterNot { it.completed }
    }
    LaunchedEffect(allTasks) {
        // Reconcile deadlines created before calendar integration was installed.
        allTasks.forEach { syncTaskDeadlineToCalendar(database, it) }
    }
    val now = System.currentTimeMillis()

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF182640))) {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Capture the next action", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Task title") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = dueAtInput,
                    onValueChange = { dueAtInput = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Due date and time (optional)") },
                    placeholder = { Text("2026-12-20 16:30") },
                    singleLine = true,
                )
                Text("Use your Windows local time: YYYY-MM-DD HH:MM. Deadlines also appear in Calendar, with one reminder scheduled before the due time.", color = Color(0xFF9AAAC2), style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Notes (optional)") },
                    minLines = 2,
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Button(
                        onClick = {
                            val cleanTitle = title.trim()
                            if (cleanTitle.isNotEmpty()) {
                                val dueAt = if (dueAtInput.isBlank()) null else runCatching {
                                    LocalDateTime.parse(dueAtInput.trim(), DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"))
                                        .atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                                }.getOrNull()
                                if (dueAtInput.isNotBlank() && dueAt == null) {
                                    feedback = "Enter the due time as YYYY-MM-DD HH:MM."
                                    return@Button
                                }
                                if (dueAt != null && dueAt <= System.currentTimeMillis()) {
                                    feedback = "Choose a due time in the future."
                                    return@Button
                                }
                                val task = DesktopTask(
                                    id = UUID.randomUUID().toString(),
                                    title = cleanTitle,
                                    notes = notes.trim(),
                                    dueAt = dueAt,
                                    createdAt = now,
                                    updatedAt = now,
                                )
                                database.saveTask(task)
                                syncTaskDeadlineToCalendar(database, task)
                                if (dueAt != null) {
                                    val reminderAt = maxOf(System.currentTimeMillis() + 60_000L, dueAt - 15 * 60_000L).coerceAtMost(dueAt)
                                    runCatching {
                                        DesktopReminderScheduler.schedule("task:" + task.id, task.title, "Your task is due soon.", reminderAt)
                                    }.onSuccess { feedback = "Task saved. Windows reminder scheduled." }
                                        .onFailure { feedback = "Task saved, but reminder could not be scheduled: ${it.message}" }
                                } else feedback = "Task saved on this PC."
                                title = ""
                                notes = ""
                                dueAtInput = ""
                                revision++
                            }
                        },
                        enabled = title.isNotBlank(),
                    ) { Text("Add task") }
                    Spacer(Modifier.weight(1f))
                    OutlinedButton(onClick = { showCompleted = !showCompleted }) {
                        Text(if (showCompleted) "Hide completed" else "Show completed")
                    }
                }
                feedback?.let { Text(it, color = Color(0xFF62D9F5), style = MaterialTheme.typography.bodySmall) }
            }
        }

        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(if (showCompleted) "ALL TASKS" else "OPEN TASKS", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
            Spacer(Modifier.weight(1f))
            Text("${tasks.count { it.completed }} completed · ${tasks.count { !it.completed }} open", color = Color(0xFF9AAAC2), style = MaterialTheme.typography.labelSmall)
        }

        if (tasks.isEmpty()) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                Column(Modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("A clean slate.", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                    Text("Tasks are stored on this PC immediately. They remain here when you close the app or lose your connection.", color = Color(0xFF9AAAC2))
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(tasks, key = { it.id }) { task ->
                    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(
                                checked = task.completed,
                                onCheckedChange = { checked ->
                                    val updatedTask = task.copy(completed = checked, updatedAt = System.currentTimeMillis())
                                    database.saveTask(updatedTask)
                                    syncTaskDeadlineToCalendar(database, updatedTask)
                                    if (checked) {
                                        runCatching { DesktopReminderScheduler.cancelById("task:" + task.id) }
                                    } else if (task.dueAt != null && task.dueAt > System.currentTimeMillis()) {
                                        val reminderAt = maxOf(System.currentTimeMillis() + 60_000L, task.dueAt - 15 * 60_000L).coerceAtMost(task.dueAt)
                                        runCatching {
                                            DesktopReminderScheduler.schedule("task:" + task.id, task.title, "Your task is due soon.", reminderAt)
                                        }.onFailure { feedback = "Task reopened, but reminder could not be scheduled: ${it.message}" }
                                    }
                                    revision++
                                },
                            )
                            Column(Modifier.weight(1f).padding(start = 8.dp)) {
                                Text(task.title, color = if (task.completed) Color(0xFF9AAAC2) else Color(0xFFF4F7FC), style = MaterialTheme.typography.titleMedium)
                                if (task.dueAt != null) {
                                    Spacer(Modifier.height(3.dp))
                                    val dueText = Instant.ofEpochMilli(task.dueAt).atZone(ZoneId.systemDefault())
                                        .format(DateTimeFormatter.ofPattern("EEE, d MMM · HH:mm"))
                                    Text("Due $dueText", color = Color(0xFF62D9F5), style = MaterialTheme.typography.bodySmall)
                                }
                                if (task.notes.isNotBlank()) {
                                    Spacer(Modifier.height(3.dp))
                                    Text(task.notes, color = Color(0xFF9AAAC2), style = MaterialTheme.typography.bodySmall)
                                }
                            }
                            OutlinedButton(onClick = {
                                runCatching { DesktopReminderScheduler.cancelById("task:" + task.id) }
                                database.deleteCalendarEvent("task-deadline:" + task.id)
                                database.deleteTask(task.id)
                                revision++
                            }) { Text("Delete") }
                        }
                    }
                }
            }
        }
    }
}


/** Keep a task's due instant visible in the local calendar without creating a second reminder. */
private fun syncTaskDeadlineToCalendar(database: DesktopDatabase, task: DesktopTask) {
    val eventId = "task-deadline:" + task.id
    val dueAt = task.dueAt
    if (task.completed || dueAt == null) {
        database.deleteCalendarEvent(eventId)
        return
    }
    database.saveCalendarEvent(
        DesktopCalendarEvent(
            id = eventId,
            source = "task",
            externalId = task.id,
            title = task.title,
            description = listOf("Task deadline", task.notes).filter(String::isNotBlank).joinToString("\n"),
            startAt = dueAt - 30 * 60_000L,
            endAt = dueAt,
            allDay = false,
            timeZoneId = ZoneId.systemDefault().id,
            updatedAt = task.updatedAt,
        ),
    )
}
