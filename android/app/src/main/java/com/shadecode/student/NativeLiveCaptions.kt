package com.shadecode.student

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat

internal fun appendNativeCaption(existing: String, next: String): String {
    val current = existing.trim()
    val phrase = next.trim().replace(Regex("\\s+"), " ")
    if (phrase.isBlank()) return current
    if (current.isBlank()) return phrase
    if (current.endsWith(phrase, ignoreCase = true)) return current
    val currentWords = current.split(Regex("\\s+"))
    val nextWords = phrase.split(Regex("\\s+"))
    val overlap = minOf(currentWords.size, nextWords.size)
    for (count in overlap downTo 1) {
        val left = currentWords.takeLast(count).joinToString(" ")
        val right = nextWords.take(count).joinToString(" ")
        if (left.equals(right, ignoreCase = true)) {
            return (currentWords + nextWords.drop(count)).joinToString(" ")
        }
    }
    return "$current $phrase"
}

private fun onDeviceSpeechAvailable(context: Context): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

@Composable
internal fun NativeLiveCaptionsPanel(onSaveCaptions: (String) -> Unit) {
    val context = LocalContext.current
    val handler = remember { Handler(Looper.getMainLooper()) }
    var languageTag by remember { mutableStateOf("en-GB") }
    var transcript by remember { mutableStateOf("") }
    var partial by remember { mutableStateOf("") }
    var status by remember {
        mutableStateOf(
            if (onDeviceSpeechAvailable(context)) "Ready. Captions stay on this device."
            else "Requires Android 12+ and an installed offline speech model. This device does not currently expose one."
        )
    }
    var listening by remember { mutableStateOf(false) }
    var permissionGranted by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
    }

    val recognizer = remember(context) {
        if (onDeviceSpeechAvailable(context)) {
            runCatching { SpeechRecognizer.createOnDeviceSpeechRecognizer(context) }.getOrNull()
        } else null
    }

    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        permissionGranted = granted
        status = if (granted) "Microphone ready. Start captions when the teacher begins." else "Microphone permission is needed for live captions."
    }

    DisposableEffect(recognizer) {
        if (recognizer != null) {
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    status = "Listening on this device…"
                }

                override fun onBeginningOfSpeech() {
                    status = "Capturing speech…"
                }

                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() {
                    status = "Processing the last phrase locally…"
                }

                override fun onError(error: Int) {
                    partial = ""
                    if (!listening) return
                    when (error) {
                        SpeechRecognizer.ERROR_NO_MATCH,
                        SpeechRecognizer.ERROR_SPEECH_TIMEOUT,
                        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> {
                            status = "Listening…"
                            handler.postDelayed({
                                if (listening) runCatching { recognizer.startListening(captionIntent(context, languageTag)) }
                            }, 350)
                        }
                        else -> {
                            listening = false
                            status = speechErrorMessage(error)
                        }
                    }
                }

                override fun onResults(results: Bundle?) {
                    val phrase = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    if (phrase.isNotBlank()) transcript = appendNativeCaption(transcript, phrase)
                    partial = ""
                    if (listening) {
                        status = "Listening on this device…"
                        handler.postDelayed({
                            if (listening) runCatching { recognizer.startListening(captionIntent(context, languageTag)) }
                        }, 250)
                    }
                }

                override fun onPartialResults(results: Bundle?) {
                    partial = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                }

                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
        }
        onDispose {
            listening = false
            handler.removeCallbacksAndMessages(null)
            recognizer?.cancel()
            recognizer?.destroy()
        }
    }

    fun startCaptions() {
        if (recognizer == null) {
            status = "This device does not expose an on-device speech model. No cloud fallback is used."
            return
        }
        if (!permissionGranted) {
            permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            return
        }
        listening = true
        partial = ""
        status = "Starting local speech recognition…"
        runCatching { recognizer.startListening(captionIntent(context, languageTag)) }
            .onFailure {
                listening = false
                status = "Could not start the on-device recognizer. Check its language model availability."
            }
    }

    fun stopCaptions() {
        listening = false
        partial = ""
        handler.removeCallbacksAndMessages(null)
        recognizer?.stopListening()
        status = "Paused. Captions remain on this screen until you clear or leave."
    }

    Card(
        colors = CardDefaults.cardColors(containerColor = ShadeSurface),
        shape = MaterialTheme.shapes.large,
    ) {
        Column(
            Modifier.fillMaxWidth().padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Live classroom captions", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                "Turn the teacher's speech into live text. This uses Android's on-device recognizer only, requires Android 12+ with a supported offline language model, and never falls back to cloud transcription. It does not keep recording in the background.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodySmall,
            )
            OutlinedTextField(
                value = languageTag,
                onValueChange = { languageTag = it.trim().take(24) },
                label = { Text("Recognition language tag") },
                supportingText = { Text("Example: en-GB. The device must have that offline model installed.") },
                singleLine = true,
                enabled = !listening,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = { if (listening) stopCaptions() else startCaptions() },
                    enabled = recognizer != null,
                    modifier = Modifier.weight(1f),
                ) { Text(if (listening) "Stop captions" else if (recognizer == null) "Unavailable" else if (permissionGranted) "Start captions" else "Allow microphone") }
                OutlinedButton(
                    onClick = { transcript = ""; partial = ""; status = "Captions cleared." },
                    enabled = transcript.isNotBlank() || partial.isNotBlank(),
                ) { Text("Clear") }
            }
            OutlinedButton(
                onClick = {
                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText("Shadecode live captions", transcript))
                    status = "Captions copied."
                },
                enabled = transcript.isNotBlank(),
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Copy captions") }
            Button(
                onClick = { onSaveCaptions(transcript) },
                enabled = transcript.isNotBlank() && !listening,
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Save captions on this device") }
            Text(status, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelMedium)
            Column(
                Modifier.fillMaxWidth()
                    .heightIn(min = 110.dp, max = 260.dp)
                    .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(14.dp))
                    .verticalScroll(rememberScrollState())
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    transcript.ifBlank { "Your captions will appear here as the lesson is spoken." },
                    style = MaterialTheme.typography.bodyLarge,
                    color = if (transcript.isBlank()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                )
                if (partial.isNotBlank()) {
                    Text(partial, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
}

private fun captionIntent(context: Context, languageTag: String): Intent =
    Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag.ifBlank { "en-GB" })
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
    }

private fun speechErrorMessage(error: Int): String = when (error) {
    SpeechRecognizer.ERROR_AUDIO -> "The microphone audio could not be processed."
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is missing."
    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> "That offline language is not supported by this recognizer."
    SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "Download or enable the selected offline language model in Android settings."
    SpeechRecognizer.ERROR_NETWORK,
    SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "The on-device recognizer reported a network issue. Cloud recognition is not enabled."
    SpeechRecognizer.ERROR_SERVER -> "The on-device speech service stopped unexpectedly."
    else -> "Speech recognition stopped (error $error). Try again."
}
