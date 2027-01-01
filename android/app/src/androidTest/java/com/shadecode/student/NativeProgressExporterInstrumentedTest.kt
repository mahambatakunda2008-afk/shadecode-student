package com.shadecode.student

import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeProgressExporterInstrumentedTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
    private val sample = NativeProgressExportData(
        learner = "Test learner",
        generatedAt = "2026-12-31T17:00:00Z",
        weeklyFocusMinutes = 45,
        weeklyGoalMinutes = 120,
        subjects = listOf(NativeProgressExportSubject("Mathematics", 3, 8)),
        upcomingExams = listOf(NativeProgressExportExam("Physics", "2027-01-12")),
    )

    @Test
    fun everyExportFormatCreatesReadableFileProviderShareIntent() {
        NativeProgressExportFormat.values().forEach { format ->
            val intent = NativeProgressExporter.createShareIntent(context, sample, format)

            assertEquals(Intent.ACTION_SEND, intent.action)
            assertEquals(format.mimeType, intent.type)
            assertNotNull(intent.clipData)
            assertTrue(intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)

            val uri = intent.getParcelableExtra<android.net.Uri>(Intent.EXTRA_STREAM)
            assertNotNull("Missing stream URI for ${format.name}", uri)
            val bytes = context.contentResolver.openInputStream(uri!!).use { stream ->
                assertNotNull("FileProvider could not open ${format.name}", stream)
                stream!!.readBytes()
            }
            assertTrue("${format.name} export was empty", bytes.isNotEmpty())
            when (format) {
                NativeProgressExportFormat.TXT -> assertTrue(String(bytes).contains("Test learner"))
                NativeProgressExportFormat.CSV -> assertTrue(String(bytes).contains("Mathematics"))
                NativeProgressExportFormat.JSON -> assertTrue(String(bytes).contains("\"weeklyFocusMinutes\": 45"))
                NativeProgressExportFormat.PDF -> assertTrue(
                    bytes.take(5).toByteArray().decodeToString().startsWith("%PDF-"),
                )
            }
        }
    }
}
