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
    Destination("Tasks", "✓"),
    Destination("Reminders", "◷"),
    Destination("Focus", "◉"),
    Destination("Timetable", "▦"),
    Destination("Calendar", "◫"),
    Destination("Insights", "⌁"),
    Destination("Settings", "⚙"),
)

fun main(args: Array<String>) = application {
    val reminderFile = args.indexOf("--shadecode-reminder-file").takeIf { it >= 0 }?.let { args.getOrNull(it + 1) }
    if (reminderFile != null) {
        runCatching { DesktopReminderScheduler.showFromFile(java.nio.file.Path.of(reminderFile)) }
        exitApplication()
        return@application
    }
    val windowState = rememberWindowState(width = 1360.dp, height = 860.dp)
    Window(
        onCloseRequest = ::exitApplication,
        title = "Shadecode Student",
        state = windowState,
    ) {
        DesktopEntry()
    }
}

@Composable
fun LearningWorkspace(accountEmail: String, accountId: String, database: DesktopDatabase, contentRevision: Int, syncMessage: String, onSyncProgress: () -> Unit, onRefreshContent: () -> Unit) {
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
                        "Home" -> HomeContent(onContinue = { selected = "Learn" }, onPlan = { selected = "Study plan" })
                        "Learn" -> NativeLearnScreen(database = database, accountId = accountId, contentRevision = contentRevision, onProgressSaved = onSyncProgress, onRefreshContent = onRefreshContent)
                        "Tasks" -> NativeTasksScreen(database = database, contentRevision = contentRevision)
                        "Reminders" -> DesktopRemindersScreen()
                        "Focus" -> DesktopFocusScreen(database = database)
                        "Calendar" -> NativeCalendarScreen(database = database)
                        else -> DestinationContent(selected)
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeContent(onContinue: () -> Unit, onPlan: () -> Unit) {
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
                    Text("Learn, practise and build momentum. Your work stays on this device first.", color = Muted, style = MaterialTheme.typography.bodyLarge)
                    Spacer(Modifier.height(24.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Button(onClick = onContinue) { Text("Continue learning") }
                        OutlinedButton(onClick = onPlan) { Text("Open study plan") }
                    }
                }
            }
            Text("YOUR WORKSPACE", color = Cyan, style = MaterialTheme.typography.labelMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                MetricCard("Learning", "Ready", "Pick up where you left off", Modifier.weight(1f))
                MetricCard("Study plan", "Today", "Shape your next session", Modifier.weight(1f))
                MetricCard("Cortex", "Standing by", "Your learning intelligence", Modifier.weight(1f))
            }
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(20.dp),
            ) {
                Column(Modifier.padding(22.dp)) {
                    Text("Built for focused learning", color = White, style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(8.dp))
                    Text("Lessons, practice, revision and reflection belong in one connected place. Windows will gain its own file workflows, keyboard shortcuts, notifications and desktop-aware layouts.", color = Muted)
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
                    Text("Choose a subject and get into a lesson. Your progress will be stored locally before sync is involved.", color = Muted)
                    Spacer(Modifier.height(18.dp))
                    Text("Shared subject rules: ${NativeSubjectMatcherShared.key("Computer Science")}", color = Cyan, style = MaterialTheme.typography.labelSmall)
                }
            }
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(20.dp),
            ) {
                Column(Modifier.padding(22.dp)) {
                    Text("Cortex loop", color = White, style = MaterialTheme.typography.titleLarge)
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
