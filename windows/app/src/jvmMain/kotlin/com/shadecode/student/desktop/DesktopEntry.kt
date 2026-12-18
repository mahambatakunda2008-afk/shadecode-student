package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.shadecode.student.desktop.auth.DesktopAccountSession
import com.shadecode.student.desktop.auth.DesktopAppConfig
import com.shadecode.student.desktop.auth.RestoredAccount
import com.shadecode.student.desktop.auth.SignInScreen

@Composable
fun DesktopEntry() {
    val accountManager = remember { DesktopAccountSession() }
    var account by remember { mutableStateOf<RestoredAccount?>(null) }
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var config by remember { mutableStateOf(DesktopAppConfig("", "")) }
    var contentRevision by remember { mutableStateOf(0) }
    var syncMessage by remember { mutableStateOf("Offline-ready") }

    DisposableEffect(accountManager) {
        config = runCatching { accountManager.config() }.getOrDefault(DesktopAppConfig("", ""))
        Thread({
            val restored = try {
                accountManager.restore()
            } catch (failure: Exception) {
                error = failure.message ?: "The saved session could not be restored."
                null
            }
            account = restored
            loading = false
            if (restored != null) {
                val cachedSubjects = accountManager.cachedSubjects().size
                syncMessage = if (cachedSubjects > 0) "$cachedSubjects subjects available offline" else "No lessons downloaded yet"
                if (cachedSubjects == 0) {
                    runCatching { accountManager.refreshLearningSnapshot() }
                        .onSuccess { snapshot ->
                            contentRevision++
                            syncMessage = "${snapshot.subjects.size} subjects · ${snapshot.lessonCount} lessons downloaded"
                        }
                        .onFailure { failure ->
                            syncMessage = "Offline cache · ${failure.message ?: "content not downloaded yet"}"
                        }
                }
                runCatching { accountManager.syncPendingProgress() }
                    .onSuccess { count -> if (count > 0) syncMessage = "$count progress updates synced" }
            }
        }, "shadecode-session-restore").apply { isDaemon = true }.start()
        onDispose { accountManager.close() }
    }

    when {
        loading -> Surface(Modifier.fillMaxSize(), color = Color(0xFF0A1020)) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Color(0xFF62D9F5))
            }
        }
        account != null -> LearningWorkspace(
            accountEmail = account!!.session.email,
            accountId = account!!.session.userId,
            session = account!!.session,
            config = config,
            database = requireNotNull(accountManager.currentDatabase()),
            contentRevision = contentRevision,
            syncMessage = syncMessage,
            onSyncProgress = {
                Thread({
                    runCatching { accountManager.syncPendingProgress() }
                        .onSuccess { count -> syncMessage = if (count > 0) "$count progress updates synced" else "Progress saved locally · sync current" }
                        .onFailure { syncMessage = "Progress saved locally · waiting for connection" }
                }, "shadecode-progress-sync").apply { isDaemon = true }.start()
            },
            onRefreshContent = {
                Thread({
                    runCatching { accountManager.refreshLearningSnapshot() }
                        .onSuccess { snapshot ->
                            contentRevision++
                            val synced = runCatching { accountManager.syncPendingProgress() }.getOrDefault(0)
                            syncMessage = "${snapshot.subjects.size} subjects · ${snapshot.lessonCount} lessons · $synced updates synced"
                        }
                        .onFailure { syncMessage = "Refresh paused · local lessons remain available" }
                }, "shadecode-content-refresh").apply { isDaemon = true }.start()
            },
        )
        else -> SignInScreen(
            initialConfig = config,
            busy = busy,
            error = error,
            onSaveConfig = { updated ->
                try {
                    accountManager.saveConfig(updated)
                    config = updated
                    error = null
                } catch (failure: Exception) {
                    error = failure.message ?: "Could not save the service connection."
                }
            },
            onSignIn = { email, password ->
                busy = true
                error = null
                Thread({
                    try {
                        val signedIn = accountManager.signIn(email, password)
                        account = signedIn
                        syncMessage = "Signed in · loading learner content"
                        runCatching { accountManager.refreshLearningSnapshot() }
                            .onSuccess { snapshot ->
                                contentRevision++
                                val synced = runCatching { accountManager.syncPendingProgress() }.getOrDefault(0)
                                syncMessage = "${snapshot.subjects.size} subjects · ${snapshot.lessonCount} lessons · $synced updates synced"
                            }
                            .onFailure { failure ->
                                syncMessage = "Signed in · local workspace ready · ${failure.message ?: "content sync unavailable"}"
                            }
                    } catch (failure: Exception) {
                        error = failure.message ?: "Sign-in failed. Check your connection and details."
                    } finally {
                        busy = false
                    }
                }, "shadecode-sign-in").apply { isDaemon = true }.start()
            },
        )
    }
}
