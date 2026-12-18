package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.height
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.StudyCalendarEvent
import com.shadecode.student.StudyReminderPolicy
import com.shadecode.student.StudyReminderRequest
import com.shadecode.student.desktop.platform.WindowsStudyCalendarAdapter
import com.shadecode.student.desktop.platform.WindowsStudyReminderAdapter
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopTask
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.UUID

@Composable
fun NativeStudyPlanScreen(database: DesktopDatabase, contentRevision: Int) {
    var revision by remember(contentRevision) { mutableIntStateOf(contentRevision) }
    var title by remember { mutableStateOf("") }
    var subject by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(LocalDate.now().toString()) }
    var startTime by remember { mutableStateOf("16:00") }
    var notes by remember { mutableStateOf("") }
    var validation by remember { mutableStateOf<String?>(null) }
    var calendarStatus by remember { mutableStateOf<String?>(null) }
    var reminderStatus by remember { mutableStateOf<String?>(null) }
    val calendarAdapter = remember { WindowsStudyCalendarAdapter() }
    val reminderAdapter = remember { WindowsStudyReminderAdapter() }
    val tasks = remember(revision) { database.tasks(includeCompleted = true) }
    val formatter = remember { DateTimeFormatter.ofPattern("EEE, d MMM yyyy") }
    val timeFormatter = remember { DateTimeFormatter.ofPattern("HH:mm") }

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("Plan sessions locally, then send selected events to your calendar.", color = Color(0xFF9AAAC2))
        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF182640))) {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Plan a study session", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                OutlinedTextField(title, { title = it; validation = null }, modifier = Modifier.fillMaxWidth(), label = { Text("What will you study?") }, singleLine = true)
                OutlinedTextField(subject, { subject = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Subject (optional)") }, singleLine = true)
                OutlinedTextField(date, { date = it; validation = null }, modifier = Modifier.fillMaxWidth(), label = { Text("Date (YYYY-MM-DD)") }, singleLine = true)
                OutlinedTextField(startTime, { startTime = it; validation = null }, modifier = Modifier.fillMaxWidth(), label = { Text("Start time (24-hour HH:mm)") }, singleLine = true)
                Text("Calendar export uses a one-hour duration and your Windows local time zone.", color = Color(0xFF9AAAC2), style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(notes, { notes = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Session notes (optional)") }, minLines = 2)
                validation?.let { Text(it, color = Color(0xFFFFA5A5), style = MaterialTheme.typography.bodySmall) }
                Button(onClick = {
                    val cleanTitle = title.trim()
                    val parsedDate = runCatching { LocalDate.parse(date.trim()) }.getOrNull()
                    val parsedTime = runCatching { LocalTime.parse(startTime.trim()) }.getOrNull()
                    when {
                        cleanTitle.isEmpty() -> validation = "Give this study session a title."
                        parsedDate == null -> validation = "Enter a valid date in YYYY-MM-DD format."
                        parsedTime == null -> validation = "Enter a valid start time in HH:mm format."
                        else -> {
                            val now = System.currentTimeMillis()
                            val dueAt = parsedDate.atTime(parsedTime).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                            database.saveTask(DesktopTask(
                                id = UUID.randomUUID().toString(),
                                title = if (subject.isBlank()) cleanTitle else "$cleanTitle · ${subject.trim()}",
                                notes = notes.trim(),
                                dueAt = dueAt,
                                createdAt = now,
                                updatedAt = now,
                            ))
                            title = ""; subject = ""; notes = ""; date = LocalDate.now().toString(); startTime = "16:00"
                            validation = null
                            revision++
                        }
                    }
                }, enabled = title.isNotBlank()) { Text("Add to study plan") }
            }
        }

        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("YOUR SCHEDULE", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
            Spacer(Modifier.weight(1f))
            Text("${tasks.count { !it.completed }} planned · ${tasks.count { it.completed }} completed", color = Color(0xFF9AAAC2), style = MaterialTheme.typography.labelSmall)
            OutlinedButton(onClick = { calendarStatus = calendarAdapter.openClock().message }) { Text("Open Windows Clock") }
        }
        calendarStatus?.let { Text(it, color = Color(0xFF62D9F5), style = MaterialTheme.typography.bodySmall) }
        reminderStatus?.let { Text(it, color = Color(0xFF62D9F5), style = MaterialTheme.typography.bodySmall) }

        if (tasks.isEmpty()) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                Column(Modifier.fillMaxWidth().padding(22.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Your study plan starts here.", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleMedium)
                    Text("Your schedule is saved on this PC and works offline.", color = Color(0xFF9AAAC2))
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(tasks, key = { it.id }) { task ->
                    val localDateTime = task.dueAt?.let { java.time.Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()) }
                    val dueLabel = localDateTime?.toLocalDate()?.format(formatter) ?: "No date"
                    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(task.completed, onCheckedChange = { checked ->
                                database.saveTask(task.copy(completed = checked, updatedAt = System.currentTimeMillis()))
                                revision++
                            })
                            Column(Modifier.weight(1f).padding(start = 8.dp)) {
                                Text(task.title, color = if (task.completed) Color(0xFF9AAAC2) else Color(0xFFF4F7FC), style = MaterialTheme.typography.titleMedium)
                                Text(dueLabel + (localDateTime?.let { " · " + it.toLocalTime().format(timeFormatter) } ?: ""), color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelSmall)
                                if (task.notes.isNotBlank()) {
                                    Spacer(Modifier.height(3.dp))
                                    Text(task.notes, color = Color(0xFF9AAAC2), style = MaterialTheme.typography.bodySmall)
                                }
                            }
                            if (task.dueAt != null) {
                                OutlinedButton(onClick = {
                                    val start = task.dueAt
                                    val result = calendarAdapter.createEvent(StudyCalendarEvent(
                                        id = task.id,
                                        title = task.title,
                                        description = task.notes,
                                        startEpochMillis = start,
                                        endEpochMillis = start + 60L * 60L * 1000L,
                                        timeZoneId = ZoneId.systemDefault().id,
                                    ))
                                    calendarStatus = result.message
                                }) { Text("Add to calendar") }
                                OutlinedButton(onClick = {
                                    val result = reminderAdapter.schedule(
                                        StudyReminderRequest(
                                            id = task.id,
                                            title = task.title,
                                            message = "Your planned study session starts in 10 minutes.",
                                            triggerAtEpochMillis = StudyReminderPolicy.triggerBefore(task.dueAt),
                                        ),
                                    )
                                    reminderStatus = result.message
                                }) { Text("Remind me") }
                                OutlinedButton(onClick = {
                                    reminderStatus = reminderAdapter.cancel(task.id).message
                                }) { Text("Cancel reminder") }
                            }
                        }
                    }
                }
            }
        }
    }
}
