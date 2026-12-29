package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

internal fun desktopNarrationTextForBlock(block: DesktopLessonBlock?): String =
    block?.let {
        listOfNotNull(
            it.title.takeIf(String::isNotBlank),
            it.content.takeIf(String::isNotBlank),
            it.formula?.takeIf(String::isNotBlank)?.let { formula -> "Formula: $formula" },
            it.exampleQuestion?.takeIf(String::isNotBlank)?.let { question -> "Example question: $question" },
            it.exampleAnswer?.takeIf(String::isNotBlank)?.let { answer -> "Worked answer: $answer" },
            it.steps.takeIf { steps -> steps.isNotEmpty() }?.joinToString(
                prefix = "Steps: ",
                separator = ". ",
            ),
            it.explanation?.takeIf(String::isNotBlank),
        ).joinToString("\n").take(12_000).trim()
    }.orEmpty()

@Composable
internal fun DesktopLessonNarrationControls(
    block: DesktopLessonBlock?,
    engine: DesktopNarrationEngine,
) {
    val capabilities = engine.capabilities()
    val defaultLanguages = capabilities.defaultVoicePackIdsByLanguage.keys.sorted()
    val languageTag = defaultLanguages.singleOrNull()
    val text = remember(block) { desktopNarrationTextForBlock(block) }
    val request = remember(text, languageTag) {
        languageTag?.takeIf { text.isNotBlank() }?.let { tag ->
            runCatching { DesktopNarrationRequest(text, tag) }.getOrNull()
        }
    }
    val canPlay = request != null && capabilities.supports(request)
    val scope = rememberCoroutineScope()
    val player = remember(engine) { DesktopNarrationAudioPlayer() }
    var playbackJob by remember(engine) { mutableStateOf<Job?>(null) }
    var playbackMessage by remember(engine) { mutableStateOf<String?>(null) }
    val playing = playbackJob?.isActive == true

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (playing) {
            OutlinedButton(
                onClick = {
                    playbackJob?.cancel()
                    playbackMessage = "Stopping narration…"
                },
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Stop narration") }
        } else {
            Button(
                onClick = {
                    val activeRequest = request ?: return@Button
                    playbackMessage = null
                    playbackJob = scope.launch {
                        try {
                            player.play(engine, activeRequest)
                            playbackMessage = "Narration finished."
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (failure: Exception) {
                            playbackMessage = "Narration could not play: " +
                                (failure.message ?: "audio output unavailable")
                        } finally {
                            playbackJob = null
                        }
                    }
                },
                enabled = canPlay,
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Listen to this section") }
        }
        if (!canPlay) {
            Text(
                when {
                    text.isBlank() -> "This section has no readable text."
                    defaultLanguages.isEmpty() -> "Narration is unavailable until an approved offline voice and default language are installed."
                    languageTag == null -> "Choose a narration language when multiple approved offline voices are installed."
                    else -> "No configured default voice supports $languageTag."
                },
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.secondary,
            )
        }
        playbackMessage?.let {
            Text(it, style = MaterialTheme.typography.labelSmall)
        }
    }
}
