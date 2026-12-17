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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopTask
import java.util.UUID

@Composable
fun NativeTasksScreen(database: DesktopDatabase, contentRevision: Int) {
    var revision by remember(contentRevision) { mutableIntStateOf(contentRevision) }
    var title by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var showCompleted by remember { mutableStateOf(false) }
    val tasks = remember(revision, showCompleted) { database.tasks(includeCompleted = showCompleted) }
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
                                database.saveTask(DesktopTask(
                                    id = UUID.randomUUID().toString(),
                                    title = cleanTitle,
                                    notes = notes.trim(),
                                    createdAt = now,
                                    updatedAt = now,
                                ))
                                title = ""
                                notes = ""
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
                                    database.saveTask(task.copy(completed = checked, updatedAt = System.currentTimeMillis()))
                                    revision++
                                },
                            )
                            Column(Modifier.weight(1f).padding(start = 8.dp)) {
                                Text(task.title, color = if (task.completed) Color(0xFF9AAAC2) else Color(0xFFF4F7FC), style = MaterialTheme.typography.titleMedium)
                                if (task.notes.isNotBlank()) {
                                    Spacer(Modifier.height(3.dp))
                                    Text(task.notes, color = Color(0xFF9AAAC2), style = MaterialTheme.typography.bodySmall)
                                }
                            }
                            OutlinedButton(onClick = { database.deleteTask(task.id); revision++ }) { Text("Delete") }
                        }
                    }
                }
            }
        }
    }
}
