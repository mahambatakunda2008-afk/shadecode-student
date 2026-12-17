package com.shadecode.student

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Shadecode-owned microphone capture and bundled ASR path. No Android speech
 * service is used. Captured PCM stays in memory and is discarded after use.
 */
@Composable
internal fun ShadecodeSpeechCapturePanel(session: NativeSession, onTranscript: (String, String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val modelRoot = remember(context) { File(context.filesDir, "speech/models") }
    val modelDirectory = remember(modelRoot) {
        File(modelRoot, "shadecode-omnilingual-en-shona")
    }
    val modelInstaller = remember(modelRoot) { ShadecodeSpeechModelPackInstaller(modelRoot) }
    val recognizer = remember(modelDirectory) {
        ShadecodeSherpaOmnilingualRecognizer(modelDirectory)
    }
    val remoteRecognizer = remember(session.accessToken) {
        ShadecodeGeminiRemoteRecognizer(session, NativeApi())
    }
    val service = remember(recognizer, remoteRecognizer) {
        ShadecodeSpeechRecognitionService(listOf(recognizer, remoteRecognizer)) {
            val manager = context.getSystemService(android.content.Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val network = manager.activeNetwork
            val capabilities = network?.let(manager::getNetworkCapabilities)
            capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true &&
                capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        }
    }
    var permissionGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    var recording by remember { mutableStateOf(false) }
    var processing by remember { mutableStateOf(false) }
    var onlineAudioConsent by remember { mutableStateOf(false) }
    var modelInstalled by remember { mutableStateOf(recognizer.isReady) }
    var modelDownloading by remember { mutableStateOf(false) }
    var modelDownloadBytes by remember { mutableStateOf(0L) }
    var modelDownloadTotal by remember { mutableStateOf(292_571_207L) }
    var status by remember {
        mutableStateOf(
            if (recognizer.isReady) "Shadecode offline speech model is ready."
            else "Offline model not installed. You can use online recognition only after explicitly allowing audio upload.",
        )
    }
    var transcript by remember { mutableStateOf("") }
    var recognitionEngine by remember { mutableStateOf("Shadecode Speech") }
    var captureJob by remember { mutableStateOf<Job?>(null) }
    val activeRecorder = remember { AtomicReference<AudioRecord?>(null) }
    val stopRequested = remember { AtomicBoolean(false) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        permissionGranted = granted
        status = if (granted) "Microphone ready." else "Microphone permission is required."
    }

    DisposableEffect(Unit) {
        onDispose {
            stopRequested.set(true)
            runCatching { activeRecorder.get()?.stop() }
            // The capture coroutine owns release() in its finally block.
            captureJob?.cancel()
        }
    }

    fun stopAndRecognize() {
        if (!recording) return
        recording = false
        processing = true
        stopRequested.set(true)
        runCatching { activeRecorder.get()?.stop() }
        status = "Preparing transcription…"
    }

    fun beginCapture() {
        if (!permissionGranted) {
            permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            return
        }
        if (!recognizer.isReady && !onlineAudioConsent) {
            status = "Install the offline model or explicitly allow online audio transcription."
            return
        }
        stopRequested.set(false)
        transcript = ""
        recording = true
        status = "Listening. Tap Stop when the speaker finishes."
        captureJob = scope.launch {
            try {
                val pcm = withContext(Dispatchers.IO) {
                val sampleRate = 16_000
                val minimum = AudioRecord.getMinBufferSize(
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                )
                require(minimum > 0) { "This device cannot open a 16 kHz microphone stream." }
                val recorder = AudioRecord(
                    MediaRecorder.AudioSource.MIC,
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    maxOf(minimum * 2, 8_192),
                )
                activeRecorder.set(recorder)
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(4_096)
                try {
                    check(recorder.state == AudioRecord.STATE_INITIALIZED) {
                        "The microphone could not be initialized."
                    }
                    recorder.startRecording()
                    val maximumBytes = 5 * 1024 * 1024 - 44
                    while (!stopRequested.get() && output.size() < maximumBytes) {
                        val count = recorder.read(buffer, 0, buffer.size)
                        if (count > 0) output.write(buffer, 0, count)
                        else if (count < 0 && !stopRequested.get()) error("Microphone capture stopped unexpectedly.")
                    }
                    output.toByteArray()
                } finally {
                    if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                        runCatching { recorder.stop() }
                    }
                    recorder.release()
                    activeRecorder.compareAndSet(recorder, null)
                }
            }
                recording = false
                processing = true
                val bytes = pcm
                if (bytes.isEmpty()) {
                    status = "No speech audio was captured."
                } else {
                    val outcome = service.recognize(
                        audio = ShadecodeSpeechAudioInput(bytes, 16_000),
                        request = ShadecodeSpeechRecognitionRequest(
                            preferredLanguages = listOf(
                                ShadecodeSpeechLanguage.SHONA,
                                ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
                            ),
                            requireOffline = !onlineAudioConsent,
                            allowOnlineEnhancement = onlineAudioConsent,
                            allowAudioUpload = onlineAudioConsent,
                        ),
                    )
                    when (outcome) {
                        is ShadecodeSpeechRecognitionOutcome.Success -> {
                            transcript = outcome.result.transcript.verbatimText
                            recognitionEngine = if (outcome.result.runtime == ShadecodeSpeechRecognitionRuntime.REMOTE) {
                                "Gemini online ASR (audio upload consented)"
                            } else {
                                "Shadecode Speech Sherpa-ONNX (offline)"
                            }
                            status = if (transcript.isBlank()) "No speech detected." else {
                                val mode = if (outcome.result.runtime == ShadecodeSpeechRecognitionRuntime.REMOTE) {
                                    "Recognized by the consented online provider"
                                } else {
                                    "Recognized locally"
                                }
                                "$mode. Original wording preserved."
                            }
                        }
                        is ShadecodeSpeechRecognitionOutcome.Failure -> {
                            status = when (val reason = outcome.reason) {
                                is ShadecodeSpeechRecognitionFailure.ModelNotInstalled ->
                                    "Speech model file missing: ${reason.requiredFile}"
                                ShadecodeSpeechRecognitionFailure.OfflineEngineUnavailable ->
                                    "The offline speech engine is unavailable."
                                ShadecodeSpeechRecognitionFailure.NoSpeechDetected ->
                                    "No speech detected. Try a clearer or longer recording."
                                ShadecodeSpeechRecognitionFailure.NetworkUnavailable ->
                                    "No validated internet connection. The recording was not uploaded."
                                ShadecodeSpeechRecognitionFailure.OnlineRecognitionNotPermitted ->
                                    "Online recognition is not enabled. Allow audio upload or install the offline model."
                                ShadecodeSpeechRecognitionFailure.DataUploadNotPermitted ->
                                    "Audio upload was not permitted. The recording stayed on this device."
                                else -> "Speech recognition could not complete. Check the installed model pack or online service."
                            }
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                recording = false
                status = error.message ?: "Speech capture failed."
            } finally {
                recording = false
                processing = false
                onlineAudioConsent = false
            }
        }
    }

    Card(
        colors = CardDefaults.cardColors(containerColor = ShadeSurface),
        shape = MaterialTheme.shapes.large,
    ) {
        Column(
            Modifier.fillMaxWidth().padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Shadecode Speech", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                "App-owned recording for Shona and Zimbabwean English. Local recognition is preferred; cloud transcription is used only with the separate consent above.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodySmall,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = { if (recording) stopAndRecognize() else beginCapture() },
                    enabled = !processing && (recording || recognizer.isReady || onlineAudioConsent),
                    modifier = Modifier.weight(1f),
                ) {
                    Text(if (recording) "Stop and transcribe" else "Record speech")
                }
                OutlinedButton(
                    onClick = { transcript = ""; status = "Transcript cleared." },
                    enabled = transcript.isNotBlank() && !recording && !processing,
                ) { Text("Clear") }
            }
            Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                Checkbox(
                    checked = onlineAudioConsent,
                    onCheckedChange = { onlineAudioConsent = it },
                    enabled = !recording && !processing,
                )
                Text(
                    "I have permission to share this recording and allow it to be sent to Google Gemini if offline recognition is unavailable. Google processes it under its API terms; Shadecode does not save the audio.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (processing) {
                Text("Running speech recognition…", color = MaterialTheme.colorScheme.primary)
            }
            if (!modelInstalled) {
                Text(
                    "Optional offline model: about 293 MB to download and about 350 MB installed. Allow roughly 650 MB free during installation; Wi-Fi is recommended.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
                OutlinedButton(
                    onClick = {
                        if (modelDownloading) return@OutlinedButton
                        modelDownloading = true
                        modelDownloadBytes = 0L
                        status = "Downloading the verified offline speech model…"
                        scope.launch {
                            try {
                                when (val result = modelInstaller.install(
                                    ShadecodeSpeechModelCatalog.omnilingualShonaEnglish,
                                ) { downloaded, total ->
                                    scope.launch(Dispatchers.Main) {
                                        modelDownloadBytes = downloaded
                                        modelDownloadTotal = total
                                    }
                                }) {
                                    is ShadecodeSpeechModelInstallResult.Installed -> {
                                        modelInstalled = recognizer.isReady
                                        status = if (modelInstalled) {
                                            "Offline speech model installed and verified."
                                        } else {
                                            "Model files were installed but the recognizer is not ready."
                                        }
                                    }
                                    is ShadecodeSpeechModelInstallResult.Failed -> status = result.safeMessage
                                }
                            } catch (cancelled: CancellationException) {
                                throw cancelled
                            } catch (error: Exception) {
                                status = error.message ?: "Model download was interrupted."
                            } finally {
                                modelDownloading = false
                            }
                        }
                    },
                    enabled = !modelDownloading,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (modelDownloading) "Downloading model…" else "Download offline model · 293 MB")
                }
                if (modelDownloading) {
                    LinearProgressIndicator(
                        progress = {
                            if (modelDownloadTotal > 0L) {
                                (modelDownloadBytes.toFloat() / modelDownloadTotal.toFloat()).coerceIn(0f, 1f)
                            } else 0f
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        "${modelDownloadBytes / (1024 * 1024)} MB / ${modelDownloadTotal / (1024 * 1024)} MB",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Text(status, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelMedium)
            Column(
                Modifier.fillMaxWidth().background(
                    MaterialTheme.colorScheme.surfaceVariant,
                    RoundedCornerShape(14.dp),
                ).padding(14.dp),
            ) {
                Text(
                    transcript.ifBlank { "Recognized speech will appear here." },
                    style = MaterialTheme.typography.bodyLarge,
                )
            }
            OutlinedButton(
                onClick = { onTranscript(transcript, recognitionEngine) },
                enabled = transcript.isNotBlank() && !recording && !processing,
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Save transcript") }
        }
    }
}
