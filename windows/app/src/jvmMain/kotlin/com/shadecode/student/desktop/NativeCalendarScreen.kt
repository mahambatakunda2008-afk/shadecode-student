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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.calendar.IcsCalendarCodec
import com.shadecode.student.desktop.storage.DesktopCalendarEvent
import com.shadecode.student.desktop.storage.DesktopDatabase
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.UUID
import javax.swing.JFileChooser
import javax.swing.filechooser.FileNameExtensionFilter

private val CalendarMuted = Color(0xFF9AAAC2)
private val CalendarWhite = Color(0xFFF4F7FC)
private val CalendarCyan = Color(0xFF62D9F5)

@Composable
fun NativeCalendarScreen(database: DesktopDatabase) {
    val zone = remember { ZoneId.systemDefault() }
    val dateFormatter = remember { DateTimeFormatter.ofPattern("EEE, d MMM yyyy") }
    var revision by remember { mutableStateOf(0) }
    var title by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(LocalDate.now(zone).toString()) }
    var startTime by remember { mutableStateOf("16:00") }
    var endTime by remember { mutableStateOf("17:00") }
    var location by remember { mutableStateOf("") }
    var allDay by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var reminderTime by remember { mutableStateOf(DesktopReminderRegistry.studyPlanReminderTime().orEmpty()) }

    LaunchedEffect(revision, reminderTime) {
        val allPlanEvents = database.calendarEvents(Long.MIN_VALUE, Long.MAX_VALUE)
            .filter { it.source == "study_plan" }
        val issue = runCatching {
            DesktopStudyPlanReminderReconciler.reconcile(allPlanEvents, reminderTime)
        }.exceptionOrNull()
        if (issue != null) message = issue.message ?: "Could not reconcile study-plan reminders."
    }

    val today = LocalDate.now(zone)
    val rangeStart = today.atStartOfDay(zone).toInstant().toEpochMilli()
    val rangeEnd = today.plusDays(31).atStartOfDay(zone).toInstant().toEpochMilli()
    val events = remember(revision) { database.calendarEvents(rangeStart, rangeEnd) }
    val now = LocalDateTime.now(zone)

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = Color(0xFF182640)),
        ) {
            Column(Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Your time, in context", color = CalendarMuted, style = MaterialTheme.typography.labelMedium)
                Text(now.format(DateTimeFormatter.ofPattern("HH:mm")), color = CalendarWhite, style = MaterialTheme.typography.displayMedium)
                Text(now.format(dateFormatter) + " · " + zone.id, color = CalendarCyan)
                Text("Time comes from this Windows device. Planned sessions stay available in your local calendar.", color = CalendarMuted)
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30)),
        ) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Study-plan reminders", color = CalendarWhite, style = MaterialTheme.typography.titleMedium)
                Text("Choose a local time (HH:MM). Windows schedules one reminder for each unfinished session, up to 90 days ahead. The computer must be awake, you must be signed in, and the app must remain installed.", color = CalendarMuted)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = reminderTime,
                        onValueChange = { reminderTime = it },
                        label = { Text("Reminder time") },
                        placeholder = { Text("16:00") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    Button(onClick = {
                        runCatching {
                            val value = reminderTime.trim()
                            if (value.isNotEmpty()) LocalTime.parse(value)
                            DesktopReminderRegistry.saveStudyPlanReminderTime(value)
                            reminderTime = value
                            revision++
                            message = if (value.isEmpty()) "Study-plan reminders disabled on this device."
                                else "Study-plan reminder time saved on this device."
                        }.onFailure { message = "Enter a valid 24-hour time, for example 16:00." }
                    }) { Text("Save") }
                    OutlinedButton(onClick = {
                        reminderTime = ""
                        DesktopReminderRegistry.saveStudyPlanReminderTime(null)
                        revision++
                        message = "Study-plan reminders disabled on this device."
                    }) { Text("Clear") }
                }
            }
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Next 30 days", color = CalendarWhite, style = MaterialTheme.typography.titleLarge)
                Text("Next 30 days · " + events.size + " event(s) · stored locally", color = CalendarMuted)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = {
                        val chooser = JFileChooser().apply {
                            dialogTitle = "Import calendar file"
                            fileFilter = FileNameExtensionFilter("iCalendar files (*.ics)", "ics")
                        }
                        if (chooser.showOpenDialog(null) == JFileChooser.APPROVE_OPTION) {
                            runCatching {
                                val imported = IcsCalendarCodec.parse(chooser.selectedFile.readText(Charsets.UTF_8), zone)
                                imported.forEach(database::saveCalendarEvent)
                                revision++
                                message = "Imported " + imported.size + " event(s)."
                            }.onFailure { message = it.message ?: "Could not import this calendar file." }
                        }
                    }) { Text("Import .ics") }
                    OutlinedButton(onClick = {
                        val chooser = JFileChooser().apply {
                            dialogTitle = "Export calendar"
                            selectedFile = java.io.File("shadecode-calendar.ics")
                            fileFilter = FileNameExtensionFilter("iCalendar files (*.ics)", "ics")
                        }
                        if (chooser.showSaveDialog(null) == JFileChooser.APPROVE_OPTION) {
                            runCatching {
                                val target = if (chooser.selectedFile.extension.equals("ics", true)) chooser.selectedFile
                                    else java.io.File(chooser.selectedFile.parentFile, chooser.selectedFile.name + ".ics")
                                target.writeText(IcsCalendarCodec.export(events), Charsets.UTF_8)
                                message = "Exported " + events.size + " event(s)."
                            }.onFailure { message = it.message ?: "Could not export this calendar." }
                        }
                    }) { Text("Export .ics") }
                }
                if (events.isEmpty()) {
                    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                        Column(Modifier.padding(18.dp)) {
                            Text("Your calendar is clear.", color = CalendarWhite)
                            Text("Add a study session or important date, or import an .ics calendar file.", color = CalendarMuted)
                        }
                    }
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(events, key = { it.id }) { event ->
                            CalendarEventCard(event = event, zone = zone, onDelete = {
                                database.deleteCalendarEvent(event.id)
                                revision++
                            })
                        }
                    }
                }
            }

            Card(
                modifier = Modifier.weight(1f),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30)),
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Add an event", color = CalendarWhite, style = MaterialTheme.typography.titleLarge)
                    OutlinedTextField(
                        value = title, onValueChange = { title = it }, label = { Text("Event title") },
                        modifier = Modifier.fillMaxWidth(), singleLine = true,
                    )
                    OutlinedTextField(
                        value = date, onValueChange = { date = it }, label = { Text("Date (YYYY-MM-DD)") },
                        modifier = Modifier.fillMaxWidth(), singleLine = true,
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = allDay, onCheckedChange = { allDay = it })
                        Text("All-day event", color = CalendarWhite)
                    }
                    if (!allDay) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = startTime, onValueChange = { startTime = it }, label = { Text("Start (HH:MM)") },
                                modifier = Modifier.weight(1f), singleLine = true,
                            )
                            OutlinedTextField(
                                value = endTime, onValueChange = { endTime = it }, label = { Text("End (HH:MM)") },
                                modifier = Modifier.weight(1f), singleLine = true,
                            )
                        }
                    }
                    OutlinedTextField(
                        value = location, onValueChange = { location = it }, label = { Text("Location (optional)") },
                        modifier = Modifier.fillMaxWidth(), singleLine = true,
                    )
                    Button(
                        onClick = {
                            try {
                                val eventDate = LocalDate.parse(date)
                                val start = if (allDay) eventDate.atStartOfDay() else LocalDateTime.of(eventDate, LocalTime.parse(startTime))
                                val end = if (allDay) eventDate.plusDays(1).atStartOfDay() else LocalDateTime.of(eventDate, LocalTime.parse(endTime))
                                require(end.isAfter(start)) { "End time must be after start time." }
                                database.saveCalendarEvent(
                                    DesktopCalendarEvent(
                                        id = UUID.randomUUID().toString(),
                                        title = title.trim(),
                                        location = location.trim(),
                                        startAt = start.atZone(zone).toInstant().toEpochMilli(),
                                        endAt = end.atZone(zone).toInstant().toEpochMilli(),
                                        allDay = allDay,
                                        timeZoneId = zone.id,
                                        updatedAt = Instant.now().toEpochMilli(),
                                    ),
                                )
                                title = ""
                                location = ""
                                message = "Event saved on this device."
                                revision++
                            } catch (error: Exception) {
                                message = error.message ?: "Check the date and time values."
                            }
                        },
                        enabled = title.isNotBlank(),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Save event") }
                    if (message.isNotBlank()) Text(message, color = CalendarCyan)
                    Text("Calendar files (.ics) can be imported and exported above. Direct Google Calendar and Outlook account sync will be added separately with explicit sign-in and access permissions.", color = CalendarMuted, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

@Composable
private fun CalendarEventCard(event: DesktopCalendarEvent, zone: ZoneId, onDelete: () -> Unit) {
    val start = Instant.ofEpochMilli(event.startAt).atZone(zone)
    val end = Instant.ofEpochMilli(event.endAt).atZone(zone)
    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
        Row(
            Modifier.fillMaxWidth().padding(14.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(event.title, color = CalendarWhite, style = MaterialTheme.typography.titleMedium)
                Text(
                    if (event.allDay) start.toLocalDate().format(DateTimeFormatter.ofPattern("EEE, d MMM")) + " · All day"
                    else start.format(DateTimeFormatter.ofPattern("EEE, d MMM · HH:mm")) + "–" + end.format(DateTimeFormatter.ofPattern("HH:mm")),
                    color = CalendarCyan,
                )
                if (event.location.isNotBlank()) Text(event.location, color = CalendarMuted)
                Text(when (event.source) { "ics" -> "Imported .ics event"; "task" -> "Task deadline"; "study_plan" -> "Study-plan session"; else -> "Saved on this device" }, color = CalendarMuted, style = MaterialTheme.typography.labelSmall)
            }
            Spacer(Modifier.height(4.dp))
            OutlinedButton(onClick = onDelete) { Text("Remove") }
        }
    }
}
