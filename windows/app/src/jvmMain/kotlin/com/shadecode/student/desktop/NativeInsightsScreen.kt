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
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopSubject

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
    onRefreshContent: () -> Unit,
) {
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

    Column(
        Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text("LOCAL LEARNING INSIGHTS", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
                Text("See what is moving forward.", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.headlineSmall)
                Text("Calculated from this account's downloaded lessons and saved progress. Available offline.", color = Color(0xFF9AAAC2))
            }
            OutlinedButton(onClick = onRefreshContent) { Text("Refresh content") }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = Color(0xFF182640)),
        ) {
            Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Overall lesson progress", color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleLarge)
                Text("\${(overallProgress * 100).toInt()}%", color = Color(0xFF62D9F5), style = MaterialTheme.typography.displaySmall)
                LinearProgressIndicator(progress = { overallProgress }, modifier = Modifier.fillMaxWidth())
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("\${completedLessons} of \${totalLessons} lessons complete", color = Color(0xFF9AAAC2))
                    Text("\${database.openTaskCount()} open tasks", color = Color(0xFF9AAAC2))
                }
            }
        }

        Text("BY SUBJECT", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelMedium)
        if (insights.isEmpty()) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                Text(
                    "No subject progress is cached yet. Sign in and refresh Learn while connected to download your study snapshot.",
                    Modifier.padding(20.dp),
                    color = Color(0xFF9AAAC2),
                )
            }
        } else {
            LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(insights, key = { it.subject.id }) { insight ->
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp),
                        colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30)),
                    ) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(insight.subject.name, color = Color(0xFFF4F7FC), style = MaterialTheme.typography.titleMedium)
                                Text("\${(insight.progress * 100).toInt()}%", color = Color(0xFF62D9F5), style = MaterialTheme.typography.labelLarge)
                            }
                            LinearProgressIndicator(progress = { insight.progress }, modifier = Modifier.fillMaxWidth())
                            Text(
                                "\${insight.completedCount} of \${insight.lessonCount} lessons complete",
                                color = Color(0xFF9AAAC2),
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
            }
        }
        Text(
            "This is a local progress summary, not the full Cortex intelligence and recommendation system. Windows Cortex integration remains a separate parity requirement.",
            color = Color(0xFF9AAAC2),
            style = MaterialTheme.typography.bodySmall,
        )
    }
}
