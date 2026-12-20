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

fun main() = application {
    Window(onCloseRequest = ::exitApplication, title = "Shadecode Student") {
        MaterialTheme { Surface(modifier = Modifier.fillMaxSize()) { DesktopFoundationScreen() } }
    }
}

@Composable
private fun DesktopFoundationScreen() {
    Column(
        modifier = Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Shadecode Student", style = MaterialTheme.typography.headlineLarge)
        Text("Native Windows foundation")
        Text("Shared Kotlin domain: ready")
        Text("Connectivity adapter: " + ConnectivityState.UNKNOWN.name.lowercase())
        Text("Sign-in, learner sync and offline storage are not connected in this foundation build.")
    }
}
