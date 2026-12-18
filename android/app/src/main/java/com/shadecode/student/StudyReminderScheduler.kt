package com.shadecode.student

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Device-local study reminder. WorkManager persists the request and can deliver it
 * without a network connection; Android may defer delivery while the device is idle.
 */
class StudyReminderWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val title = inputData.getString(KEY_TITLE)?.takeIf { it.isNotBlank() } ?: "Study session"
        val subject = inputData.getString(KEY_SUBJECT)?.takeIf { it.isNotBlank() } ?: "Your planned study time is starting."
        val channelId = StudyReminderScheduler.CHANNEL_ID
        val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(channelId, "Study reminders", NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = "Reminders for study sessions scheduled in Shadecode Student."
                },
            )
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(applicationContext, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return Result.success()

        val launchIntent = applicationContext.packageManager.getLaunchIntentForPackage(applicationContext.packageName)
        val pendingIntent = launchIntent?.let {
            PendingIntent.getActivity(
                applicationContext,
                4107,
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
        val notification = NotificationCompat.Builder(applicationContext, channelId)
            .setSmallIcon(R.drawable.ic_stat_shadecode)
            .setContentTitle(title)
            .setContentText(subject)
            .setStyle(NotificationCompat.BigTextStyle().bigText(subject))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .apply { if (pendingIntent != null) setContentIntent(pendingIntent) }
            .build()
        NotificationManagerCompat.from(applicationContext).notify(inputData.getInt(KEY_NOTIFICATION_ID, 4107), notification)
        return Result.success()
    }

    companion object {
        const val KEY_TITLE = "title"
        const val KEY_SUBJECT = "subject"
        const val KEY_NOTIFICATION_ID = "notification_id"
    }
}

object StudyReminderScheduler {
    const val CHANNEL_ID = "shadecode_study_reminders"

    /** Returns false if the time has passed or Android notification permission is missing. */
    fun schedule(
        context: Context,
        reminderId: String,
        title: String,
        subject: String,
        triggerAtEpochMillis: Long,
    ): Boolean {
        if (reminderId.isBlank() || title.isBlank() || !StudyReminderPolicy.isSchedulable(triggerAtEpochMillis, System.currentTimeMillis())) return false
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return false

        val notificationId = reminderId.hashCode() and 0x7fffffff
        val input = Data.Builder()
            .putString(StudyReminderWorker.KEY_TITLE, title)
            .putString(StudyReminderWorker.KEY_SUBJECT, subject)
            .putInt(StudyReminderWorker.KEY_NOTIFICATION_ID, notificationId)
            .build()
        val delay = triggerAtEpochMillis - System.currentTimeMillis()
        val request = OneTimeWorkRequestBuilder<StudyReminderWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .setInputData(input)
            .build()
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            "study-reminder-$reminderId",
            ExistingWorkPolicy.REPLACE,
            request,
        )
        return true
    }

    fun cancel(context: Context, reminderId: String) {
        if (reminderId.isNotBlank()) {
            WorkManager.getInstance(context.applicationContext).cancelUniqueWork("study-reminder-$reminderId")
        }
    }
}
