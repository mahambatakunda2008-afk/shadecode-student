package com.shadecode.student

import org.json.JSONArray
import java.time.Instant

data class NativeExamPerformanceSummary(
    val averagePercentage: Int,
    val recentAveragePercentage: Int,
    val examCount: Int,
)

internal fun parseNativeExamPerformanceSummary(scores: JSONArray): NativeExamPerformanceSummary? {
    val percentages = mutableListOf<Pair<Long, Double>>()
    for (index in 0 until scores.length()) {
        val entry = scores.optJSONObject(index) ?: continue
        val rawPercentage = if (!entry.isNull("percentage")) {
            entry.optDouble("percentage", Double.NaN)
        } else {
            entry.optDouble("score", Double.NaN)
        }
        if (!rawPercentage.isFinite()) continue
        val timestamp = runCatching { Instant.parse(entry.optString("date")).toEpochMilli() }.getOrDefault(0L)
        percentages += timestamp to rawPercentage
    }
    if (percentages.isEmpty()) return null
    val ordered = percentages.sortedByDescending { it.first }.map { it.second }
    val recent = ordered.take(5)
    return NativeExamPerformanceSummary(
        averagePercentage = (ordered.sum() / ordered.size).toInt(),
        recentAveragePercentage = (recent.sum() / recent.size).toInt(),
        examCount = ordered.size,
    )
}
