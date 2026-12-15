package com.shadecode.student

import android.app.Application
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.launch

class ShadecodeStudentApplication : Application() {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        NativeRuntimeContext.initialize(this)
        NativeNotifications.createChannels(this)
        initializeFirebaseIfConfigured()
        registerCurrentInstallationWhenSignedIn()
    }

    private fun initializeFirebaseIfConfigured() {
        if (FirebaseApp.getApps(this).isNotEmpty()) return
        val required = listOf(
            BuildConfig.FIREBASE_API_KEY,
            BuildConfig.FIREBASE_APPLICATION_ID,
            BuildConfig.FIREBASE_PROJECT_ID,
            BuildConfig.FIREBASE_MESSAGING_SENDER_ID,
        )
        if (required.any { it.isBlank() }) return
        runCatching {
            FirebaseApp.initializeApp(
                this,
                FirebaseOptions.Builder()
                    .setApiKey(BuildConfig.FIREBASE_API_KEY)
                    .setApplicationId(BuildConfig.FIREBASE_APPLICATION_ID)
                    .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                    .setGcmSenderId(BuildConfig.FIREBASE_MESSAGING_SENDER_ID)
                    .build(),
            )
        }
    }

    private fun registerCurrentInstallationWhenSignedIn() {
        if (FirebaseApp.getApps(this).isEmpty()) return
        appScope.launch {
            SessionStore(this@ShadecodeStudentApplication).session.collectLatest { session ->
                if (session == null) return@collectLatest
                runCatching {
                    FirebaseMessaging.getInstance().token
                        .addOnSuccessListener { token ->
                            appScope.launch {
                                val currentSession = SessionStore(this@ShadecodeStudentApplication).session.firstOrNull()
                                if (currentSession?.userId != session.userId) return@launch
                                runCatching {
                                    NativeApi().registerPushDevice(
                                        currentSession,
                                        PushDeviceRegistrar.installationId(this@ShadecodeStudentApplication),
                                        token,
                                    )
                                }
                            }
                        }
                }
            }
        }
    }
}
