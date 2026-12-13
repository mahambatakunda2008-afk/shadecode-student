package com.shadecode.student

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/** Durable app-private recovery for an in-progress native paper workflow. */
object NativePaperDraftStore {
    private const val FILE_NAME = "shadecode-paper-study-draft.json"

    fun save(
        context: Context,
        uri: Uri,
        displayName: String,
        ingestion: JSONObject,
        questionCount: Int,
        result: JSONObject? = null,
        questions: JSONArray = JSONArray(),
        selectedQuestions: Set<String> = emptySet(),
        corrections: Map<String, String> = emptyMap(),
        pageStart: String = "",
        pageEnd: String = "",
    ) {
        val selected = JSONArray().apply { selectedQuestions.forEach { put(it) } }
        val corrected = JSONObject().apply { corrections.forEach { (number, text) -> put(number, text) } }
        val payload = JSONObject()
            .put("uri", uri.toString())
            .put("displayName", displayName)
            .put("ingestion", ingestion)
            .put("questionCount", questionCount)
            .put("questions", questions)
            .put("selectedQuestions", selected)
            .put("corrections", corrected)
            .put("pageStart", pageStart)
            .put("pageEnd", pageEnd)
        if (result != null) payload.put("result", result)
        val target = File(context.filesDir, FILE_NAME)
        val temporary = File(context.filesDir, "$FILE_NAME.tmp")
        FileOutputStream(temporary).use { stream ->
            stream.write(payload.toString().toByteArray(Charsets.UTF_8))
            stream.fd.sync()
        }
        try {
            Files.move(temporary.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        } catch (error: Exception) {
            temporary.delete()
            throw IllegalStateException("Could not safely replace the saved paper draft.", error)
        }
    }

    fun read(context: Context): JSONObject? {
        val file = File(context.filesDir, FILE_NAME)
        if (!file.isFile) return null
        return runCatching { JSONObject(file.readText(Charsets.UTF_8)) }.getOrNull()
    }

    fun clear(context: Context) {
        File(context.filesDir, FILE_NAME).delete()
    }
}
