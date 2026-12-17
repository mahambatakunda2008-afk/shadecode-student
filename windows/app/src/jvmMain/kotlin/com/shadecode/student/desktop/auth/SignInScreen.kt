package com.shadecode.student.desktop.auth

import androidx.compose.foundation.background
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

private val SignInInk = Color(0xFF0A1020)
private val SignInPanel = Color(0xFF111B30)
private val SignInCyan = Color(0xFF62D9F5)
private val SignInMuted = Color(0xFF9AAAC2)

@Composable
fun SignInScreen(
    initialConfig: DesktopAppConfig,
    busy: Boolean,
    error: String?,
    onSaveConfig: (DesktopAppConfig) -> Unit,
    onSignIn: (String, CharArray) -> Unit,
) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var projectUrl by remember { mutableStateOf(initialConfig.supabaseUrl) }
    var anonKey by remember { mutableStateOf(initialConfig.supabaseAnonKey) }
    var showConfiguration by remember { mutableStateOf(!initialConfig.isConfigured) }
    Surface(Modifier.fillMaxSize(), color = SignInInk) {
        Row(
            Modifier.fillMaxSize().background(
                Brush.linearGradient(listOf(SignInInk, Color(0xFF101B35), Color(0xFF171A3A))),
            ),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                Modifier.width(520.dp).background(SignInPanel, RoundedCornerShape(28.dp))
                    .then(Modifier),
                horizontalAlignment = Alignment.Start,
            ) {
                Column(Modifier.fillMaxWidth().background(SignInPanel, RoundedCornerShape(28.dp))) {
                    Column(Modifier.fillMaxWidth().padding(34.dp)) {
                        Text("SHADECODE  /  STUDENT", color = SignInCyan, style = MaterialTheme.typography.labelLarge)
                        Spacer(Modifier.height(18.dp))
                        Text("Your learning space.", color = Color.White, style = MaterialTheme.typography.headlineMedium)
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "Sign in to connect your account. Your lessons and progress are stored locally first.",
                            color = SignInMuted,
                        )
                        Spacer(Modifier.height(28.dp))
                        if (showConfiguration) {
                            Text("Connect the Shadecode service", color = Color.White, style = MaterialTheme.typography.titleMedium)
                            Spacer(Modifier.height(12.dp))
                            OutlinedTextField(
                                value = projectUrl, onValueChange = { projectUrl = it },
                                modifier = Modifier.fillMaxWidth(), singleLine = true,
                                label = { Text("Supabase project URL") },
                                placeholder = { Text("https://your-project.supabase.co") },
                            )
                            Spacer(Modifier.height(10.dp))
                            OutlinedTextField(
                                value = anonKey, onValueChange = { anonKey = it },
                                modifier = Modifier.fillMaxWidth(), singleLine = true,
                                label = { Text("Supabase public anon key") },
                            )
                            Spacer(Modifier.height(8.dp))
                            Text("This is public client configuration, not a service-role key.", color = SignInMuted, style = MaterialTheme.typography.bodySmall)
                            Spacer(Modifier.height(16.dp))
                            Button(
                                onClick = { onSaveConfig(DesktopAppConfig(projectUrl, anonKey)); showConfiguration = false },
                                enabled = !busy && projectUrl.startsWith("https://") && anonKey.isNotBlank(),
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text("Save connection") }
                        } else {
                            OutlinedTextField(
                                value = email, onValueChange = { email = it },
                                modifier = Modifier.fillMaxWidth(), singleLine = true,
                                label = { Text("Email address") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                            )
                            Spacer(Modifier.height(12.dp))
                            OutlinedTextField(
                                value = password, onValueChange = { password = it },
                                modifier = Modifier.fillMaxWidth(), singleLine = true,
                                label = { Text("Password") },
                                visualTransformation = PasswordVisualTransformation(),
                            )
                            Spacer(Modifier.height(18.dp))
                            Button(
                                onClick = {
                                    val secret = password.toCharArray()
                                    password = ""
                                    onSignIn(email.trim(), secret)
                                },
                                enabled = !busy && email.isNotBlank() && password.isNotEmpty(),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                if (busy) CircularProgressIndicator()
                                else Text("Sign in securely")
                            }
                            TextButton(onClick = { showConfiguration = true }) {
                                Text("Change service connection")
                            }
                        }
                        if (error != null) {
                            Spacer(Modifier.height(12.dp))
                            Text(error, color = Color(0xFFFF9C9C), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
}
