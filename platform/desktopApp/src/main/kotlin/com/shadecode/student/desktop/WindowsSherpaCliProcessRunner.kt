package com.shadecode.student.desktop

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit

internal data class DesktopNarrationProcessRequest(
    val executable: Path,
    val runtimeDirectory: Path,
    val modelPath: Path,
    val tokensPath: Path,
    val lexiconPath: Path,
    val outputWavPath: Path,
    val text: String,
    val speakerId: Int,
)

internal fun interface DesktopNarrationProcessRunner {
    suspend fun synthesize(request: DesktopNarrationProcessRequest)
}

/**
 * Runs Sherpa's offline CLI without a shell. Text is passed as one process
 * argument, so punctuation cannot become command syntax. Output and error
 * streams are discarded to avoid retaining lesson text in log files.
 */
internal class WindowsSherpaCliProcessRunner(
    private val timeoutSeconds: Long = DEFAULT_TIMEOUT_SECONDS,
    private val pollIntervalMillis: Long = DEFAULT_POLL_INTERVAL_MILLIS,
) : DesktopNarrationProcessRunner {
    init {
        require(timeoutSeconds > 0) { "Narration process timeout must be positive." }
        require(pollIntervalMillis in 10..1_000) { "Narration process polling interval is invalid." }
    }

    override suspend fun synthesize(request: DesktopNarrationProcessRequest) {
        withContext(Dispatchers.IO) {
            validateInput(request)

            val command = mutableListOf(
                request.executable.toString(),
                "--vits-model=${request.modelPath}",
                "--vits-tokens=${request.tokensPath}",
                "--vits-lexicon=${request.lexiconPath}",
                "--num-threads=1",
            )
            if (request.speakerId != 0) {
                command += "--sid=${request.speakerId}"
            }
            command += "--output-filename=${request.outputWavPath}"
            command += request.text

            val builder = ProcessBuilder(command)
                .directory(request.runtimeDirectory.toFile())
                .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                .redirectError(ProcessBuilder.Redirect.DISCARD)

            val environment = builder.environment()
            val existingPath = environment["PATH"].orEmpty()
            environment["PATH"] = request.runtimeDirectory.toString() +
                File.pathSeparator + existingPath

            val process = try {
                builder.start()
            } catch (error: Exception) {
                throw IllegalStateException("The offline narration runtime could not be started.", error)
            }

            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(timeoutSeconds)
            try {
                while (!process.waitFor(pollIntervalMillis, TimeUnit.MILLISECONDS)) {
                    currentCoroutineContext().ensureActive()
                    if (System.nanoTime() >= deadline) {
                        terminate(process)
                        throw IllegalStateException("Offline narration exceeded its time limit.")
                    }
                }

                if (process.exitValue() != 0) {
                    throw IllegalStateException(
                        "Offline narration process failed with exit code ${process.exitValue()}.",
                    )
                }
            } catch (cancelled: CancellationException) {
                terminate(process)
                throw cancelled
            } finally {
                if (process.isAlive) {
                    process.destroyForcibly()
                }
            }

            if (!Files.isRegularFile(request.outputWavPath)) {
                throw IllegalStateException("Offline narration completed without producing a WAV file.")
            }
        }
    }

    private fun validateInput(request: DesktopNarrationProcessRequest) {
        require(Files.isRegularFile(request.executable)) { "Offline narration executable is missing." }
        require(Files.isDirectory(request.runtimeDirectory)) { "Offline narration runtime directory is missing." }
        require(Files.isRegularFile(request.modelPath)) { "Offline narration model is missing." }
        require(Files.isRegularFile(request.tokensPath)) { "Offline narration tokens file is missing." }
        require(Files.isRegularFile(request.lexiconPath)) { "Offline narration lexicon is missing." }
        require(request.text.isNotBlank()) { "Narration text must not be blank." }
        require(request.speakerId >= 0) { "Narration speaker ID cannot be negative." }
    }

    private fun terminate(process: Process) {
        if (!process.isAlive) return
        process.destroy()
        if (!process.waitFor(TERMINATION_GRACE_SECONDS, TimeUnit.SECONDS)) {
            process.destroyForcibly()
            process.waitFor(TERMINATION_GRACE_SECONDS, TimeUnit.SECONDS)
        }
    }

    private companion object {
        const val DEFAULT_TIMEOUT_SECONDS = 180L
        const val DEFAULT_POLL_INTERVAL_MILLIS = 100L
        const val TERMINATION_GRACE_SECONDS = 1L
    }
}
