package com.shadecode.student.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import com.shadecode.student.NativeSubjectMatcherShared
import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.auth.DesktopAppConfig
import com.shadecode.student.desktop.auth.DesktopAuthSession
import com.shadecode.student.desktop.platform.WindowsAppIdentity

private val Ink = Color(0xFF0A1020)
private val Panel = Color(0xFF111B30)
private val PanelRaised = Color(0xFF182640)
private val Cyan = Color(0xFF62D9F5)
private val Muted = Color(0xFF9AAAC2)
private val White = Color(0xFFF4F7FC)

private data class Destination(val label: String, val symbol: String)

private val destinations = listOf(
    Destination("Home", "⌂"),
    Destination("Learn", "◈"),
    Destination("Courses", "▤"),
    Destination("Study plan", "◷"),
    Destination("Past papers", "▧"),
    Destination("Exam simulation", "✎"),
    Destination("Virtual Lab", "⚗"),
    Destination("Tasks", "✓"),
    Destination("Focus", "◉"),
    Destination("Timetable", "▦"),
    Destination("Insights", "⌁"),
    Destination("Settings", "⚙"),
)

fun main() {
    // Windows requires an explicit process AppUserModelID before the first window is created.
    WindowsAppIdentity.applyToCurrentProcess()
    application {
    val windowState = rememberWindowState(width = 1360.dp, height = 860.dp)
    Window(
        onCloseRequest = ::exitApplication,
        title = "Shadecode Student",
        state = windowState,
    ) {
        DesktopEntry()
    }
    }
}

