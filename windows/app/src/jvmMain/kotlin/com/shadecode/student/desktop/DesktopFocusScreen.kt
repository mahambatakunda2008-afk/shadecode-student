package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.storage.DesktopDatabase
import kotlinx.coroutines.delay

@Composable
fun DesktopFocusScreen(database: DesktopDatabase) {
    val timer = remember(database) { DesktopStudyTimer(database) }
    var snapshot by remember(timer) { mutableStateOf(timer.snapshot()) }

    LaunchedEffect(timer, snapshot.state) {
        while (snapshot.state == DesktopStudyTimer.State.RUNNING) {
            delay(1_000)
            snapshot = timer.snapshot()
        }
    }

    val totalSeconds = snapshot.elapsedMillis / 1_000
    val hours = totalSeconds / 3_600
    val minutes = (totalSeconds % 3_600) / 60
    val seconds = totalSeconds % 60
    val clock = if (hours > 0) "%02d:%02d:%02d".format(hours, minutes, seconds)
        else "%02d:%02d".format(minutes, seconds)

    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        Text("Study timer", style = MaterialTheme.typography.headlineMedium)
        Text(
            "A durable session clock. It keeps counting when this window closes and restores safely after restart.",
            color = Color(0xFF9AAAC2),
            style = MaterialTheme.typography.bodyLarge,
        )
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = Color(0xFF182640)),
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(28.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                Text(
                    clock,
                    style = MaterialTheme.typography.displayLarge,
                    color = Color(0xFFF4F7FC),
                )
                Text(
                    when (snapshot.state) {
                        DesktopStudyTimer.State.RUNNING -> "SESSION IN PROGRESS"
                        DesktopStudyTimer.State.PAUSED -> "SESSION PAUSED"
                        DesktopStudyTimer.State.IDLE -> "READY WHEN YOU ARE"
                    },
                    color = Color(0xFF62D9F5),
                    style = MaterialTheme.typography.labelLarge,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    when (snapshot.state) {
                        DesktopStudyTimer.State.IDLE -> Button(onClick = { snapshot = timer.start() }) { Text("Start studying") }
                        DesktopStudyTimer.State.RUNNING -> Button(onClick = { snapshot = timer.pause() }) { Text("Pause") }
                        DesktopStudyTimer.State.PAUSED -> Button(onClick = { snapshot = timer.resume() }) { Text("Resume") }
                    }
                    if (snapshot.state != DesktopStudyTimer.State.IDLE) {
                        OutlinedButton(onClick = { snapshot = timer.finish() }) { Text("Finish session") }
                    }
                }
            }
        }
        Text(
            "Elapsed time uses the system's monotonic clock, not the wall clock. If Windows restarts, the session resumes paused at its last saved checkpoint.",
            color = Color(0xFF9AAAC2),
            style = MaterialTheme.typography.bodySmall,
        )
    }
}
