package com.shadecode.student.platform

import android.content.Context
import com.shadecode.student.StudyReminderActionResult
import com.shadecode.student.StudyReminderAdapter
import com.shadecode.student.StudyReminderRequest
import com.shadecode.student.StudyReminderScheduler

/**
 * Android implementation of the shared reminder contract.
 *
 * WorkManager stores the request on-device. It survives app process closure and
 * does not require a network connection. Android may still defer delivery while
 * the device is idle, and notification permission must already be granted.
 */
class AndroidStudyReminderAdapter(context: Context) : StudyReminderAdapter {
    private val appContext = context.applicationContext

    override fun schedule(request: StudyReminderRequest): StudyReminderActionResult {
        if (request.id.isBlank() || request.title.isBlank()) {
            return StudyReminderActionResult(false, "A reminder needs an ID and title.")
        }
        val scheduled = StudyReminderScheduler.schedule(
            context = appContext,
            reminderId = request.id,
            title = request.title,
            subject = request.message,
            triggerAtEpochMillis = request.triggerAtEpochMillis,
        )
        return if (scheduled) {
            StudyReminderActionResult(true, "Study reminder saved on this device.")
        } else {
            StudyReminderActionResult(
                false,
                "The reminder time has passed or notification permission is unavailable.",
            )
        }
    }

    override fun cancel(reminderId: String): StudyReminderActionResult {
        if (reminderId.isBlank()) {
            return StudyReminderActionResult(false, "A reminder ID is required.")
        }
        StudyReminderScheduler.cancel(appContext, reminderId)
        return StudyReminderActionResult(true, "Study reminder cancelled.")
    }
}
