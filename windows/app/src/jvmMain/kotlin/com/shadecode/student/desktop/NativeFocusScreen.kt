package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import kotlinx.coroutines.delay

private val FocusCyan = Color(0xFF62D9F5)
private val FocusWhite = Color(0xFFF4F7FC)
private val FocusMuted = Color(0xFF9AAAC2)

@Composable
fun NativeFocusScreen() {
    var durationSeconds by remember { mutableIntStateOf(25 * 60) }
    var remainingSeconds by remember { mutableIntStateOf(25 * 60) }
    var running by remember { mutableStateOf(false) }
    var completedSessions by remember { mutableIntStateOf(0) }

    LaunchedEffect(running) {
        while (running && remainingSeconds > 0) {
            delay(1_000L)
            remainingSeconds = (remainingSeconds - 1).coerceAtLeast(0)
        }
        if (running && remainingSeconds == 0) {
            running = false
            completedSessions += 1
        }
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
            Text("Choose a session length, start the clock and give one task your full attention.", color = FocusMuted)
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
                Text(if (running) "SESSION IN PROGRESS" else if (remainingSeconds == 0) "SESSION COMPLETE" else "READY WHEN YOU ARE",
                    color = FocusCyan, style = MaterialTheme.typography.labelMedium)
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
                            running = !running
                        },
                    ) { Text(if (running) "Pause" else if (remainingSeconds == 0) "Start again" else "Start focus") }
                    OutlinedButton(
                        onClick = {
                            running = false
                            remainingSeconds = durationSeconds
                        },
                    ) { Text("Reset") }
                }
            }
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("$completedSessions focus sessions completed in this app session", color = FocusMuted, style = MaterialTheme.typography.bodySmall)
            Text("Stay with the app to keep the timer visible.", color = FocusMuted, style = MaterialTheme.typography.bodySmall)
        }
    }
}
