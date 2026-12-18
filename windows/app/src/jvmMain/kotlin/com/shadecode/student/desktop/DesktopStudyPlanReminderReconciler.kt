package com.shadecode.student.desktop

import com.shadecode.student.desktop.storage.DesktopCalendarEvent
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/**
 * Reconciles the active plan's local calendar projection with Windows Task Scheduler.
 * Only plan-owned tasks are touched; personal weekly reminders remain independent.
 */
internal object DesktopStudyPlanReminderReconciler {
    fun reconcile(events: List<DesktopCalendarEvent>, reminderTime: String?): String? {
        val zone = ZoneId.systemDefault()
        val configuredTime = reminderTime?.takeIf(String::isNotBlank)?.let(LocalTime::parse)
        val previousIds = DesktopReminderRegistry.studyPlanReminderIds()
        val successfulIds = linkedSetOf<String>()
        val failedIds = linkedSetOf<String>()
        val failures = mutableListOf<String>()
        val now = Instant.now()
        val horizon = now.plusSeconds(90L * 24L * 60L * 60L)

        if (configuredTime != null) {
            events.asSequence()
                .filter { it.source == "study_plan" && it.description.endsWith("Planned", ignoreCase = true) }
                .forEach { event ->
                    val sessionDate = Instant.ofEpochMilli(event.startAt).atZone(zone).toLocalDate()
                    val trigger = sessionDate.atTime(configuredTime).atZone(zone).toInstant()
                    if (trigger.isAfter(now) && !trigger.isAfter(horizon)) {
                        runCatching {
                            DesktopReminderScheduler.schedule(
                                reminderId = event.id,
                                title = "Study session: ${event.title}",
                                message = "Your planned study session is ready. ${event.description}",
                                triggerAtEpochMillis = trigger.toEpochMilli(),
                            )
                        }.onSuccess { successfulIds += event.id }
                            .onFailure {
                                failedIds += event.id
                                failures += "${event.title}: ${it.message ?: "could not schedule"}"
                            }
                    }
                }
        }

        // Keep an existing task only when replacing that exact event failed.
        val retained = successfulIds + (previousIds intersect failedIds)
        (previousIds - retained).forEach { id ->
            runCatching { DesktopReminderScheduler.cancelById(id) }
        }
        DesktopReminderRegistry.replaceStudyPlanReminderIds(retained)
        return failures.takeIf { it.isNotEmpty() }?.joinToString("; ")
    }
}
