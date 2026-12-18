package com.shadecode.student

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal data class ShadecodeWavPcm(
    val sampleRateHz: Int,
    val channels: Int,
    val samples: ShortArray,
)

internal fun decodeShadecodeSpeechWav(wav: ByteArray): ShadecodeWavPcm {
    require(wav.size >= 44) { "The speech audio file is incomplete." }
    val buffer = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN)
    fun tag(offset: Int) = String(wav, offset, 4, Charsets.US_ASCII)
    require(tag(0) == "RIFF" && tag(8) == "WAVE") { "The speech provider returned an invalid WAV file." }
    var offset = 12
    var format = -1
    var channels = 0
    var sampleRate = 0
    var bitsPerSample = 0
    var dataOffset = -1
    var dataLength = 0
    while (offset + 8 <= wav.size) {
        val chunkTag = tag(offset)
        val chunkSize = buffer.getInt(offset + 4).toLong() and 0xffff_ffffL
        val start = offset + 8
        require(chunkSize <= Int.MAX_VALUE && start.toLong() + chunkSize <= wav.size) {
            "The speech audio contains an invalid WAV chunk."
        }
        when (chunkTag) {
            "fmt " -> {
                require(chunkSize >= 16) { "The speech audio format is incomplete." }
                format = buffer.getShort(start).toInt() and 0xffff
                channels = buffer.getShort(start + 2).toInt() and 0xffff
                sampleRate = buffer.getInt(start + 4)
                bitsPerSample = buffer.getShort(start + 14).toInt() and 0xffff
            }
            "data" -> {
                dataOffset = start
                dataLength = chunkSize.toInt()
            }
        }
        offset = start + chunkSize.toInt() + (chunkSize.toInt() and 1)
    }
    require(format == 1 && channels == 1 && bitsPerSample == 16 &&
        sampleRate in 8_000..48_000 && dataOffset >= 0 && dataLength > 0 && dataLength % 2 == 0
    ) { "Only mono PCM16 speech audio is supported." }
    val samples = ShortArray(dataLength / 2)
    val pcm = ByteBuffer.wrap(wav, dataOffset, dataLength).order(ByteOrder.LITTLE_ENDIAN)
    for (index in samples.indices) samples[index] = pcm.getShort()
    return ShadecodeWavPcm(sampleRate, channels, samples)
}

internal fun splitShadecodeNeuralSpeechText(text: String, maxChunkLength: Int = 2_800): List<String> {
    val limit = maxChunkLength.coerceIn(500, 3_000)
    val sentences = text.replace(Regex("[\\t\\r]+"), " ")
        .split(Regex("(?<=[.!?;:])\\s+|\\n+"))
        .map { it.trim() }
        .filter { it.isNotBlank() }
    val chunks = mutableListOf<String>()
    var current = StringBuilder()
    for (sentence in sentences) {
        val words = sentence.split(Regex("\\s+"))
        for (word in words) {
            val pieces = if (word.length > limit) word.chunked(limit) else listOf(word)
            for (piece in pieces) {
                if (current.isNotEmpty() && current.length + 1 + piece.length > limit) {
                    chunks += current.toString()
                    current = StringBuilder()
                }
                if (current.isNotEmpty()) current.append(' ')
                current.append(piece)
            }
        }
    }
    if (current.isNotEmpty()) chunks += current.toString()
    return chunks
}

/** App-owned AudioTrack playback. It never invokes Android's TextToSpeech service. */
internal class ShadecodeSpeechAudioPlayer {
    @Volatile private var activeTrack: AudioTrack? = null

    suspend fun playWav(wav: ByteArray) = withContext(Dispatchers.IO) {
        val pcm = decodeShadecodeSpeechWav(wav)
        val minimum = AudioTrack.getMinBufferSize(
            pcm.sampleRateHz,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        check(minimum > 0) { "Audio output is unavailable on this device." }
        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build(),
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(pcm.sampleRateHz)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build(),
            )
            .setBufferSizeInBytes(maxOf(minimum, 8_192))
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
        activeTrack = track
        try {
            track.play()
            var offset = 0
            while (offset < pcm.samples.size) {
                currentCoroutineContext().ensureActive()
                val written = track.write(
                    pcm.samples,
                    offset,
                    minOf(4_096, pcm.samples.size - offset),
                    AudioTrack.WRITE_BLOCKING,
                )
                check(written > 0) { "Speech playback stopped unexpectedly." }
                offset += written
            }
            while (track.playbackHeadPosition.toLong() < pcm.samples.size.toLong()) {
                currentCoroutineContext().ensureActive()
                delay(12)
            }
        } finally {
            if (activeTrack === track) activeTrack = null
            runCatching { track.pause() }
            runCatching { track.flush() }
            runCatching { track.stop() }
            track.release()
        }
    }

