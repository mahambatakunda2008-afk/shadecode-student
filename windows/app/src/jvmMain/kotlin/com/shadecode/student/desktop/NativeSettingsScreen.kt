package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.storage.DesktopDatabase
import java.awt.Desktop

private val SettingsInk = Color(0xFFF4F7FC)
private val SettingsMuted = Color(0xFF9AAAC2)
private val SettingsCyan = Color(0xFF62D9F5)
private val SettingsPanel = Color(0xFF111B30)

@Composable
fun NativeSettingsScreen(
    accountEmail: String,
    accountId: String,
    syncMessage: String,
    onRefreshContent: () -> Unit,
) {
    var actionMessage by remember { mutableStateOf<String?>(null) }
    val dataDirectory = remember { DesktopDatabase.defaultDataDirectory() }

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(
            "Your account, local data and connection controls.",
            color = SettingsMuted,
            style = MaterialTheme.typography.bodyLarge,
        )

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = SettingsPanel),
        ) {
            Column(Modifier.fillMaxWidth().padding(22.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("LEARNER ACCOUNT", color = SettingsCyan, style = MaterialTheme.typography.labelMedium)
                Text(accountEmail, color = SettingsInk, style = MaterialTheme.typography.titleLarge)
                Text("Account ID: $accountId", color = SettingsMuted, style = MaterialTheme.typography.bodySmall)
                Text("Your workspace is scoped to this signed-in account. Local learner databases are separated by account.", color = SettingsMuted)
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = SettingsPanel),
        ) {
            Column(Modifier.fillMaxWidth().padding(22.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("SYNC & CONNECTIVITY", color = SettingsCyan, style = MaterialTheme.typography.labelMedium)
                Text(syncMessage, color = SettingsInk, style = MaterialTheme.typography.titleMedium)
                Text(
                    "Downloaded lessons and saved work remain on this PC when the network is unavailable. Refresh checks the connected Shadecode learning service for updated content.",
                    color = SettingsMuted,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(onClick = {
                        actionMessage = "Content refresh started. The status beside your account will update when it finishes."
                        onRefreshContent()
                    }) { Text("Refresh learning content") }
                }
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = SettingsPanel),
        ) {
            Column(Modifier.fillMaxWidth().padding(22.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("ON-DEVICE STORAGE", color = SettingsCyan, style = MaterialTheme.typography.labelMedium)
                Text("Your local workspace", color = SettingsInk, style = MaterialTheme.typography.titleMedium)
                Text(dataDirectory.toAbsolutePath().toString(), color = SettingsMuted, style = MaterialTheme.typography.bodySmall)
                Text(
                    "Account databases, downloaded exam papers and recoverable exam attempts are stored under this Windows user profile. Keep this folder private and include it in your own backups.",
                    color = SettingsMuted,
                )
                OutlinedButton(onClick = {
                    actionMessage = try {
                        if (!Desktop.isDesktopSupported()) {
                            "Opening folders is not supported on this system."
                        } else {
                            java.nio.file.Files.createDirectories(dataDirectory)
                            Desktop.getDesktop().open(dataDirectory.toFile())
                            "Opened the Shadecode Student data folder."
                        }
                    } catch (failure: Exception) {
                        "Could not open the data folder: ${failure.message ?: "Windows reported an error."}"
                    }
                }) { Text("Open local data folder") }
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = SettingsPanel),
        ) {
            Column(Modifier.fillMaxWidth().padding(22.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("PRIVACY & RECOVERY", color = SettingsCyan, style = MaterialTheme.typography.labelMedium)
                Text("Local-first by design", color = SettingsInk, style = MaterialTheme.typography.titleMedium)
                Text(
                    "Learning progress is written to local storage before sync is attempted. Exam Simulation keeps an unfinished attempt locally so it can be resumed after closing the app. Do not share this Windows account or its application-data folder with other learners.",
                    color = SettingsMuted,
                )
            }
        }

        actionMessage?.let {
            Spacer(Modifier.height(2.dp))
            Text(it, color = SettingsCyan, style = MaterialTheme.typography.bodySmall)
        }
    }
}
