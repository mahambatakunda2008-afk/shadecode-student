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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopSubject
import com.shadecode.student.desktop.auth.DesktopAppConfig
import com.shadecode.student.desktop.auth.DesktopAuthSession
import com.shadecode.student.desktop.auth.DesktopCortexInsight
import com.shadecode.student.desktop.auth.DesktopPracticeActivity
import com.shadecode.student.desktop.auth.SupabaseLearningClient

private data class SubjectInsight(
    val subject: DesktopSubject,
    val lessonCount: Int,
    val completedCount: Int,
    val progress: Float,
)

@Composable
fun NativeInsightsScreen(
    database: DesktopDatabase,
    contentRevision: Int,
    session: DesktopAuthSession,
    config: DesktopAppConfig,
    onRefreshContent: () -> Unit,
) {
    var cortexInsights by remember(session.userId) { mutableStateOf<List<DesktopCortexInsight>>(emptyList()) }
    var practice by remember(session.userId) { mutableStateOf<List<DesktopPracticeActivity>>(emptyList()) }
    var cortexMessage by remember(session.userId) { mutableStateOf("Loading account intelligence…") }
    var insightsBusy by remember(session.userId) { mutableStateOf(true) }

    LaunchedEffect(session.userId, session.accessToken) {
        Thread({
            try {
                val api = SupabaseLearningClient(config, session)
                val loadedInsights = runCatching { api.loadCortexInsights() }.getOrDefault(emptyList())
                val loadedPractice = runCatching { api.loadRecentPracticeActivity() }.getOrDefault(emptyList())
                cortexInsights = loadedInsights
                practice = loadedPractice
                cortexMessage = if (loadedInsights.isEmpty() && loadedPractice.isEmpty()) {
                    "No saved Cortex insights or past-paper activity are available yet."
                } else {
                    "Account intelligence refreshed from your learning history."
                }
            } catch (failure: Exception) {
                cortexMessage = "Cortex account data is temporarily unavailable: ${failure.message ?: "connection issue"}"
            } finally {
                insightsBusy = false
            }
        }, "shadecode-cortex-insights").apply { isDaemon = true }.start()
    }

    val insights = remember(database, contentRevision) {
        database.subjects().map { subject ->
            val lessons = database.lessonsForSubject(subject.id)
            val progressValues = lessons.map { lesson ->
                database.progressForLesson(lesson.id)?.progress ?: lesson.progress
            }.map { it.coerceIn(0f, 1f) }
            val completed = lessons.count { lesson ->
                val saved = database.progressForLesson(lesson.id)
                saved?.completed ?: ((saved?.progress ?: lesson.progress) >= 0.999f)
            }
            SubjectInsight(
                subject = subject,
                lessonCount = lessons.size,
                completedCount = completed,
                progress = if (progressValues.isEmpty()) 0f else progressValues.average().toFloat(),
            )
        }
    }
    val totalLessons = insights.sumOf { it.lessonCount }
    val completedLessons = insights.sumOf { it.completedCount }
    val overallProgress = if (totalLessons == 0) 0f else
        insights.sumOf { it.progress.toDouble() * it.lessonCount }.toFloat() / totalLessons

    LazyColumn(
        Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text("LEARNING & CORTEX INSIGHTS", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
                    Text("See what is moving forward.", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.headlineSmall)
                    Text("Your local learning progress plus saved Cortex observations and practice history.", color = Color(0xFF9AAAC2))
                }
                OutlinedButton(onClick = {
                    cortexMessage = "Refresh started."
                    onRefreshContent()
                }) { Text("Refresh content") }
            }
        }
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF182640)),
            ) {
                Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Overall lesson progress", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                    Text("${(overallProgress * 100).toInt()}%", color = Color(0xFF62D9F5), style = MaterialTheme.typography.displaySmall)
                    LinearProgressIndicator(progress = { overallProgress }, modifier = Modifier.fillMaxWidth())
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("$completedLessons of $totalLessons lessons complete", color = Color(0xFF9AAAC2))
                        Text("${database.openTaskCount()} open tasks", color = Color(0xFF9AAAC2))
                    }
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("CORTEX OBSERVATIONS", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
                Text(cortexMessage, color = Color(0xFF9AAAC2), style = MaterialTheme.typography.bodySmall)
                if (insightsBusy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (cortexInsights.isEmpty() && !insightsBusy) {
                    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                        Text("Cortex has not saved an insight for this account yet.", Modifier.padding(18.dp), color = Color(0xFF9AAAC2))
                    }
                } else {
                    cortexInsights.forEach { insight ->
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30)),
                        ) {
                            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(insight.text, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.bodyLarge)
                                if (insight.createdAt.isNotBlank()) Text(insight.createdAt, color = Color(0xFF9AAAC2), style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("RECENT PAST-PAPER ACTIVITY", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
                if (practice.isEmpty()) {
                    Text("Completed past-paper sessions will appear here when the account has recorded activity.", color = Color(0xFF9AAAC2))
                } else {
                    practice.forEach { activity ->
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30)),
                        ) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(activity.subject.ifBlank { "Past paper" }, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleMedium)
                                Text(
                                    listOf(activity.board, activity.level, activity.year.takeIf { it > 0 }?.toString(), activity.paperNumber.takeIf { it > 0 }?.let { "Paper $it" })
                                        .filterNotNull().filter(String::isNotBlank).joinToString(" · "),
                                    color = Color(0xFF9AAAC2),
                                )
                                if (activity.durationMinutes > 0) Text("Recorded duration: ${activity.durationMinutes} minutes", color = Color(0xFF9AAAC2), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("BY SUBJECT", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
                if (insights.isEmpty()) {
                    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                        Text("No subject progress is cached yet. Sign in and refresh Learn while connected to download your study snapshot.", Modifier.padding(20.dp), color = Color(0xFF9AAAC2))
                    }
                }
            }
        }
        items(insights, key = { it.subject.id }) { insight ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30)),
            ) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(insight.subject.name, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleMedium)
                        Text("${(insight.progress * 100).toInt()}%", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelLarge)
                    }
                    LinearProgressIndicator(progress = { insight.progress }, modifier = Modifier.fillMaxWidth())
                    Text(
                        "${insight.completedCount} of ${insight.lessonCount} lessons complete",
                        color = Color(0xFF9AAAC2),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
        item {
            Text(
                "Cortex observations and practice history are account data. Lesson progress is calculated locally and remains available offline.",
                color = Color(0xFF9AAAC2),
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}
