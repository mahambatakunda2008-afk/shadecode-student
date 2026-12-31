package com.shadecode.student

import java.time.LocalDate
import java.time.temporal.ChronoUnit

internal enum class NativeDailyGoalKind { EXAM_PREP, RESUME_LESSON }

internal data class NativeDailyLesson(
    val id: String,
    val title: String,
    val subject: String,
    val progress: Float,
)

internal data class NativeDailyGoal(
    val id: String,
    val kind: NativeDailyGoalKind,
    val title: String,
    val detail: String,
    val exam: NativeUpcomingExam? = null,
    val lessonId: String? = null,
)

/**
 * Native subset of the web dashboard's evidence-backed daily-goal ranking.
 * Exam windows and lesson progress use the same priority order as web.
 * Review and Cortex recommendations are deliberately not fabricated here:
 * they require the authenticated student-context/recommendation contracts.
 */
internal fun buildNativeDailyGoals(
    exams: List<NativeUpcomingExam>,
    recentLesson: NativeDailyLesson?,
    today: LocalDate = LocalDate.now(),
    limit: Int = 3,
): List<NativeDailyGoal> {
    val uniqueExams = exams.mapNotNull { exam ->
        val date = runCatching { LocalDate.parse(exam.examDate.take(10)) }.getOrNull()
            ?: return@mapNotNull null
        val days = ChronoUnit.DAYS.between(today, date).toInt()
        if (days !in 0..21 || exam.subject.isBlank()) null else Triple(exam, days, exam.subject.trim().lowercase())
    }.sortedBy { it.second }
        .distinctBy { it.third }

    fun examGoal(exam: NativeUpcomingExam, days: Int): NativeDailyGoal {
        val timing = when (days) {
            0 -> "today"
            1 -> "tomorrow"
            else -> "in $days days"
        }
        return NativeDailyGoal(
            id = "exam-${exam.id}",
            kind = NativeDailyGoalKind.EXAM_PREP,
            title = "${exam.subject} exam $timing",
            detail = "Take a 10-question practice paper to find your gaps.",
            exam = exam,
        )
    }

    val urgent = uniqueExams.filter { it.second <= 7 }.map { examGoal(it.first, it.second) }
    val later = uniqueExams.filter { it.second > 7 }.map { examGoal(it.first, it.second) }
    val lessonGoal = recentLesson
        ?.takeIf { it.progress > 0f && it.progress < 1f }
        ?.let {
            NativeDailyGoal(
                id = "lesson-${it.id}",
                kind = NativeDailyGoalKind.RESUME_LESSON,
                title = "Finish ${it.title}",
                detail = "${it.subject} · ${(it.progress * 100).toInt()}% complete",
                lessonId = it.id,
            )
        }
    return buildList {
        addAll(urgent)
        lessonGoal?.let(::add)
        addAll(later)
    }.take(limit.coerceAtLeast(0))
}
