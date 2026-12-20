package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import com.shadecode.student.core.ConnectivityState

private data class DesktopAppServices(
    val localLearningStore: FileLocalLearningStore,
    val credentialVault: ProtectedCredentialVault?,
)

fun main() = application {
    val dataDirectory = DesktopAppPaths.dataDirectory()
    val isWindows = System.getProperty("os.name").startsWith("Windows", ignoreCase = true)
    val services = DesktopAppServices(
        localLearningStore = FileLocalLearningStore(dataDirectory),
        credentialVault = if (isWindows) {
            ProtectedCredentialVault(dataDirectory, WindowsDpapiCredentialProtector())
        } else {
            null
        },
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
    Column(
        modifier = Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Shadecode Student", style = MaterialTheme.typography.headlineLarge)
        Text("Native Windows foundation")
        Text("Shared Kotlin domain: ready")
        Text("Connectivity adapter: " + ConnectivityState.UNKNOWN.name.lowercase())
        Text("Local storage service: " + services.localLearningStore.javaClass.simpleName)
        Text(
            if (services.credentialVault != null) {
                "Windows DPAPI credential vault: configured, sign-in not connected"
            } else {
                "Windows credential vault: unavailable on this operating system"
            }
        )
        Text("Sign-in, learner sync and lesson screens are not connected in this foundation build.")
    }
}
