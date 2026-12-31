package com.shadecode.student

import android.content.Context
import android.content.Intent
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

internal enum class NativeProgressExportFormat(val extension: String, val mimeType: String) {
    TXT("txt", "text/plain"), CSV("csv", "text/csv"), JSON("json", "application/json"), PDF("pdf", "application/pdf")
}
internal data class NativeProgressExportSubject(val name: String, val completedLessons: Int, val totalLessons: Int)
internal data class NativeProgressExportExam(val subject: String, val examDate: String)
internal data class NativeProgressExportData(
    val learner: String, val generatedAt: String, val weeklyFocusMinutes: Int, val weeklyGoalMinutes: Int?,
    val subjects: List<NativeProgressExportSubject>, val upcomingExams: List<NativeProgressExportExam>,
)

internal object NativeProgressExporter {
    fun createShareIntent(context: Context, data: NativeProgressExportData, format: NativeProgressExportFormat): Intent {
        val directory = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(directory, "shadecode-progress-\${System.currentTimeMillis()}.\${format.extension}")
        when (format) {
            NativeProgressExportFormat.TXT -> file.writeText(asText(data), Charsets.UTF_8)
            NativeProgressExportFormat.CSV -> file.writeText(asCsv(data), Charsets.UTF_8)
            NativeProgressExportFormat.JSON -> file.writeText(asJson(data), Charsets.UTF_8)
            NativeProgressExportFormat.PDF -> writePdf(file, data)
        }
        val uri = FileProvider.getUriForFile(context, "\${context.packageName}.files", file)
        return Intent(Intent.ACTION_SEND).apply {
            type = format.mimeType
            putExtra(Intent.EXTRA_SUBJECT, "ShadeCode Student progress summary")
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = android.content.ClipData.newUri(context.contentResolver, file.name, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    private fun asText(data: NativeProgressExportData): String = buildString {
        appendLine("ShadeCode Student progress summary")
        appendLine("Learner: \${data.learner}")
        appendLine("Generated: \${data.generatedAt}")
        appendLine()
        appendLine("Weekly focused study: \${data.weeklyFocusMinutes} minutes")
        data.weeklyGoalMinutes?.let { appendLine("Weekly goal: $it minutes") }
        appendLine()
        appendLine("Subjects")
        if (data.subjects.isEmpty()) appendLine("No subjects available.")
        data.subjects.forEach { appendLine("\${it.name}: \${it.completedLessons}/\${it.totalLessons} lessons completed") }
        appendLine()
        appendLine("Upcoming exams")
        if (data.upcomingExams.isEmpty()) appendLine("No upcoming exams scheduled.")
        data.upcomingExams.forEach { appendLine("\${it.subject}: \${it.examDate}") }
    }

    private fun csv(value: String): String = "\\"\${value.replace("\\"", "\\"\\"")}\\""
    private fun asCsv(data: NativeProgressExportData): String = buildString {
        appendLine("section,item,value")
        appendLine("learner,\${csv(data.learner)},")
        appendLine("generated_at,\${csv(data.generatedAt)},")
        appendLine("weekly_focus_minutes,\${data.weeklyFocusMinutes},")
        data.weeklyGoalMinutes?.let { appendLine("weekly_goal_minutes,$it,") }
        data.subjects.forEach { appendLine("subject,\${csv(it.name)},\${csv("\${it.completedLessons}/\${it.totalLessons} lessons completed")}") }
        data.upcomingExams.forEach { appendLine("upcoming_exam,\${csv(it.subject)},\${csv(it.examDate)}") }
    }

    private fun asJson(data: NativeProgressExportData): String {
        val subjects = JSONArray()
        data.subjects.forEach { subjects.put(JSONObject().put("subject", it.name).put("completedLessons", it.completedLessons).put("totalLessons", it.totalLessons)) }
        val exams = JSONArray()
        data.upcomingExams.forEach { exams.put(JSONObject().put("subject", it.subject).put("examDate", it.examDate)) }
        return JSONObject().put("product", "ShadeCode Student").put("exportType", "progress_summary")
            .put("learner", data.learner).put("generatedAt", data.generatedAt)
            .put("weeklyFocusMinutes", data.weeklyFocusMinutes)
            .put("weeklyGoalMinutes", data.weeklyGoalMinutes ?: JSONObject.NULL)
            .put("subjects", subjects).put("upcomingExams", exams).toString(2)
    }

    private fun writePdf(file: File, data: NativeProgressExportData) {
        val document = PdfDocument()
        val left = 42f
        val right = 553f
        val body = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 11f; typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL) }
        val heading = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 18f; typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD) }
        val section = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 13f; typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD) }
        var pageNumber = 1
        var page = document.startPage(PdfDocument.PageInfo.Builder(595, 842, pageNumber).create())
        var canvas = page.canvas
        var y = 54f
        fun nextPage() {
            document.finishPage(page)
            pageNumber++
            page = document.startPage(PdfDocument.PageInfo.Builder(595, 842, pageNumber).create())
            canvas = page.canvas
            y = 54f
        }
        fun drawLine(value: String, paint: Paint = body, gap: Float = 19f) {
            var remaining = value.ifBlank { " " }
            while (remaining.isNotEmpty()) {
                val count = paint.breakText(remaining, true, right - left, null).coerceAtLeast(1)
                val chunk = remaining.substring(0, count)
                if (y > 800f) nextPage()
                canvas.drawText(chunk, left, y, paint)
                y += gap
                remaining = remaining.substring(count)
            }
        }
        drawLine("ShadeCode Student progress summary", heading, 30f)
        drawLine("Learner: \${data.learner}")
        drawLine("Generated: \${data.generatedAt}")
        y += 10f
        drawLine("Weekly study", section, 23f)
        drawLine("Focused study: \${data.weeklyFocusMinutes} minutes")
        data.weeklyGoalMinutes?.let { drawLine("Weekly goal: $it minutes") }
        y += 8f
        drawLine("Subjects", section, 23f)
        if (data.subjects.isEmpty()) drawLine("No subjects available.")
        data.subjects.forEach { drawLine("\${it.name}: \${it.completedLessons}/\${it.totalLessons} lessons completed") }
        y += 8f
        drawLine("Upcoming exams", section, 23f)
        if (data.upcomingExams.isEmpty()) drawLine("No upcoming exams scheduled.")
        data.upcomingExams.forEach { drawLine("\${it.subject}: \${it.examDate}") }
        document.finishPage(page)
        FileOutputStream(file).use { document.writeTo(it) }
        document.close()
    }
}
