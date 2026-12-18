package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import java.time.DayOfWeek
import java.time.LocalTime
import java.time.ZoneId
import java.util.UUID

private val ReminderDays = listOf(
    DayOfWeek.MONDAY to "Mon",
    DayOfWeek.TUESDAY to "Tue",
    DayOfWeek.WEDNESDAY to "Wed",
    DayOfWeek.THURSDAY to "Thu",
    DayOfWeek.FRIDAY to "Fri",
    DayOfWeek.SATURDAY to "Sat",
    DayOfWeek.SUNDAY to "Sun",
)

@Composable
fun DesktopRemindersScreen() {
    var title by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("It is time for your planned study session.") }
    var time by remember { mutableStateOf("16:00") }
    var selectedDays by remember {
        mutableStateOf(
            setOf(
                DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY,
                DayOfWeek.THURSDAY, DayOfWeek.FRIDAY,
            ),
        )
    }
    var editingId by remember { mutableStateOf<String?>(null) }
    var refresh by remember { mutableIntStateOf(0) }
    var feedback by remember { mutableStateOf<String?>(null) }
    val zone = remember { ZoneId.systemDefault() }
    val reminders = remember(refresh) { DesktopReminderRegistry.all() }
    val reminderStatuses = remember(refresh) {
        reminders.associate { reminder ->
            reminder.id to runCatching { DesktopReminderScheduler.isScheduled(reminder.id) }.getOrDefault(false)
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF182640))) {
            Column(
                Modifier.fillMaxWidth().padding(22.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    if (editingId == null) "Build a steady rhythm." else "Edit your reminder.",
                    color = Color(0xFFF4F7FC),
                    style = MaterialTheme.typography.titleLarge,
                )
                Text(
                    "Weekly reminders run through Windows Task Scheduler, even when Shadecode Student is closed. Your PC must be awake and you must be signed in.",
                    color = Color(0xFF9AAAC2),
                )
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Reminder title") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = message,
                    onValueChange = { message = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Message") },
                    minLines = 2,
                )
                OutlinedTextField(
                    value = time,
                    onValueChange = { time = it },
                    label = { Text("Local time (HH:MM)") },
                    singleLine = true,
                )
                Text("Repeat on", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelLarge)
                ReminderDays.chunked(4).forEach { rowDays ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        rowDays.forEach { (day, label) ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(
                                    checked = day in selectedDays,
                                    onCheckedChange = { checked ->
                                        selectedDays = if (checked) selectedDays + day else selectedDays - day
                                    },
                                )
                                Text(label, color = Color(0xFFF4F7FC))
                            }
                        }
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Button(
                        onClick = {
                            val parsedTime = runCatching { LocalTime.parse(time.trim()) }.getOrNull()
                            if (title.isBlank()) {
                                feedback = "Give this reminder a title."
                            } else if (parsedTime == null) {
                                feedback = "Enter a valid 24-hour time, such as 08:30."
                            } else if (selectedDays.isEmpty()) {
                                feedback = "Choose at least one day."
                            } else {
                                val id = editingId ?: "weekly:" + UUID.randomUUID()
                                val cleanMessage = message.trim().ifBlank { "It is time for your planned activity." }
                                runCatching {
                                    val scheduled = DesktopReminderScheduler.scheduleWeekly(
                                        reminderId = id,
                                        title = title.trim(),
                                        message = cleanMessage,
                                        localTime = parsedTime,
                                        days = selectedDays,
                                        zone = zone,
                                    )
                                    DesktopReminderRegistry.save(
                                        DesktopReminderRegistry.Reminder(
                                            id = id,
                                            title = title.trim(),
                                            message = cleanMessage,
                                            localTime = parsedTime,
                                            days = selectedDays,
                                            zoneId = zone.id,
                                        ),
                                    )
                                    scheduled
                                }.onSuccess { scheduled ->
                                    editingId = null
                                    refresh++
                                    feedback = "Reminder saved. Next occurrence: " +
                                        java.time.Instant.ofEpochMilli(scheduled.scheduledAtMillis)
                                            .atZone(zone).toString()
                                }.onFailure {
                                    feedback = "Could not save reminder: " + (it.message ?: "Unknown error")
                                }
                            }
                        },
                        enabled = title.isNotBlank(),
                    ) { Text(if (editingId == null) "Schedule reminder" else "Save changes") }
                    if (editingId != null) {
                        Spacer(Modifier.width(10.dp))
                        OutlinedButton(
                            onClick = {
                                editingId = null
                                title = ""
                                message = "It is time for your planned study session."
                                time = "16:00"
                                selectedDays = setOf(
                                    DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY,
                                    DayOfWeek.THURSDAY, DayOfWeek.FRIDAY,
                                )
                                feedback = "Editing cancelled."
                            },
                        ) { Text("Stop editing") }
                    }
                }
                feedback?.let {
                    Text(it, color = Color(0xFF62D9F5), style = MaterialTheme.typography.bodySmall)
                }
            }
        }

        Text("Your reminders", style = MaterialTheme.typography.titleMedium, color = Color(0xFFF4F7FC))
        if (reminders.isEmpty()) {
            Text("No weekly reminders saved yet.", color = Color(0xFF9AAAC2))
        } else {
            reminders.forEach { reminder ->
                Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111D31))) {
                    Column(
                        Modifier.fillMaxWidth().padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(reminder.title, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleSmall)
                        Text(
                            if (reminderStatuses[reminder.id] == true) "Scheduled in Windows" else "Not found in Windows Task Scheduler · edit and save to recreate",
                            color = if (reminderStatuses[reminder.id] == true) Color(0xFF62D9F5) else Color(0xFFFFC078),
                            style = MaterialTheme.typography.bodySmall,
                        )
                        Text(
                            reminder.localTime.toString() + " · " +
                                ReminderDays.filter { it.first in reminder.days }.joinToString(", ") { it.second },
                            color = Color(0xFF62D9F5),
                        )
                        if (reminder.message.isNotBlank()) {
                            Text(reminder.message, color = Color(0xFF9AAAC2))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = {
                                    editingId = reminder.id
                                    title = reminder.title
                                    message = reminder.message
                                    time = reminder.localTime.toString()
                                    selectedDays = reminder.days
                                    feedback = "Editing " + reminder.title + "."
                                },
                            ) { Text("Edit") }
                            OutlinedButton(
                                onClick = {
                                    runCatching {
                                        DesktopReminderScheduler.cancelById(reminder.id)
                                        DesktopReminderRegistry.remove(reminder.id)
                                    }.onSuccess {
                                        if (editingId == reminder.id) editingId = null
                                        refresh++
                                        feedback = "Reminder cancelled."
                                    }.onFailure {
                                        feedback = "Could not cancel reminder: " + (it.message ?: "Unknown error")
                                    }
                                },
                            ) { Text("Cancel") }
                        }
                    }
                }
            }
        }
        Text(
            "Time zone: " + zone.id + ". Windows applies its local daylight-saving rules. Reminders use a scheduled task and a Shadecode notification window.",
            color = Color(0xFF9AAAC2),
            style = MaterialTheme.typography.bodySmall,
        )
    }
}
