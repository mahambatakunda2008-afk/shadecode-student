package com.shadecode.student

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.DateFormat
import java.util.Date

private data class NativeLearningSummary(
    val completedLessons: Int = 0,
    val activeLessons: Int = 0,
    val averageProgress: Float = 0f,
    val completedPractice: Int = 0,
    val activePractice: Int = 0,
    val recentPractice: List<NativePracticeAttemptEntity> = emptyList(),
)

@Composable
internal fun NativeLearningAnalyticsCard(
    database: NativeDatabase,
    session: NativeSession,
    subjects: List<NativeSubjectEntity>,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current.applicationContext
    val localLearningStore = remember(context, session.userId) {
        AndroidLocalLearningStore(context, session.userId)
    }
    var summary by remember(database, session.userId) { mutableStateOf<NativeLearningSummary?>(null) }
    var loading by remember(database, session.userId) { mutableStateOf(true) }
    var error by remember(database, session.userId) { mutableStateOf(false) }
    val subjectNames = remember(subjects) { subjects.associate { it.id to it.name } }

    fun refresh() {
        scope.launch {
            loading = true
            error = false
            try {
                summary = withContext(Dispatchers.IO) {
                    val progress = localLearningStore.listProgress(session.userId)
                    val practice = database.practiceAttempts().recentActivity()
                    val completed = progress.count { it.completed || it.progress >= 0.999f }
                    val active = progress.count { !it.completed && it.progress > 0f }
                    NativeLearningSummary(
                        completedLessons = completed,
                        activeLessons = active,
                        averageProgress = if (progress.isEmpty()) 0f else progress.map { it.progress.coerceIn(0f, 1f) }.average().toFloat(),
                        completedPractice = practice.count { it.status == "completed" },
                        activePractice = practice.count { it.status != "completed" },
                        recentPractice = practice.take(4),
                    )
                }
            } catch (_: Exception) {
                error = true
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(database, session.userId) { refresh() }

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column(Modifier.weight(1f)) {
                    Text("Learning history", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text("Your activity saved on this device", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                OutlinedButton(onClick = { refresh() }, enabled = !loading) { Text("Refresh") }
            }
            when {
                loading && summary == null -> Text("Gathering your learning records…", color = MaterialTheme.colorScheme.onSurfaceVariant)
                error && summary == null -> Text("Learning history is temporarily unavailable.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                summary == null || (summary!!.completedLessons + summary!!.activeLessons + summary!!.completedPractice + summary!!.activePractice == 0) -> {
                    Text("Your lesson and practice activity will build your learning history here.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                else -> {
                    val data = summary!!
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        SummaryMetric("Lessons done", data.completedLessons.toString(), Modifier.weight(1f))
                        SummaryMetric("In progress", data.activeLessons.toString(), Modifier.weight(1f))
                        SummaryMetric("Practice done", data.completedPractice.toString(), Modifier.weight(1f))
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Average lesson progress", style = MaterialTheme.typography.bodyMedium)
                            Text("${(data.averageProgress * 100).toInt()}%", fontWeight = FontWeight.SemiBold)
                        }
                        LinearProgressIndicator(progress = { data.averageProgress }, modifier = Modifier.fillMaxWidth())
                    }
                    if (data.activePractice > 0) {
                        Text("${data.activePractice} practice attempt(s) saved in progress.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (data.recentPractice.isNotEmpty()) {
                        Spacer(Modifier.height(2.dp))
                        Text("Recent practice", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        data.recentPractice.forEach { attempt ->
                            val label = subjectNames[attempt.subjectId] ?: "Subject"
                            val state = if (attempt.status == "completed") "Completed" else "In progress"
                            val date = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(attempt.updatedAt))
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Column(Modifier.weight(1f)) {
                                    Text(label, fontWeight = FontWeight.Medium)
                                    Text(date, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Text(state, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                    Text("Progress reflects saved lesson completion, not a predicted grade or mastery score.", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun SummaryMetric(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(value, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
