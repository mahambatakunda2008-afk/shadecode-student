package com.shadecode.student

/**
 * Shared timing rules for local study reminders on every native platform.
 * Delivery precision remains platform-dependent.
 */
object StudyReminderPolicy {
    const val DEFAULT_LEAD_TIME_MILLIS: Long = 10L * 60L * 1000L

    fun triggerBefore(
        sessionStartEpochMillis: Long,
        leadTimeMillis: Long = DEFAULT_LEAD_TIME_MILLIS,
    ): Long = sessionStartEpochMillis - leadTimeMillis

    fun isSchedulable(triggerAtEpochMillis: Long, nowEpochMillis: Long): Boolean =
        triggerAtEpochMillis > nowEpochMillis
}
