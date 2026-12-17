package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject

internal data class NativePracticeQuestion(
    val id: String,
    val lessonTitle: String,
    val prompt: String,
    val options: List<String>,
    val answer: String?,
    val explanation: String?,
)

internal data class NativePracticeScore(
    val correct: Int,
    val graded: Int,
    val total: Int,
) {
    val percentage: Int?
        get() = if (graded == 0) null else (correct * 100f / graded).toInt()
}

private fun firstText(obj: JSONObject, vararg keys: String): String =
    keys.asSequence().map { obj.optString(it) }.firstOrNull { it.isNotBlank() && it != "null" }.orEmpty()

private fun stringList(value: Any?): List<String> = when (value) {
    is JSONArray -> buildList {
        for (i in 0 until value.length()) value.optString(i).takeIf { it.isNotBlank() && it != "null" }?.let(::add)
    }
    is String -> value.lines().map { it.trim() }.filter { it.isNotBlank() }
    else -> emptyList()
}

internal fun extractNativePractice(lesson: NativeLessonEntity): List<NativePracticeQuestion> = runCatching {
    val blocks = JSONArray(lesson.blocksJson)
    buildList {
        for (i in 0 until blocks.length()) {
            val block = blocks.optJSONObject(i) ?: continue
            val type = firstText(block, "type", "kind").lowercase()
            if (type !in setOf("practice", "checkpoint", "exam", "question")) continue
            val example = block.optJSONObject("example")
            val prompt = firstText(block, "question", "prompt")
                .ifBlank { example?.let { firstText(it, "question", "prompt") }.orEmpty() }
                .ifBlank { firstText(block, "content", "text") }
            if (prompt.isBlank()) continue
            val options = stringList(block.opt("options"))
                .ifEmpty { example?.let { stringList(it.opt("options")) }.orEmpty() }
            val answer = firstText(block, "answer", "correctAnswer").takeIf { it.isNotBlank() }
                ?: example?.let { firstText(it, "answer", "correctAnswer", "solution") }?.takeIf { it.isNotBlank() }
            val explanation = firstText(block, "explanation", "reasoning")
                .takeIf { it.isNotBlank() && it != prompt }
                ?: firstText(block, "solution", "workedSolution").takeIf { it.isNotBlank() && it != prompt }
                ?: example?.let { firstText(it, "reasoning") }?.takeIf { it.isNotBlank() && it != prompt }
                ?: example?.let { firstText(it, "solution") }?.takeIf { it.isNotBlank() && it != prompt && it != answer }
            add(NativePracticeQuestion("${lesson.id}:$i", lesson.title, prompt, options, answer, explanation))
        }
    }
}.getOrDefault(emptyList())

internal fun encodeNativePracticeQuestions(questions: List<NativePracticeQuestion>): String =
    JSONArray().apply {
        questions.forEach { question ->
            put(
                JSONObject()
                    .put("id", question.id)
                    .put("lessonTitle", question.lessonTitle)
                    .put("prompt", question.prompt)
                    .put("options", JSONArray(question.options))
                    .put("answer", question.answer ?: JSONObject.NULL)
                    .put("explanation", question.explanation ?: JSONObject.NULL),
            )
        }
    }.toString()

internal fun decodeNativePracticeQuestions(encoded: String): List<NativePracticeQuestion> = runCatching {
    val array = JSONArray(encoded)
    buildList {
        for (i in 0 until array.length()) {
            val row = array.optJSONObject(i) ?: continue
            val answer = row.opt("answer").takeIf { it is String } as? String
            val explanation = row.opt("explanation").takeIf { it is String } as? String
            add(
                NativePracticeQuestion(
                    id = row.optString("id"),
                    lessonTitle = row.optString("lessonTitle"),
                    prompt = row.optString("prompt"),
                    options = stringList(row.opt("options")),
                    answer = answer,
                    explanation = explanation,
                ),
            )
        }
    }
}.getOrDefault(emptyList())

internal fun encodeNativePracticeAnswers(answers: List<Int?>): String =
    JSONArray().apply {
        answers.forEach { answer -> if (answer == null) put(JSONObject.NULL) else put(answer) }
    }.toString()

internal fun decodeNativePracticeAnswers(encoded: String, questions: List<NativePracticeQuestion>): List<Int?> = runCatching {
    val array = JSONArray(encoded)
    List(questions.size) { index ->
        if (index >= array.length() || array.isNull(index)) {
            null
        } else {
            val raw = array.opt(index)
            val optionIndex = (raw as? Number)?.toInt()?.takeIf { raw.toDouble() == it.toDouble() }
            optionIndex?.takeIf { it in questions[index].options.indices }
        }
    }
}.getOrDefault(List(questions.size) { null })

internal fun encodeNativePracticeConfirmed(confirmed: List<Boolean>): String =
    JSONArray(confirmed).toString()

internal fun decodeNativePracticeConfirmed(encoded: String, expectedSize: Int): List<Boolean> = runCatching {
    val array = JSONArray(encoded)
    List(expectedSize) { index -> index < array.length() && array.optBoolean(index, false) }
}.getOrDefault(List(expectedSize) { false })

private fun normalizePracticeAnswer(value: String): String =
    value.trim().lowercase().replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim()

internal fun nativePracticeCorrectOption(question: NativePracticeQuestion): Int? {
    val answer = question.answer?.trim()?.takeIf { it.isNotBlank() } ?: return null
    if (question.options.isEmpty()) return null
    val normalized = normalizePracticeAnswer(answer)
    val directMatch = question.options.indexOfFirst { normalizePracticeAnswer(it) == normalized }
    if (directMatch >= 0) return directMatch

    val letter = Regex("^(?:(?:option|answer)\\s*[:#-]?\\s*)?([a-z])(?:[.)]\\s*.*|\\s*[:\\-]\\s*.*)?$", RegexOption.IGNORE_CASE)
        .matchEntire(answer)?.groupValues?.getOrNull(1)?.uppercase()?.singleOrNull()
    if (letter != null) {
        val index = letter.code - 'A'.code
        if (index in question.options.indices) return index
    }

    val number = answer.toIntOrNull()
    if (number != null && number in 1..question.options.size) return number - 1
    return null
}

internal fun nativePracticeAnswerIsCorrect(question: NativePracticeQuestion, selectedOption: Int?): Boolean? {
    if (selectedOption == null || selectedOption !in question.options.indices) return null
    val correct = nativePracticeCorrectOption(question) ?: return null
    return selectedOption == correct
}

internal fun scoreNativePractice(
    questions: List<NativePracticeQuestion>,
    answers: List<Int?>,
    confirmed: List<Boolean>,
): NativePracticeScore {
    var correct = 0
    var graded = 0
    questions.forEachIndexed { index, question ->
        if (confirmed.getOrNull(index) == true) {
            when (nativePracticeAnswerIsCorrect(question, answers.getOrNull(index))) {
                true -> { correct += 1; graded += 1 }
                false -> graded += 1
                null -> Unit
            }
        }
    }
    return NativePracticeScore(correct, graded, questions.size)
}
