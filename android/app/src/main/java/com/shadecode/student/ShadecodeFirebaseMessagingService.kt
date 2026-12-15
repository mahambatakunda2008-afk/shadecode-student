package com.shadecode.student

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.launch

class ShadecodeFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        val pending = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val session = SessionStore(applicationContext).session.firstOrNull() ?: return@launch
                NativeApi().registerPushDevice(
                    session,
                    PushDeviceRegistrar.installationId(applicationContext),
                    token,
                )
            } catch (_: Exception) {
                // Registration is retried on the next app start/token refresh.
            } finally {
                pending.finish()
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val notificationId = message.data["notification_id"] ?: message.data["id"] ?: return
        val pending = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val session = SessionStore(applicationContext).session.firstOrNull() ?: return@launch
                PushDeviceRegistrar.deliverRemoteNotification(applicationContext, session, notificationId)
            } catch (_: Exception) {
                // The canonical in-app notification remains available on next sync.
            } finally {
                pending.finish()
            }
        }
    }
}
