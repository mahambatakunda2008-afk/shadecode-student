package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import kotlinx.coroutines.delay
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.Properties

private val FocusCyan = Color(0xFF62D9F5)
private val FocusWhite = Color(0xFFF4F7FC)
private val FocusMuted = Color(0xFF9AAAC2)

private data class SavedFocusState(
    val durationSeconds: Int,
    val remainingSeconds: Int,
    val running: Boolean,
    val deadlineEpochMillis: Long,
    val completedSessions: Int,
)

private fun focusStatePath(accountId: String): Path {
    val digest = MessageDigest.getInstance("SHA-256")
        .digest(accountId.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
    return DesktopDatabase.defaultDataDirectory().resolve("focus").resolve("$digest.properties")
}

private fun loadFocusState(path: Path): SavedFocusState {
    if (!Files.isRegularFile(path)) return SavedFocusState(1500, 1500, false, 0L, 0)
    return runCatching {
        val properties = Properties()
        Files.newInputStream(path).use(properties::load)
        val duration = properties.getProperty("durationSeconds")?.toIntOrNull()?.coerceIn(60, 5400) ?: 1500
        val running = properties.getProperty("running")?.toBooleanStrictOrNull() ?: false
        val deadline = properties.getProperty("deadlineEpochMillis")?.toLongOrNull() ?: 0L
        val storedRemaining = properties.getProperty("remainingSeconds")?.toIntOrNull()?.coerceIn(0, duration) ?: duration
        val remaining = if (running && deadline > 0L) {
            ((deadline - System.currentTimeMillis() + 999L) / 1000L).toInt().coerceIn(0, duration)
        } else storedRemaining
        SavedFocusState(
            durationSeconds = duration,
            remainingSeconds = remaining,
            running = running && remaining > 0,
            deadlineEpochMillis = if (running && remaining > 0) deadline else 0L,
            completedSessions = properties.getProperty("completedSessions")?.toIntOrNull()?.coerceAtLeast(0) ?: 0,
        )
    }.getOrDefault(SavedFocusState(1500, 1500, false, 0L, 0))
}

private fun saveFocusState(path: Path, state: SavedFocusState) {
    runCatching {
        Files.createDirectories(path.parent)
        val properties = Properties().apply {
            setProperty("durationSeconds", state.durationSeconds.toString())
            setProperty("remainingSeconds", state.remainingSeconds.toString())
            setProperty("running", state.running.toString())
            setProperty("deadlineEpochMillis", state.deadlineEpochMillis.toString())
            setProperty("completedSessions", state.completedSessions.toString())
        }
        val temporary = path.resolveSibling(path.fileName.toString() + ".tmp")
        Files.newOutputStream(temporary).use { properties.store(it, "Shadecode Student focus session") }
        try {
            Files.move(temporary, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        } catch (_: Exception) {
            Files.move(temporary, path, StandardCopyOption.REPLACE_EXISTING)
        }
    }
}

@Composable
fun NativeFocusScreen(accountId: String) {
    val statePath = remember(accountId) { focusStatePath(accountId) }
    val initial = remember(statePath) { loadFocusState(statePath) }
    var durationSeconds by remember(accountId) { mutableIntStateOf(initial.durationSeconds) }
    var remainingSeconds by remember(accountId) { mutableIntStateOf(initial.remainingSeconds) }
    var running by remember(accountId) { mutableStateOf(initial.running) }
    var deadlineEpochMillis by remember(accountId) { mutableStateOf(initial.deadlineEpochMillis) }
    var completedSessions by remember(accountId) { mutableIntStateOf(initial.completedSessions) }
    var saveMessage by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(running, deadlineEpochMillis) {
        while (running && deadlineEpochMillis > 0L) {
            val remaining = ((deadlineEpochMillis - System.currentTimeMillis() + 999L) / 1000L)
                .toInt().coerceAtLeast(0)
            remainingSeconds = remaining
            if (remaining == 0) {
                running = false
                deadlineEpochMillis = 0L
                completedSessions += 1
                break
            }
            delay(minOf(1000L, maxOf(100L, deadlineEpochMillis - System.currentTimeMillis())))
        }
    }

    LaunchedEffect(durationSeconds, remainingSeconds, running, deadlineEpochMillis, completedSessions) {
        saveFocusState(
            statePath,
            SavedFocusState(durationSeconds, remainingSeconds, running, deadlineEpochMillis, completedSessions),
        )
        saveMessage = null
    }

    val elapsedFraction = (durationSeconds - remainingSeconds).toFloat() / durationSeconds.toFloat()
    val minutes = remainingSeconds / 60
    val seconds = remainingSeconds % 60

    Column(
        modifier = Modifier.fillMaxSize().padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(22.dp),
    ) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("FOCUS", color = FocusCyan, style = MaterialTheme.typography.labelMedium)
            Text("One thing at a time.", color = FocusWhite, style = MaterialTheme.typography.headlineMedium)
            Text("Choose a session length, start the clock and give one task your full attention. Your timer and completed-session count are saved on this PC.", color = FocusMuted)
        }

        Card(
            modifier = Modifier.fillMaxWidth().weight(1f),
            shape = RoundedCornerShape(28.dp),
            colors = CardDefaults.cardColors(containerColor = Color(0xFF182640)),
        ) {
            Column(
                modifier = Modifier.fillMaxSize().padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    if (running) "SESSION IN PROGRESS" else if (remainingSeconds == 0) "SESSION COMPLETE" else "READY WHEN YOU ARE",
                    color = FocusCyan, style = MaterialTheme.typography.labelMedium,
                )
                Spacer(Modifier.height(18.dp))
                Text("%02d:%02d".format(minutes, seconds), color = FocusWhite, style = MaterialTheme.typography.displayLarge)
                Spacer(Modifier.height(20.dp))
                LinearProgressIndicator(
                    progress = { elapsedFraction.coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth(0.72f),
                    color = FocusCyan,
                )
                Spacer(Modifier.height(24.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    listOf(15, 25, 50, 90).forEach { minutesPreset ->
                        val selected = durationSeconds == minutesPreset * 60
                        if (selected) {
                            Button(
                                onClick = {
                                    if (!running) {
                                        durationSeconds = minutesPreset * 60
                                        remainingSeconds = durationSeconds
                                    }
                                },
                                enabled = !running,
                            ) { Text("${minutesPreset}m") }
                        } else {
                            OutlinedButton(
                                onClick = {
                                    if (!running) {
                                        durationSeconds = minutesPreset * 60
                                        remainingSeconds = durationSeconds
                                    }
                                },
                                enabled = !running,
                            ) { Text("${minutesPreset}m") }
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Button(
                        onClick = {
                            if (remainingSeconds == 0) remainingSeconds = durationSeconds
                            deadlineEpochMillis = System.currentTimeMillis() + remainingSeconds * 1000L
                            running = true
                        },
                        enabled = !running,
                    ) { Text(if (remainingSeconds == 0) "Start again" else "Start focus") }
                    OutlinedButton(
                        onClick = {
                            if (running && deadlineEpochMillis > 0L) {
                                remainingSeconds = ((deadlineEpochMillis - System.currentTimeMillis() + 999L) / 1000L)
                                    .toInt().coerceIn(0, durationSeconds)
                            }
                            running = false
                            deadlineEpochMillis = 0L
                        },
                        enabled = running,
                    ) { Text("Pause") }
                    OutlinedButton(
                        onClick = {
                            running = false
                            deadlineEpochMillis = 0L
                            remainingSeconds = durationSeconds
                        },
                    ) { Text("Reset") }
                }
                saveMessage?.let { Text(it, color = FocusMuted, style = MaterialTheme.typography.bodySmall) }
            }
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("$completedSessions focus sessions completed on this account", color = FocusMuted, style = MaterialTheme.typography.bodySmall)
            Text("Timer resumes after restarting the app.", color = FocusMuted, style = MaterialTheme.typography.bodySmall)
        }
    }
}
