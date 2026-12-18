package com.shadecode.student

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
internal fun NativeCalendarScreen(
    padding: androidx.compose.foundation.layout.PaddingValues,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val provider = remember(context) { com.shadecode.student.calendar.AndroidCalendarProvider(context.applicationContext) }
    var permissionGranted by remember { mutableStateOf(provider.hasReadPermission()) }
    var events by remember { mutableStateOf<List<com.shadecode.student.calendar.AndroidCalendarProvider.Event>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var taskDeadlines by remember { mutableStateOf<List<NativeTask>>(emptyList()) }
    val requestPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        permissionGranted = granted
        if (granted) {
            scope.launch {
                loading = true
                try {
                    events = withContext(Dispatchers.IO) {
                        val now = System.currentTimeMillis()
                        provider.events(now - 7L * 86_400_000L, now + 90L * 86_400_000L)
                    }
                    message = "Calendar access is read-only. Changes in other calendar apps appear after their provider syncs."
                } catch (error: Exception) {
                    message = error.message ?: "Calendars could not be read."
                } finally {
                    loading = false
                }
            }
        } else {
            message = "Calendar access was not granted. Shadecode can still use its own local study plan."
        }
    }

    fun refresh() {
        scope.launch {
            loading = true
            message = null
            try {
                events = withContext(Dispatchers.IO) {
                    val now = System.currentTimeMillis()
                    provider.events(now - 7L * 86_400_000L, now + 90L * 86_400_000L)
                }
                message = "Showing events available on this device."
            } catch (error: Exception) {
                message = error.message ?: "Calendar refresh failed."
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(permissionGranted) {
        if (permissionGranted) refresh()
    }

    LaunchedEffect(context) {
        val store = NativeStore(context.applicationContext)
        val session = runCatching { store.readSession() }.getOrNull()
        taskDeadlines = if (session == null) emptyList() else runCatching {
            withContext(Dispatchers.IO) { store.readTasks(session.userId) }
                .filter { !it.completed && !it.dueDate.isNullOrBlank() }
                .filter { raw ->
                    runCatching {
                        val date = LocalDate.parse(raw.dueDate!!.take(10))
                        val today = LocalDate.now(ZoneId.systemDefault())
                        !date.isBefore(today.minusDays(7)) && !date.isAfter(today.plusDays(90))
                    }.getOrDefault(false)
                }
                .sortedBy { it.dueDate }
        }.getOrDefault(emptyList())
    }

    val zone = ZoneId.systemDefault()
    val formatter = DateTimeFormatter.ofPattern("EEE, d MMM · HH:mm").withZone(zone)
    Column(
        Modifier.fillMaxWidth().padding(padding).padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.weight(1f)) {
                Text("Calendar", style = MaterialTheme.typography.headlineSmall)
                Text("Device calendars and your Shadecode study deadlines, together.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            OutlinedButton(onClick = onBack) { Text("Back") }
        }
        if (taskDeadlines.isNotEmpty()) {
            Text("SHADECODE DEADLINES", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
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
                                Text("Shadecode task · reminder managed by Tasks", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
            }
        } else {
            Text("No upcoming Shadecode task deadlines.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
        }
        if (!permissionGranted) {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Connect calendars on this device", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Allow read-only access to calendar events already synced to Android. Shadecode does not receive your account password and cannot edit or delete these events.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Button(onClick = { requestPermission.launch(Manifest.permission.READ_CALENDAR) }) {
                        Text("Allow calendar access")
                    }
                }
            }
        } else {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("${events.size} device events · past 7 days and next 90 days", color = MaterialTheme.colorScheme.onSurfaceVariant)
                OutlinedButton(onClick = { refresh() }, enabled = !loading) { Text(if (loading) "Refreshing…" else "Refresh") }
            }
            if (events.isEmpty() && !loading) {
                Text("No device events found in this range. Check that your calendar accounts are synced in Android settings.")
            }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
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
        }
        message?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall) }
    }
}
