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
import androidx.compose.runtime.livedata.observeAsState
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
import androidx.work.WorkInfo
import androidx.work.WorkManager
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
    var topics by remember { mutableStateOf<List<NativeLessonTopicManifest>>(emptyList()) }
    var savedCounts by remember { mutableStateOf<Map<String, Int>>(emptyMap()) }
    var loading by remember { mutableStateOf(false) }
    var pendingDownload by remember { mutableStateOf<String?>(null) }
    var pendingMeteredApproval by remember { mutableStateOf(false) }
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
                val remoteTopics = api.loadLessonTopicManifest(session, subject.id)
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

    fun beginDownload(topic: String, allowMetered: Boolean = false) {
        val subject = selectedSubject ?: return
        val connection = NativeConnectionMonitor.current(context)
        if (!connection.connected) {
            message = "Connect to the internet before downloading a lesson pack."
            return
        }
        if (connection.metered && !allowMetered) {
            message = "This connection is metered. Confirm the data-use prompt before starting this pack."
            return
        }
        if (connection.dataSaverEnabled) {
            message = "Android Data Saver is restricting background data. Turn it off for Shadecode Student, then retry this pack."
            return
        }
        val usage = NativeDataUsageTracker.sample(context)
        if (!NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(usage, explicitlyApproved = true)) {
            message = if (!usage.supported) {
                "Android cannot measure this app's data use reliably, so optional lesson-pack downloads are paused."
            } else {
                "Your daily data budget has been reached. Increase the budget or try again after the local-day reset."
            }
            return
        }
        NativeLessonPackWorker.enqueue(context, session.userId, subject.id, topic, allowMetered)
        message = "Download queued for $topic. Shadecode Student will continue it in the background when the connection and data budget allow."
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
                    if (topic != null) beginDownload(topic, pendingMeteredApproval)
                    pendingMeteredApproval = false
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
        items(topics, key = { it.topic }) { manifest ->
            val topic = manifest.topic
            val saved = savedCounts[topic] ?: 0
            val workName = remember(session.userId, selectedSubject?.id, topic) {
                selectedSubject?.id?.let { NativeLessonPackWorker.uniqueWorkName(session.userId, it, topic) }
            }
            val workInfos = workName?.let {
                WorkManager.getInstance(context).getWorkInfosForUniqueWorkLiveData(it).observeAsState(emptyList()).value
            }.orEmpty()
            val activeWork = workInfos.firstOrNull {
                it.state == WorkInfo.State.RUNNING || it.state == WorkInfo.State.ENQUEUED || it.state == WorkInfo.State.BLOCKED
            }
            val queuedOrRunning = activeWork != null
            val exceedsOfflineLimit = manifest.lessonCount > NATIVE_MAX_OFFLINE_LESSON_ROWS
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(topic, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Text(
                        "${manifest.lessonCount} lessons · approximately ${formatNativeManifestBytes(manifest.estimatedBytes)}",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Text(
                        if (saved > 0) "$saved lesson(s) currently stored on this device. Downloading again refreshes only this topic."
                        else "Not currently stored in this topic-specific offline pack.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    if (exceedsOfflineLimit) {
                        Text(
                            "This topic exceeds the current 1,000-lesson offline pack limit. It remains available online, but cannot be downloaded as one offline pack yet.",
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    if (queuedOrRunning) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            CircularProgressIndicator()
                            Text(
                                if (activeWork?.state == WorkInfo.State.ENQUEUED) "Queued. Waiting for an eligible connection."
                                else "Downloading in the background.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            enabled = !queuedOrRunning && !exceedsOfflineLimit,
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
                                    pendingMeteredApproval = connection.metered
                                    pendingDownload = topic
                                } else {
                                    beginDownload(topic)
                                }
                            },
                        ) { Text(if (queuedOrRunning) "In progress…" else if (saved > 0) "Refresh pack" else "Download pack") }
                        if (saved > 0) {
                            TextButton(
                                enabled = !queuedOrRunning,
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
        message?.let { current -> item { Text(current, color = MaterialTheme.colorScheme.onSurfaceVariant) } }
        item {
            Text(
                "Downloads are explicit and use small paged requests. If the connection or daily budget stops the transfer, the existing saved topic remains intact. Topic-pack downloads run as durable background work. If the connection, Data Saver, or daily budget pauses a transfer, the previous saved topic remains intact; retry when conditions allow.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

private fun formatNativeManifestBytes(bytes: Long): String = when {
    bytes < 1_000L -> "$bytes B"
    bytes < 1_000_000L -> "${"%.1f".format(java.util.Locale.ROOT, bytes / 1_000.0)} kB"
    else -> "${"%.1f".format(java.util.Locale.ROOT, bytes / 1_000_000.0)} MB"
}
