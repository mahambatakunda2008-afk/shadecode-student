package com.shadecode.student.desktop

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Observable, single-session owner for desktop lesson narration. */
internal sealed interface DesktopNarrationSessionState {
    data object Unavailable : DesktopNarrationSessionState
    data object Idle : DesktopNarrationSessionState
    data object Preparing : DesktopNarrationSessionState
    data object Playing : DesktopNarrationSessionState
    data object Paused : DesktopNarrationSessionState
    data object Stopped : DesktopNarrationSessionState
    data class Failed(val message: String) : DesktopNarrationSessionState
}

/**
 * Coordinates capability checks, synthesis and app-owned PCM playback.
 * Pause gates future chunks and pauses the active output; Stop always releases
 * a paused gate before cancelling and closing the output.
 */
internal class DesktopNarrationSessionController(
    private val engine: DesktopNarrationEngine,
    private val playback: DesktopNarrationPcmPlayback,
    private val scope: CoroutineScope,
) {
    private val lock = Mutex()
    private var activeJob: Job? = null
    private var activePlayback: DesktopNarrationPcmPlayback.Session? = null
    private val mutableState = MutableStateFlow<DesktopNarrationSessionState>(
        if (engine.capabilities().let { it.offline && it.installedVoicePackIds.isNotEmpty() }) {
            DesktopNarrationSessionState.Idle
        } else {
            DesktopNarrationSessionState.Unavailable
        },
    )
    val state: StateFlow<DesktopNarrationSessionState> = mutableState.asStateFlow()

    /** Returns false when a session is already active or no approved voice is installed. */
    suspend fun start(request: DesktopNarrationRequest): Boolean = lock.withLock {
        if (activeJob?.isActive == true) return@withLock false
        val capabilities = engine.capabilities()
        if (!capabilities.offline || !capabilities.supports(request)) {
            mutableState.value = DesktopNarrationSessionState.Unavailable
            return@withLock false
        }

        mutableState.value = DesktopNarrationSessionState.Preparing
        val playbackSession = playback.newSession()
        activePlayback = playbackSession
        activeJob = scope.launch {
            val sessionJob = currentCoroutineContext()[Job]
            try {
                val stream = engine.synthesize(request)
                mutableState.value = DesktopNarrationSessionState.Playing
                playbackSession.play(stream)
                mutableState.value = DesktopNarrationSessionState.Stopped
            } catch (cancelled: CancellationException) {
                mutableState.value = DesktopNarrationSessionState.Stopped
                throw cancelled
            } catch (failure: Exception) {
                mutableState.value = DesktopNarrationSessionState.Failed(
                    failure.message?.take(240)?.ifBlank { null }
                        ?: "Narration could not be played.",
                )
            } finally {
                withContext(NonCancellable) {
                    lock.withLock {
                        if (activeJob === sessionJob) {
                            activeJob = null
                            activePlayback = null
                        }
                    }
                }
            }
        }
        true
    }

    suspend fun pause(): Boolean {
        val session = lock.withLock {
            if (mutableState.value != DesktopNarrationSessionState.Playing) return@withLock null
            activePlayback
        } ?: return false
        session.pause()
        mutableState.value = DesktopNarrationSessionState.Paused
        return true
    }

    suspend fun resume(): Boolean {
        val session = lock.withLock {
            if (mutableState.value != DesktopNarrationSessionState.Paused) return@withLock null
            activePlayback
        } ?: return false
        session.resume()
        mutableState.value = DesktopNarrationSessionState.Playing
        return true
    }

    suspend fun stop() {
        val pair = lock.withLock { activeJob to activePlayback }
        pair.second?.stop()
        pair.first?.cancel()
        pair.first?.join()
        if (mutableState.value != DesktopNarrationSessionState.Unavailable) {
            mutableState.value = DesktopNarrationSessionState.Stopped
        }
    }
}
