package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NativeExamPerformanceTest {
    @Test
    fun returnsNoSummaryWhenThereAreNoSavedResults() {
        assertNull(parseNativeExamPerformanceSummary(JSONArray()))
    }

    @Test
    fun averagesCanonicalPercentagesAndUsesMostRecentFiveForRecentAverage() {
        val scores = JSONArray()
            .put(score(80, "2026-12-30T10:00:00Z"))
            .put(score(60, "2026-12-29T10:00:00Z"))
            .put(score(90, "2026-12-28T10:00:00Z"))
            .put(score(70, "2026-12-27T10:00:00Z"))
            .put(score(100, "2026-12-26T10:00:00Z"))
            .put(score(50, "2026-12-25T10:00:00Z"))

        val summary = parseNativeExamPerformanceSummary(scores)!!

        assertEquals(75, summary.averagePercentage)
        assertEquals(80, summary.recentAveragePercentage)
        assertEquals(6, summary.examCount)
    }

    @Test
    fun roundsAveragesLikeTheWebDashboard() {
        val scores = JSONArray()
            .put(score(70, "2026-12-31T10:00:00Z"))
            .put(score(71, "2026-12-30T10:00:00Z"))

        val summary = parseNativeExamPerformanceSummary(scores)!!

        assertEquals(71, summary.averagePercentage)
        assertEquals(71, summary.recentAveragePercentage)
    }

    @Test
    fun supportsLegacyScoreOnlyEntriesAndSkipsMalformedRows() {
        val scores = JSONArray()
            .put(JSONObject().put("score", 75).put("date", "2026-12-31T08:00:00Z"))
            .put(JSONObject().put("percentage", "not-a-score"))
            .put("not-an-object")

        val summary = parseNativeExamPerformanceSummary(scores)!!

        assertEquals(75, summary.averagePercentage)
        assertEquals(75, summary.recentAveragePercentage)
        assertEquals(1, summary.examCount)
    }

    private fun score(percentage: Int, date: String) =
        JSONObject().put("percentage", percentage).put("date", date)
}
