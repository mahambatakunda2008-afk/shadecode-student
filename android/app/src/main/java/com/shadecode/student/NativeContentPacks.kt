package com.shadecode.student

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun NativeContentPacksScreen(
    padding: androidx.compose.foundation.layout.PaddingValues,
    session: NativeSession,
    api: NativeApi,
    subjects: List<NativeSubjectEntity>,
    database: NativeDatabase,
    onBack: () -> Unit,
) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    var selectedSubject by remember { mutableStateOf(subjects.firstOrNull()) }
    var subjectMenuExpanded by remember { mutableStateOf(false) }
    var topics by remember { mutableStateOf<List<String>>(emptyList()) }
    var savedCounts by remember { mutableStateOf<Map<String, Int>>(emptyMap()) }
    var loading by remember { mutableStateOf(false) }
    var busyTopic by remember { mutableStateOf<String?>(null) }
    var pendingDownload by remember { mutableStateOf<String?>(null) }
    var confirmationMessage by remember { mutableStateOf("") }
    var message by remember { mutableStateOf<String?>(null) }

    suspend fun refreshCatalog(subject: NativeSubjectEntity?) {
        if (subject == null) {
            topics = emptyList()
            savedCounts = emptyMap()
            return
        }
        loading = true
        message = null
        try {
            val result = withContext(Dispatchers.IO) {
                val remoteTopics = api.loadLessonTopics(session, subject.id)
                val localLessons = database.lessons().forSubject(subject.id)
                remoteTopics to localLessons.groupingBy { it.topic }.eachCount()
            }
            topics = result.first
            savedCounts = result.second
        } catch (error: Exception) {
            message = error.message ?: "Could not load the topic catalogue."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(subjects) {
        if (selectedSubject == null || subjects.none { it.id == selectedSubject?.id }) {
            selectedSubject = subjects.firstOrNull()
        }
    }
    LaunchedEffect(selectedSubject?.id, session.userId) {
        refreshCatalog(selectedSubject)
    }

    fun beginDownload(topic: String) {
        val subject = selectedSubject ?: return
        if (busyTopic != null) return
        scope.launch {
            val connection = NativeConnectionMonitor.current(context)
            if (!connection.connected) {
                message = "Connect to the internet before downloading a lesson pack."
                return@launch
            }
            if (connection.dataSaverEnabled) {
                message = "Android Data Saver is restricting background data. Turn it off for Shadecode Student, then retry this pack."
                return@launch
            }
            val before = NativeDataUsageTracker.sample(context)
            if (!NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(before, explicitlyApproved = true)) {
                message = if (!before.supported) {
                    "Android cannot measure this app's data use reliably, so optional lesson-pack downloads are paused."
                } else {
                    "Your daily data budget has been reached. Increase the budget or try again after the local-day reset."
                }
                return@launch
            }
            busyTopic = topic
            message = "Preparing $topic…"
            try {
                val downloaded = withContext(Dispatchers.IO) {
                    val lessons = api.loadLessons(session, subject.id, topic, 10) {
                        val usage = NativeDataUsageTracker.sample(context)
                        usage.supported && !usage.budgetReached
                    }
                    val after = NativeDataUsageTracker.sample(context)
                    if (!after.supported || after.budgetReached) throw NativeContentSyncPausedException()
                    if (lessons.isEmpty()) {
                        throw IllegalStateException("No readable lessons were returned for this topic. Your existing offline copy was kept.")
                    }
                    database.lessons().replaceRemoteTopic(subject.id, topic, lessons)
                    lessons.size
                }
                message = "$downloaded lessons saved offline for $topic."
                refreshCatalog(subject)
            } catch (_: NativeContentSyncPausedException) {
                message = "The daily data budget was reached during this download. The previous offline pack was left unchanged."
            } catch (error: Exception) {
                message = error.message ?: "The pack could not be downloaded. Your previous offline copy was kept."
            } finally {
                busyTopic = null
            }
        }
    }

    if (pendingDownload != null) {
        AlertDialog(
            onDismissRequest = { pendingDownload = null },
            title = { Text("Download lesson pack?") },
            text = { Text(confirmationMessage) },
            confirmButton = {
                TextButton(onClick = {
                    val topic = pendingDownload
                    pendingDownload = null
                    if (topic != null) beginDownload(topic)
                }) { Text("Download pack") }
            },
            dismissButton = {
                TextButton(onClick = { pendingDownload = null }) { Text("Not now") }
            },
        )
    }

    LazyColumn(
        modifier = Modifier.fillMaxWidth().padding(padding).padding(horizontal = 18.dp),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            TextButton(onClick = onBack) { Text("← Back to data usage") }
            Text("Lesson packs", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text(
                "Choose individual topics to keep on this device. Only the topic you request is fetched; other offline lessons are left untouched.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Subject", style = MaterialTheme.typography.labelLarge)
                    OutlinedButton(onClick = { subjectMenuExpanded = true }, modifier = Modifier.fillMaxWidth()) {
                        Text(selectedSubject?.name ?: "No subjects available")
                    }
                    DropdownMenu(expanded = subjectMenuExpanded, onDismissRequest = { subjectMenuExpanded = false }) {
                        subjects.forEach { subject ->
                            DropdownMenuItem(
                                text = { Text(subject.name) },
                                onClick = {
                                    subjectMenuExpanded = false
                                    selectedSubject = subject
                                },
                            )
                        }
                    }
                }
            }
        }
        if (loading) {
            item { Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { CircularProgressIndicator(); Text("Loading topics…") } }
        }
        if (topics.isEmpty() && !loading) {
            item {
                Text(
                    if (selectedSubject == null) "Choose a subject to browse its lesson packs."
                    else "No published lesson topics were found for this subject yet.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        items(topics, key = { it }) { topic ->
            val saved = savedCounts[topic] ?: 0
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(topic, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Text(
                        if (saved > 0) "$saved lesson(s) currently stored on this device. Downloading again refreshes only this topic."
                        else "Not currently stored in this topic-specific offline pack.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            enabled = busyTopic == null,
                            onClick = {
                                val usage = NativeDataUsageTracker.sample(context)
                                val connection = NativeConnectionMonitor.current(context)
                                if (!connection.connected) {
                                    message = "Connect to the internet before downloading a lesson pack."
                                } else if (!usage.supported || usage.budgetReached) {
                                    message = if (!usage.supported) "Optional pack downloads are paused because Android data counters are unavailable." else "Daily data budget reached."
                                } else if (connection.metered || usage.warningReached) {
                                    confirmationMessage = buildString {
                                        append("This pack will use network data. ")
                                        if (connection.metered) append("You are on a metered connection. ")
                                        if (usage.warningReached) append("Your daily data warning threshold has been reached. ")
                                        append("Continue only if you are comfortable using this data.")
                                    }
                                    pendingDownload = topic
                                } else {
                                    beginDownload(topic)
                                }
                            },
                        ) { Text(if (busyTopic == topic) "Downloading…" else if (saved > 0) "Refresh pack" else "Download pack") }
                        if (saved > 0) {
                            TextButton(
                                enabled = busyTopic == null,
                                onClick = {
                                    scope.launch {
                                        withContext(Dispatchers.IO) { database.lessons().clearRemoteTopic(selectedSubject!!.id, topic) }
                                        refreshCatalog(selectedSubject)
                                        message = "Removed the saved copy of $topic. Other topics were kept."
                                    }
                                },
                            ) { Text("Remove offline copy") }
                        }
                    }
                }
            }
        }
        if (busyTopic != null) {
            item { Text("Downloading $busyTopic in small pages. Keep Shadecode Student open for this first version.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        message?.let { current -> item { Text(current, color = MaterialTheme.colorScheme.onSurfaceVariant) } }
        item {
            Text(
                "Downloads are explicit and use small paged requests. If the connection or daily budget stops the transfer, the existing saved topic remains intact. Topic-pack refreshes currently fetch a fresh snapshot; incremental background refresh continues to use the subject change feed.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