@Composable
fun LearningWorkspace(accountEmail: String, accountId: String, session: DesktopAuthSession, config: DesktopAppConfig, database: DesktopDatabase, contentRevision: Int, syncMessage: String, onSyncProgress: () -> Unit, onRefreshContent: () -> Unit) {
    var selected by remember { mutableStateOf("Home") }
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Cyan,
            onPrimary = Ink,
            background = Ink,
            surface = Panel,
            onSurface = White,
            secondary = Color(0xFF9D9BFF),
        ),
    ) {
        Surface(Modifier.fillMaxSize(), color = Ink) {
            Row(Modifier.fillMaxSize()) {
                NavigationRail(
                    modifier = Modifier.width(244.dp).fillMaxHeight().background(Panel).padding(horizontal = 12.dp, vertical = 18.dp),
                    containerColor = Panel,
                    header = {
                        Column(Modifier.fillMaxWidth().padding(start = 12.dp, top = 8.dp, bottom = 24.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    Modifier.width(38.dp).height(38.dp).background(
                                        brush = androidx.compose.ui.graphics.Brush.linearGradient(listOf(Cyan, Color(0xFF6875F5))),
                                        shape = RoundedCornerShape(12.dp),
                                    ),
                                    contentAlignment = Alignment.Center,
                                ) { Text("S", color = Ink, style = MaterialTheme.typography.titleLarge) }
                                Spacer(Modifier.width(10.dp))
                                Column {
                                    Text("SHADECODE", style = MaterialTheme.typography.labelLarge, color = White)
                                    Text("STUDENT", style = MaterialTheme.typography.labelSmall, color = Muted)
                                }
                            }
                        }
                    },
                ) {
                    destinations.forEach { destination ->
                        NavigationRailItem(
                            selected = selected == destination.label,
                            onClick = { selected = destination.label },
                            icon = { Text(destination.symbol, style = MaterialTheme.typography.titleMedium) },
                            label = { Text(destination.label, maxLines = 1) },
                            alwaysShowLabel = true,
                        )
                    }
                }

                Column(Modifier.fillMaxSize().padding(horizontal = 34.dp, vertical = 26.dp)) {
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text("YOUR LEARNING SPACE", color = Cyan, style = MaterialTheme.typography.labelMedium)
                            Text(selected, color = White, style = MaterialTheme.typography.headlineMedium)
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(horizontalAlignment = Alignment.End) { Text(accountEmail, color = White, style = MaterialTheme.typography.labelMedium); Text(syncMessage, color = Muted, style = MaterialTheme.typography.labelSmall) }
                            Spacer(Modifier.width(18.dp))
                            OutlinedButton(onClick = { selected = "Settings" }) { Text("Settings") }
                        }
                    }
                    Spacer(Modifier.height(24.dp))
                    HorizontalDivider(color = PanelRaised)
                    Spacer(Modifier.height(26.dp))
                    when (selected) {
                        "Home" -> HomeContent(database, onContinue = { selected = "Learn" }, onPlan = { selected = "Study plan" })
                        "Learn", "Courses" -> NativeLearnScreen(database = database, accountId = accountId, session = session, config = config, contentRevision = contentRevision, onProgressSaved = onSyncProgress, onRefreshContent = onRefreshContent)
                        "Tasks" -> NativeTasksScreen(database = database, contentRevision = contentRevision)
                        "Study plan", "Timetable" -> NativeStudyPlanScreen(database = database, contentRevision = contentRevision)
                        "Focus" -> NativeFocusScreen(accountId)
                        "Insights" -> NativeInsightsScreen(database, contentRevision, session, config, onRefreshContent)
                        "Past papers" -> NativeExamHubScreen(config, session, database, onRefreshContent)
                        "Exam simulation" -> NativeExamSimulationScreen(config, session, database)
                        "Virtual Lab" -> NativeVirtualLabScreen(accountId)
                        "Settings" -> NativeSettingsScreen(accountEmail, accountId, session, config, syncMessage, onRefreshContent)
                        else -> DestinationContent(selected)
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeContent(database: DesktopDatabase, onContinue: () -> Unit, onPlan: () -> Unit) {
    val subjectCount = database.subjects().size
    val lessonCount = database.lessonCount()
    val completedLessonCount = database.completedLessonCount()
    val openTaskCount = database.openTaskCount()

    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(22.dp)) {
        Column(Modifier.weight(1.6f), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = PanelRaised),
            ) {
                Column(Modifier.padding(28.dp)) {
                    Text("A clearer path through your studies.", color = White, style = MaterialTheme.typography.headlineMedium)
                    Spacer(Modifier.height(10.dp))
                    Text("Your downloaded lessons, saved progress and next actions stay together on this PC.", color = Muted, style = MaterialTheme.typography.bodyLarge)
                    Spacer(Modifier.height(24.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Button(onClick = onContinue) { Text("Continue learning") }
                        OutlinedButton(onClick = onPlan) { Text("Open study plan") }
                    }
                }
            }
            Text("YOUR WORKSPACE", color = Cyan, style = MaterialTheme.typography.labelMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                MetricCard("Subjects", subjectCount.toString(), "Available on this PC", Modifier.weight(1f))
                MetricCard("Lessons", lessonCount.toString(), "Downloaded for offline learning", Modifier.weight(1f))
                MetricCard("Open tasks", openTaskCount.toString(), "Next actions waiting", Modifier.weight(1f))
            }
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(20.dp),
            ) {
                Column(Modifier.padding(22.dp)) {
                    Text("Learning progress", color = White, style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(8.dp))
                    Text("$completedLessonCount lessons marked complete on this account.", color = Muted)
                    Spacer(Modifier.height(8.dp))
                    Text("Refresh content from Learn whenever you are connected. Local lesson access does not depend on keeping a browser session open.", color = Muted)
                }
            }
        }
        Column(Modifier.weight(0.9f), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(20.dp),
            ) {
                Column(Modifier.padding(22.dp)) {
                    Text("Quick start", color = White, style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(14.dp))
                    Text("Choose a subject and continue with a lesson, or shape your next study session.", color = Muted)
                    Spacer(Modifier.height(18.dp))
                    Text("$subjectCount subjects · $lessonCount lessons available locally", color = Cyan, style = MaterialTheme.typography.labelSmall)
                }
            }
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(20.dp),
            ) {
                Column(Modifier.padding(22.dp)) {
                    Text("A useful study cycle", color = White, style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(14.dp))
                    listOf("Observe", "Understand", "Predict", "Act", "Evaluate", "Learn").forEachIndexed { index, step ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("${index + 1}", color = Cyan, style = MaterialTheme.typography.labelMedium)
                            Spacer(Modifier.width(12.dp))
                            Text(step, color = White)
                        }
                        Spacer(Modifier.height(8.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun MetricCard(title: String, value: String, detail: String, modifier: Modifier = Modifier) {
    Card(modifier, colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.padding(18.dp)) {
            Text(title, color = Muted, style = MaterialTheme.typography.labelMedium)
            Spacer(Modifier.height(10.dp))
            Text(value, color = White, style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.height(5.dp))
            Text(detail, color = Muted, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun DestinationContent(destination: String) {
    Card(
        modifier = Modifier.fillMaxSize(),
        colors = CardDefaults.cardColors(containerColor = Panel),
        shape = RoundedCornerShape(22.dp),
    ) {
        Column(Modifier.padding(30.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(destination, color = White, style = MaterialTheme.typography.headlineSmall)
            Text("This desktop area is scaffolded for the native Windows feature implementation. It is not connected to live learner data yet.", color = Muted, style = MaterialTheme.typography.bodyLarge)
            Text("The shared Kotlin foundation is available to this application. Features will be connected incrementally with offline persistence and parity tests.", color = Muted)
        }
    }
}
