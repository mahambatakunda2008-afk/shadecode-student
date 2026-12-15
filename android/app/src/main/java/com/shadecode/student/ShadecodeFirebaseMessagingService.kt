package com.shadecode.student

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.runBlocking

class ShadecodeFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        // Firebase invokes this callback on a worker thread. Keep registration
        // bounded here so the service does not outlive the callback without a
        // durable work request or an invalid BroadcastReceiver goAsync call.
        runCatching {
            runBlocking(Dispatchers.IO) {
                val session = SessionStore(applicationContext).session.firstOrNull() ?: return@runBlocking
                NativeApi().registerPushDevice(
                    session,
                    PushDeviceRegistrar.installationId(applicationContext),
                    token,
                )
            }
        }
        // Startup token sync in ShadecodeStudentApplication retries failures.
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val notificationId = message.data["notification_id"] ?: message.data["id"] ?: return
        // Firebase invokes this callback off the main thread. Fetch only the
        // canonical in-app record; never trust title/body supplied by FCM.
        runCatching {
            runBlocking(Dispatchers.IO) {
                val session = SessionStore(applicationContext).session.firstOrNull() ?: return@runBlocking
                PushDeviceRegistrar.deliverRemoteNotification(applicationContext, session, notificationId)
            }
        }
        // The notification remains in the in-app centre if this fetch fails.
    }
}
