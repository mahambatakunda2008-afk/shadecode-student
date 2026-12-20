package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import com.shadecode.student.core.ConnectivityState
import com.shadecode.student.core.LearnerSessionState
import com.shadecode.student.core.SessionUnavailableReason
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class DesktopAppServices(
    val localLearningStore: FileLocalLearningStore,
    val credentialVault: ProtectedCredentialVault?,
    val sessionProvider: SupabaseDesktopSessionProvider?,
)

fun main() = application {
    val dataDirectory = DesktopAppPaths.dataDirectory()
    val isWindows = System.getProperty("os.name").startsWith("Windows", ignoreCase = true)
    val credentialVault = if (isWindows) {
        ProtectedCredentialVault(dataDirectory, WindowsDpapiCredentialProtector())
    } else {
        null
    }
    val sessionProvider = credentialVault?.let { vault ->
        runCatching {
            SupabaseDesktopSessionProvider(JdkSupabaseAuthClient.fromEnvironment(), vault)
        }.getOrNull()
    }
    val services = DesktopAppServices(
        localLearningStore = FileLocalLearningStore(dataDirectory),
        credentialVault = credentialVault,
        sessionProvider = sessionProvider,
    )
    Window(onCloseRequest = ::exitApplication, title = "Shadecode Student") {
        MaterialTheme {
            Surface(modifier = Modifier.fillMaxSize()) {
                DesktopFoundationScreen(services)
            }
        }
    }
}

@Composable
private fun DesktopFoundationScreen(services: DesktopAppServices) {
    val provider = services.sessionProvider
    var sessionState by remember(provider) {
        mutableStateOf<LearnerSessionState>(
            if (provider == null) {
                LearnerSessionState.Unavailable(SessionUnavailableReason.CONFIGURATION)
            } else {
                LearnerSessionState.Restoring
            },
        )
    }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(provider) {
        if (provider != null) {
            sessionState = withContext(Dispatchers.IO) { provider.currentState() }
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Shadecode Student", style = MaterialTheme.typography.headlineLarge)
        Text("Study smarter. Live sharper.", style = MaterialTheme.typography.titleMedium)
        Text("Shared Kotlin domain: ready")
        Text("Connectivity adapter: " + ConnectivityState.UNKNOWN.name.lowercase())
        Text("Local learning storage: " + services.localLearningStore.javaClass.simpleName)

        when (val state = sessionState) {
            LearnerSessionState.Restoring -> {
                CircularProgressIndicator()
                Text("Restoring your learner session…")
            }
            LearnerSessionState.SignedOut,
            is LearnerSessionState.Unavailable -> {
                Text("Sign in to your learning space", style = MaterialTheme.typography.titleLarge)
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it; message = null },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("Email") },
                    enabled = !busy && provider != null,
                )
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it; message = null },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    label = { Text("Password") },
                    enabled = !busy && provider != null,
                )
                if (state is LearnerSessionState.Unavailable) {
                    Text(unavailableMessage(state.reason), color = MaterialTheme.colorScheme.error)
                }
                message?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Button(
                    onClick = {
                        val activeProvider = provider ?: return@Button
                        if (email.isBlank() || password.isBlank()) {
                            message = "Enter your email and password."
                        } else {
                            busy = true
                            message = null
                            scope.launch {
                                sessionState = withContext(Dispatchers.IO) {
                                    activeProvider.signIn(email.trim(), password)
                                }
                                password = ""
                                busy = false
                            }
                        }
                    },
                    enabled = !busy && provider != null,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    if (busy) CircularProgressIndicator()
                    else Text("Sign in")
                }
                if (provider == null) {
                    Text(
                        "This build has no valid public Supabase configuration or Windows credential vault. " +
                            "Build with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            }
            is LearnerSessionState.SignedIn -> {
                Text("Welcome, ${state.learner.displayName}", style = MaterialTheme.typography.headlineSmall)
                Text("Your account is authenticated. Lesson and progress screens are the next integration step.")
                Button(
                    onClick = {
                        val activeProvider = provider ?: return@Button
                        busy = true
                        scope.launch {
                            val signedOut = runCatching {
                                withContext(Dispatchers.IO) { activeProvider.signOut() }
                            }.isSuccess
                            sessionState = if (signedOut) {
                                LearnerSessionState.SignedOut
                            } else {
                                LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
                            }
                            message = if (signedOut) {
                                null
                            } else {
                                "The saved sign-in could not be securely cleared. Please retry before closing the app."
                            }
                            password = ""
                            busy = false
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    if (busy) CircularProgressIndicator() else Text("Sign out")
                }
            }
        }

        Spacer(Modifier.height(4.dp))
        Text(
            if (services.credentialVault != null) {
                "Windows credential storage: current-user DPAPI"
            } else {
                "Secure Windows credential storage is unavailable on this operating system"
            },
            style = MaterialTheme.typography.bodySmall,
        )
    }
}

private fun unavailableMessage(reason: SessionUnavailableReason): String = when (reason) {
    SessionUnavailableReason.NETWORK -> "Could not reach the sign-in service. Check your connection and retry."
    SessionUnavailableReason.CONFIGURATION -> "The app is missing its public Supabase configuration."
    SessionUnavailableReason.EXPIRED -> "Your saved session has expired. Please sign in again."
    SessionUnavailableReason.INVALID_CREDENTIALS -> "The email or password is incorrect."
    SessionUnavailableReason.UNKNOWN -> "Sign-in is temporarily unavailable. Please try again."
}
