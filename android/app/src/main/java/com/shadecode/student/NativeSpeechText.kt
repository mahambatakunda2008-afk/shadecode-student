package com.shadecode.student

/**
 * Converts structured lesson text into bounded speech units for the embedded native synthesizer.
 * This layer is deliberately independent of Android TextToSpeech and can be tested without audio.
 */
internal fun prepareNativeSpeechText(
    title: String,
    content: String,
    formula: String? = null,
    maxChunkLength: Int = 220,
): List<String> {
    val combined = buildList {
        title.trim().takeIf { it.isNotBlank() }?.let(::add)
        content.trim().takeIf { it.isNotBlank() }?.let(::add)
        formula?.trim()?.takeIf { it.isNotBlank() }?.let { add("Formula: ${speakMathNotation(it)}") }
    }.joinToString(". ")
    if (combined.isBlank()) return emptyList()
    val limit = maxChunkLength.coerceIn(48, 500)
    val sentences = combined
        .replace(Regex("[\\t\\r]+"), " ")
        .replace(Regex(" +"), " ")
        .split(Regex("(?<=[.!?;:])\\s+|\\n+"))
        .map { it.trim() }
        .filter { it.isNotBlank() }

    val chunks = mutableListOf<String>()
    var current = StringBuilder()
    for (sentence in sentences) {
        val parts = splitOversizedSpeechSentence(sentence, limit)
        for (part in parts) {
            if (current.isNotEmpty() && current.length + 1 + part.length > limit) {
                chunks += current.toString()
                current = StringBuilder()
            }
            if (current.isNotEmpty()) current.append(' ')
            current.append(part)
        }
    }
    if (current.isNotEmpty()) chunks += current.toString()
    return chunks
}

private fun splitOversizedSpeechSentence(sentence: String, limit: Int): List<String> {
    if (sentence.length <= limit) return listOf(sentence)
    val words = sentence.split(Regex("\\s+"))
    val result = mutableListOf<String>()
    var current = StringBuilder()
    for (word in words) {
        if (word.length > limit) {
            if (current.isNotEmpty()) {
                result += current.toString()
                current = StringBuilder()
            }
            word.chunked(limit).forEach(result::add)
        } else {
            if (current.isNotEmpty() && current.length + 1 + word.length > limit) {
                result += current.toString()
                current = StringBuilder()
            }
            if (current.isNotEmpty()) current.append(' ')
            current.append(word)
        }
    }
    if (current.isNotEmpty()) result += current.toString()
    return result
}

/** Small, deterministic pronunciation rules for common mathematical symbols. */
internal fun speakMathNotation(formula: String): String = formula
    .replace("×", " times ")
    .replace("÷", " divided by ")
    .replace("≤", " less than or equal to ")
    .replace("≥", " greater than or equal to ")
    .replace("≠", " not equal to ")
    .replace("≈", " approximately ")
    .replace("→", " tends to ")
    .replace("∞", " infinity ")
    .replace("π", " pi ")
    .replace("√", " square root of ")
    .replace(Regex("\\^\\s*([0-9]+)"), " to the power of $1")
    .replace(Regex("\\s*/\\s*"), " divided by ")
    .replace(Regex("\\s*=\\s*"), " equals ")
    .replace(Regex("\\s*\\+\\s*"), " plus ")
    .replace(Regex("\\s*-\\s*"), " minus ")
    .replace(Regex("\\s+"), " ")
    .trim()
