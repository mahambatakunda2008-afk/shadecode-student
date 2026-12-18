package com.shadecode.student

/** A device-local reminder request shared by native platform implementations. */
data class StudyReminderRequest(
    val id: String,
    val title: String,
    val message: String,
    val triggerAtEpochMillis: Long,
)

/** Result from a platform's durable reminder scheduler. */
data class StudyReminderActionResult(
    val successful: Boolean,
    val message: String,
)

interface StudyReminderAdapter {
    /** Persist a reminder so the operating system can deliver it independently of the app process. */
    fun schedule(request: StudyReminderRequest): StudyReminderActionResult

    /** Remove a previously scheduled reminder. */
    fun cancel(reminderId: String): StudyReminderActionResult
}