    fun stop() {
        val track = activeTrack ?: return
        runCatching { track.pause() }
        runCatching { track.flush() }
        runCatching { track.stop() }
    }
}

/**
 * Reusable online neural voice controls. Any Student module can embed this
 * composable and pass the text it wants spoken. Cloud processing is opt-in
 * for each screen instance and playback remains app-owned.
 */
@Composable
internal fun ShadecodeSpeechSynthesisControls(
    text: String,
    session: NativeSession,
    api: NativeApi,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    var textConsent by remember { mutableStateOf(false) }
    var speaking by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Offline English baseline or optional online neural voice. Online text is sent only after consent.") }
    var speechJob by remember { mutableStateOf<Job?>(null) }
    var selectedLanguage by remember { mutableStateOf(ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE) }
    var languageMenuOpen by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val modelRoot = remember { File(context.filesDir, "speech/models") }
    val player = remember { ShadecodeSpeechAudioPlayer() }
    val voiceManager = remember(modelRoot) { ShadecodeSpeechVoicePackManager(modelRoot) }
    var voiceSnapshot by remember { mutableStateOf(voiceManager.snapshot()) }
    LaunchedEffect(voiceManager) {
        voiceSnapshot = voiceManager.recoverAndRefresh()
    }
    val availableOfflinePacks = remember(selectedLanguage) {
        ShadecodeSpeechVoiceCatalog.availableFor(selectedLanguage)
    }
    val selectedOfflinePack = availableOfflinePacks.firstOrNull()
    val voiceAvailability = voiceSnapshot.availabilityFor(selectedLanguage)
    // The built-in baseline is English-only. Reviewed local-language engines are leased
    // from the lifecycle coordinator for each playback so removal cannot race model use.
    val offlinePlayer = remember(selectedLanguage) {
        if (selectedLanguage == ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE) NativeOfflineSpeechPlayer() else null
    }
    val hasOfflineVoice = if (selectedLanguage == ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE) {
        offlinePlayer != null
    } else {
        selectedOfflinePack != null && voiceAvailability == ShadecodeSpeechVoiceAvailability.INSTALLED
    }
    val currentSpeechJob = rememberUpdatedState(speechJob)
    val selectedVoiceRoute = ShadecodeSpeechVoicePolicy.route(
        selectedLanguage,
        preferOnline = false,
        hasApprovedOfflineVoice = hasOfflineVoice,
    )
    val languageSupported = selectedVoiceRoute != ShadecodeSpeechVoiceRoute.UNSUPPORTED_LANGUAGE

    DisposableEffect(player, offlinePlayer) {
        onDispose {
            player.stop()
            offlinePlayer?.close()
            currentSpeechJob.value?.cancel()
        }
    }

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { languageMenuOpen = true }, enabled = !speaking) {
                Text("Language: ${ShadecodeSpeechVoicePolicy.displayName(selectedLanguage)}")
            }
            Box {
                DropdownMenu(
                    expanded = languageMenuOpen,
                    onDismissRequest = { languageMenuOpen = false },
                ) {
                    ShadecodeSpeechLanguage.values().forEach { language ->
                        DropdownMenuItem(
                            text = { Text(ShadecodeSpeechVoicePolicy.displayName(language)) },
                            onClick = {
                                selectedLanguage = language
                                languageMenuOpen = false
                                textConsent = false
                                status = if (language == ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE) {
                                    "English voice options are available."
                                } else {
                                    when (voiceSnapshot.availabilityFor(language)) {
                                        ShadecodeSpeechVoiceAvailability.INSTALLED ->
                                            "A reviewed offline ${ShadecodeSpeechVoicePolicy.displayName(language)} voice is installed."
                                        ShadecodeSpeechVoiceAvailability.APPROVED_NOT_INSTALLED ->
                                            "A reviewed voice pack exists but is not installed. Pack installation is not enabled in this build."
                                        ShadecodeSpeechVoiceAvailability.NOT_APPROVED ->
                                            "No verified ${ShadecodeSpeechVoicePolicy.displayName(language)} voice is available yet. No English voice will be substituted."
                                    }
                                }
                            },
                        )
                    }
                }
            }
            TextButton(
                onClick = {
                    scope.launch { voiceSnapshot = voiceManager.recoverAndRefresh() }
                },
                enabled = !speaking,
            ) { Text("Refresh voices") }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(
                checked = textConsent,
                onCheckedChange = { textConsent = it },
                enabled = !speaking && selectedLanguage == ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE,
            )
            Text(
                "Allow this English text to be sent to Google for neural speech generation.",
                style = MaterialTheme.typography.bodySmall,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                enabled = languageSupported && hasOfflineVoice && text.isNotBlank() && !speaking,
                onClick = {
                    speechJob = scope.launch {
                        speaking = true
                        status = if (selectedLanguage == ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE) {
                            "Preparing the built-in English baseline voice…"
                        } else {
                            "Preparing the installed ${ShadecodeSpeechVoicePolicy.displayName(selectedLanguage)} voice…"
                        }
                        try {
                            val preparation = prepareShadecodeSpeechSynthesis(
                                originalText = text,
                                language = selectedLanguage,
                            )
                            val chunks = preparation.chunks
                            if (selectedLanguage == ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE) {
                                requireNotNull(offlinePlayer) {
                                    "The built-in English voice is unavailable."
                                }.speak(chunks)
                            } else {
                                val packId = requireNotNull(selectedOfflinePack).packId
                                val completed = ShadecodeSpeechVoicePackLifecycle(modelRoot).withInstalledVoice(packId) { engine ->
                                    // The lifecycle coordinator owns and closes the engine after
                                    // the playback lease ends. The player only owns its AudioTrack.
                                    NativeOfflineSpeechPlayer(engine).speak(chunks)
                                    true
                                }
                                check(completed == true) {
                                    "The reviewed offline voice is no longer installed. Refresh the voice list and try again."
                                }
                            }
                            status = "Finished with the offline ${ShadecodeSpeechVoicePolicy.displayName(selectedLanguage)} voice."
                        } catch (cancelled: CancellationException) {
                            status = "Playback stopped."
                            throw cancelled
                        } catch (error: Throwable) {
                            status = error.message?.take(140) ?: "Offline voice is unavailable."
                        } finally {
                            speaking = false
                            speechJob = null
                        }
                    }
                },
            ) { Text(if (selectedLanguage == ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE) "Offline English" else "Offline ${ShadecodeSpeechVoicePolicy.displayName(selectedLanguage)}") }
            Button(
                enabled = selectedLanguage == ShadecodeSpeechLanguage.ENGLISH_ZIMBABWE && textConsent && text.isNotBlank() && text.length <= 30_000 && !speaking,
                onClick = {
                    speechJob = scope.launch {
                        speaking = true
                        status = "Generating speech…"
                        try {
                            val segments = splitShadecodeNeuralSpeechText(text)
                            segments.forEachIndexed { index, segment ->
                                status = if (segments.size == 1) "Generating speech…" else "Generating section ${index + 1} of ${segments.size}…"
                                val wav = withContext(Dispatchers.IO) {
                                    api.synthesizeSpeechOnline(session, segment, textConsent)
                                }
                                status = if (segments.size == 1) "Playing generated speech…" else "Playing section ${index + 1} of ${segments.size}…"
                                player.playWav(wav)
                            }
                            status = "Finished."
                        } catch (cancelled: CancellationException) {
                            status = "Playback stopped."
                            throw cancelled
                        } catch (error: Throwable) {
                            status = error.message?.take(140) ?: "Speech generation failed."
                        } finally {
                            speaking = false
                            speechJob = null
                        }
                    }
                },
            ) { Text("Speak") }
            OutlinedButton(
                enabled = speaking,
                onClick = {
                    player.stop()
                    offlinePlayer?.stop()
                    speechJob?.cancel()
                    speechJob = null
                    speaking = false
                    status = "Playback stopped."
                },
            ) { Text("Stop") }
        }
        if (voiceAvailability == ShadecodeSpeechVoiceAvailability.APPROVED_NOT_INSTALLED) {
            Text(
                "A reviewed voice pack exists, but its model files are not installed. Installation is not enabled in this build yet.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (!languageSupported) {
            Text(
                "A verified voice for this language is not available in this build. The original text is preserved; choose English only when the text is actually English.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
            )
        }
        Text(status, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (text.length > 30_000) {
            Text("This text is too long for one speech session. Split it into shorter sections.", style = MaterialTheme.typography.labelSmall)
        }
    }
}
