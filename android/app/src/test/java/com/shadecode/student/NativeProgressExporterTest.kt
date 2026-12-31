package com.shadecode.student

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeProgressExporterTest {
    private val sample = NativeProgressExportData(
        learner = "Asha, \"Ace\"",
        generatedAt = "2026-12-31T17:00:00Z",
        weeklyFocusMinutes = 95,
        weeklyGoalMinutes = 180,
        subjects = listOf(NativeProgressExportSubject("Computer Science", 4, 10)),
        upcomingExams = listOf(NativeProgressExportExam("Physics", "2027-01-12")),
    )

    @Test
    fun csvQuotesFieldsAndEscapesEmbeddedQuotes() {
        val csv = NativeProgressExporter.asCsv(sample)

        assertTrue(csv.contains("\"learner,\\\"Asha, \\\"\\\"Ace\\\"\\\"\\",\""))
        assertTrue(csv.contains("\"subject,\\\"Computer Science\\\",\\\"4/10 lessons completed\\\"\\n\""))
    }

    @Test
    fun jsonContainsOnlyExportedSummaryAndStructuredRows() {
        val json = JSONObject(NativeProgressExporter.asJson(sample))

        assertEquals("ShadeCode Student", json.getString("product"))
        assertEquals("Asha, \"Ace\"", json.getString("learner"))
        assertEquals(95, json.getInt("weeklyFocusMinutes"))
        assertEquals(180, json.getInt("weeklyGoalMinutes"))
        assertEquals("Computer Science", json.getJSONArray("subjects").getJSONObject(0).getString("subject"))
        assertEquals("2027-01-12", json.getJSONArray("upcomingExams").getJSONObject(0).getString("examDate"))
    }

    @Test
    fun jsonUsesNullForUnconfiguredGoalAndEmptyArraysForNoRecords() {
        val json = JSONObject(
            NativeProgressExporter.asJson(
                sample.copy(weeklyGoalMinutes = null, subjects = emptyList(), upcomingExams = emptyList()),
            ),
        )

        assertTrue(json.isNull("weeklyGoalMinutes"))
        assertEquals(0, json.getJSONArray("subjects").length())
        assertEquals(0, json.getJSONArray("upcomingExams").length())
    }

    @Test
    fun textExportLabelsEmptySectionsAndIncludesLoadedMetrics() {
        val text = NativeProgressExporter.asText(sample.copy(subjects = emptyList(), upcomingExams = emptyList()))

        assertTrue(text.contains("Weekly focused study: 95 minutes"))
        assertTrue(text.contains("Weekly goal: 180 minutes"))
        assertTrue(text.contains("No subjects available."))
        assertTrue(text.contains("No upcoming exams scheduled."))
    }
}
