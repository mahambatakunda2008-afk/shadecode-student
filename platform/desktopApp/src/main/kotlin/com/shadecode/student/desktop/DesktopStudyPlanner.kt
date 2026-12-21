package com.shadecode.student.desktop

import com.shadecode.student.core.StudyPlanProgressSnapshot
import com.shadecode.student.core.StudyPlanSnapshot
import com.shadecode.student.core.StudySession
import com.shadecode.student.core.StudySessionState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.UUID

/**
 * Local-first native planner. Until the shared cloud sync contract is connected,
 * this UI clearly keeps plan changes on this device.
 */
@Composable
internal fun DesktopStudyPlanner(
    learnerId: String,
    store: FileStudyPlanStore,
) {
    val scope = rememberCoroutineScope()
    val formatter = remember { DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm") }
    val zoneId = remember { ZoneId.systemDefault() }
    var plan by remember(learnerId) { mutableStateOf<StudyPlanSnapshot?>(null) }
    var progress by remember(learnerId) { mutableStateOf<StudyPlanProgressSnapshot?>(null) }
    var title by remember(learnerId) { mutableStateOf("My study plan") }
    var subject by remember(learnerId) { mutableStateOf("") }
    var topic by remember(learnerId) { mutableStateOf("") }
    var startsAt by remember(learnerId) {
        mutableStateOf(LocalDateTime.now().plusHours(1).withSecond(0).withNano(0).format(formatter))
    }
    var duration by remember(learnerId) { mutableStateOf("45") }
    var loading by remember(learnerId) { mutableStateOf(true) }
    var saving by remember(learnerId) { mutableStateOf(false) }
    var message by remember(learnerId) { mutableStateOf<String?>(null) }

    LaunchedEffect(learnerId, store) {
        loading = true
        try {
            val loadedPlan = withContext(Dispatchers.IO) { store.readPlan(learnerId) }
            plan = loadedPlan
            progress = loadedPlan?.let {
                withContext(Dispatchers.IO) { store.readProgress(learnerId, it.id) }
            }
            if (loadedPlan != null) title = loadedPlan.title
        } catch (_: Exception) {
            message = "Your saved study plan could not be read. Existing local data has been left untouched."
        } finally {
            loading = false
        }
    }

    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Quick offline sessions", style = MaterialTheme.typography.titleLarge)
        Text(
            "Sessions added here are saved on this device only. Your cloud-generated study plan is shown separately below.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.secondary,
        )
        if (loading) {
            CircularProgressIndicator()
        } else {
            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Plan name") },
                enabled = !saving,
            )
            OutlinedTextField(
                value = subject,
                onValueChange = { subject = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Subject") },
                enabled = !saving,
            )
            OutlinedTextField(
                value = topic,
                onValueChange = { topic = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Topic (optional)") },
                enabled = !saving,
            )
            OutlinedTextField(
                value = startsAt,
                onValueChange = { startsAt = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Start (YYYY-MM-DDTHH:MM)") },
                supportingText = { Text("Local time: ${zoneId.id}") },
                enabled = !saving,
            )
            OutlinedTextField(
                value = duration,
                onValueChange = { duration = it.filter(Char::isDigit).take(4) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Duration in minutes") },
                enabled = !saving,
            )
            Button(
                onClick = {
                    val parsedStart = runCatching { LocalDateTime.parse(startsAt, formatter) }.getOrNull()
                    val parsedDuration = duration.toIntOrNull()
                    if (title.isBlank() || subject.isBlank() || parsedStart == null || parsedDuration == null || parsedDuration !in 1..1440) {
                        message = "Enter a plan name, subject, valid local start time and duration (1–1440 minutes)."
                    } else {
                        saving = true
                        message = null
                        scope.launch {
                            try {
                                val current = plan
                                val planId = current?.id ?: UUID.randomUUID().toString()
                                val now = System.currentTimeMillis()
                                val session = StudySession(
                                    id = UUID.randomUUID().toString(),
                                    learnerId = learnerId,
                                    planId = planId,
                                    title = topic.trim().ifBlank { subject.trim() },
                                    subject = subject.trim(),
                                    topic = topic.trim().takeIf { it.isNotBlank() },
                                    startsAtEpochMillis = parsedStart.atZone(zoneId).toInstant().toEpochMilli(),
                                    durationMinutes = parsedDuration,
                                )
                                val updated = StudyPlanSnapshot(
                                    id = planId,
                                    learnerId = learnerId,
                                    title = title.trim(),
                                    timeZoneId = zoneId.id,
                                    revision = (current?.revision ?: 0L) + 1L,
                                    updatedAtEpochMillis = now,
                                    sessions = current?.sessions.orEmpty() + session,
                                )
                                withContext(Dispatchers.IO) { store.savePlan(updated) }
                                plan = updated
                                progress = progress ?: StudyPlanProgressSnapshot(
                                    learnerId = learnerId,
                                    planId = planId,
                                    completedSessionIds = emptySet(),
                                    completedAtEpochMillisBySession = emptyMap(),
                                    actualDurationMinutesBySession = emptyMap(),
                                    revision = 0,
                                    updatedAtEpochMillis = 0,
                                )
                                subject = ""
                                topic = ""
                                startsAt = LocalDateTime.now().plusHours(1).withSecond(0).withNano(0).format(formatter)
                                message = "Session saved on this device. It has not been added to your cloud study plan."
                            } catch (_: Exception) {
                                message = "The session could not be saved. Your previous plan remains available."
                            } finally {
                                saving = false
                            }
                        }
                    }
                },
                enabled = !saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (saving) CircularProgressIndicator() else Text("Add study session")
            }
            plan?.let { current ->
                Text(current.title, style = MaterialTheme.typography.titleMedium)
                if (current.sessions.isEmpty()) {
                    Text("Your plan is ready. Add your first study session.")
                }
                current.sessions.sortedBy { it.startsAtEpochMillis }.forEach { session ->
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(session.title, style = MaterialTheme.typography.bodyLarge)
                        val date = java.time.Instant.ofEpochMilli(session.startsAtEpochMillis)
                            .atZone(runCatching { ZoneId.of(current.timeZoneId) }.getOrDefault(zoneId))
                            .format(DateTimeFormatter.ofPattern("EEE, d MMM · HH:mm"))
                        Text(
                            "${session.subject} · $date · ${session.durationMinutes} min",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.secondary,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (session.state == StudySessionState.COMPLETED) {
                                Text("Completed", color = MaterialTheme.colorScheme.primary)
                            } else {
                                Button(
                                    enabled = !saving,
                                    onClick = {
                                        saving = true
                                        scope.launch {
                                            try {
                                                val now = System.currentTimeMillis()
                                                val completed = session.copy(
                                                    state = StudySessionState.COMPLETED,
                                                    completedAtEpochMillis = now,
                                                    actualDurationMinutes = session.durationMinutes,
                                                )
                                                val updated = current.copy(
                                                    revision = current.revision + 1L,
                                                    updatedAtEpochMillis = now,
                                                    sessions = current.sessions.map {
                                                        if (it.id == session.id) completed else it
                                                    },
                                                )
                                                val previous = progress ?: StudyPlanProgressSnapshot(
                                                    learnerId = learnerId,
                                                    planId = current.id,
                                                    completedSessionIds = emptySet(),
                                                    completedAtEpochMillisBySession = emptyMap(),
                                                    actualDurationMinutesBySession = emptyMap(),
                                                    revision = 0,
                                                    updatedAtEpochMillis = 0,
                                                )
                                                val nextProgress = previous.copy(
                                                    completedSessionIds = previous.completedSessionIds + session.id,
                                                    completedAtEpochMillisBySession = previous.completedAtEpochMillisBySession + (session.id to now),
                                                    actualDurationMinutesBySession = previous.actualDurationMinutesBySession + (session.id to session.durationMinutes),
                                                    revision = previous.revision + 1L,
                                                    updatedAtEpochMillis = now,
                                                )
                                                withContext(Dispatchers.IO) {
                                                    store.savePlan(updated)
                                                    store.saveProgress(nextProgress)
                                                }
                                                plan = updated
                                                progress = nextProgress
                                                message = "Completion saved on this device. It has not been synced to your cloud study plan."
                                            } catch (_: Exception) {
                                                message = "Completion could not be saved. Please retry."
                                            } finally {
                                                saving = false
                                            }
                                        }
                                    },
                                ) {
                                    Text("Mark complete")
                                }
                            }
                        }
                    }
                }
            }
        }
        message?.let { Text(it, color = MaterialTheme.colorScheme.secondary) }
    }
}
