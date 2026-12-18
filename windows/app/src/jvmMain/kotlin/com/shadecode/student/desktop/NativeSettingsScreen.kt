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
import androidx.compose.material3.OutlinedTextField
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
import com.shadecode.student.desktop.auth.DesktopAppConfig
import com.shadecode.student.desktop.auth.DesktopAuthSession
import com.shadecode.student.desktop.auth.DesktopLearnerProfile
import com.shadecode.student.desktop.auth.SupabaseLearningClient
import java.awt.Desktop

private val SettingsInk = Color(0xFFF4F7FC)
private val SettingsMuted = Color(0xFF9AAAC2)
private val SettingsCyan = Color(0xFF62D9F5)
private val SettingsPanel = Color(0xFF111B30)

@Composable
fun NativeSettingsScreen(
    accountEmail: String,
    accountId: String,
    session: DesktopAuthSession,
    config: DesktopAppConfig,
    syncMessage: String,
    onRefreshContent: () -> Unit,
) {
    var actionMessage by remember { mutableStateOf<String?>(null) }
    var profile by remember { mutableStateOf<DesktopLearnerProfile?>(null) }
    var displayName by remember { mutableStateOf("") }
    var studyLevel by remember { mutableStateOf("") }
    var subjectsText by remember { mutableStateOf("") }
    var profileBusy by remember { mutableStateOf(false) }
    val dataDirectory = remember { DesktopDatabase.defaultDataDirectory() }

    fun loadProfile() {
        if (profileBusy) return
        profileBusy = true
        actionMessage = "Loading your learner profile…"
        Thread({
            try {
                val loaded = SupabaseLearningClient(config, session).loadProfile()
                profile = loaded
                displayName = loaded.displayName
                studyLevel = loaded.studyLevel
                subjectsText = loaded.subjects.joinToString(", ")
                actionMessage = "Profile loaded from your Shadecode account."
            } catch (failure: Exception) {
                actionMessage = "Could not load profile: ${failure.message ?: "connection unavailable"}"
            } finally {
                profileBusy = false
            }
        }, "shadecode-profile-load").apply { isDaemon = true }.start()
    }

    fun saveProfile() {
        if (profileBusy) return
        profileBusy = true
        actionMessage = "Saving profile securely…"
        Thread({
            try {
                val saved = SupabaseLearningClient(config, session).updateProfile(
                    displayName,
                    studyLevel,
                    subjectsText.split(","),
                )
                profile = saved
                displayName = saved.displayName
                studyLevel = saved.studyLevel
                subjectsText = saved.subjects.joinToString(", ")
                actionMessage = "Profile saved to your account. Refresh learning content to apply subject changes."
            } catch (failure: Exception) {
                actionMessage = "Profile was not saved: ${failure.message ?: "connection unavailable"}"
            } finally {
                profileBusy = false
            }
        }, "shadecode-profile-save").apply { isDaemon = true }.start()
    }

    LaunchedEffect(accountId) { loadProfile() }

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(
            "Your account, learner profile, local data and connection controls.",
            color = SettingsMuted,
            style = MaterialTheme.typography.bodyLarge,
        )

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = SettingsPanel),
        ) {
            Column(Modifier.fillMaxWidth().padding(22.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("LEARNER PROFILE", color = SettingsCyan, style = MaterialTheme.typography.labelMedium)
                Text("Shape your study workspace", color = SettingsInk, style = MaterialTheme.typography.titleLarge)
                Text("These fields are saved to your signed-in Shadecode profile. Subject names should match the subjects assigned to your account.", color = SettingsMuted)
                OutlinedTextField(
                    value = displayName,
                    onValueChange = { displayName = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Display name") },
                    singleLine = true,
                    enabled = !profileBusy,
                )
                OutlinedTextField(
                    value = studyLevel,
                    onValueChange = { studyLevel = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Study level") },
                    singleLine = true,
                    enabled = !profileBusy,
                )
                OutlinedTextField(
                    value = subjectsText,
                    onValueChange = { subjectsText = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Subjects, separated by commas") },
                    minLines = 2,
                    enabled = !profileBusy,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(onClick = { saveProfile() }, enabled = !profileBusy && profile != null) { Text("Save profile") }
                    OutlinedButton(onClick = { loadProfile() }, enabled = !profileBusy) { Text("Reload") }
                }
                if (profile == null) Text("Profile details are unavailable until the account profile is loaded.", color = SettingsMuted)
                if (profile?.onboardingCompleted == false) Text("Your account has not completed onboarding. Some profile fields may need to be completed in the main onboarding flow.", color = SettingsMuted)
            }
        }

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
                Text("Downloaded lessons and saved work remain on this PC when the network is unavailable. Refresh checks the connected Shadecode learning service for updated content.", color = SettingsMuted)
                Button(onClick = {
                    actionMessage = "Content refresh started. The status beside your account will update when it finishes."
                    onRefreshContent()
                }) { Text("Refresh learning content") }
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
                Text("Account databases, downloaded exam papers and recoverable exam attempts are stored under this Windows user profile. Keep this folder private and include it in your own backups.", color = SettingsMuted)
                OutlinedButton(onClick = {
                    actionMessage = try {
                        if (!Desktop.isDesktopSupported()) "Opening folders is not supported on this system."
                        else {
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
                Text("Learning progress is written to local storage before sync is attempted. Exam Simulation keeps an unfinished attempt locally so it can be resumed after closing the app. Do not share this Windows account or its application-data folder with other learners.", color = SettingsMuted)
            }
        }

        actionMessage?.let {
            Spacer(Modifier.height(2.dp))
            Text(it, color = SettingsCyan, style = MaterialTheme.typography.bodySmall)
        }
    }
}
