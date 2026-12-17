package com.shadecode.student

import java.util.Locale

internal data class ShadecodeSpeechChunkRange(
    val startSample: Int,
    val endSampleExclusive: Int,
) {
    init {
        require(startSample >= 0 && endSampleExclusive > startSample)
    }
}

/**
 * The Omnilingual CTC export accepts audio shorter than 40 seconds. Use
 * 30-second windows with a half-second overlap to preserve boundary context.
 */
internal fun shadecodeSpeechChunkRanges(
    totalSamples: Int,
    sampleRateHz: Int,
): List<ShadecodeSpeechChunkRange> {
    require(totalSamples > 0)
    require(sampleRateHz in 8_000..48_000)
    val maxSamples = sampleRateHz * 30
    val overlapSamples = sampleRateHz / 2
    val ranges = mutableListOf<ShadecodeSpeechChunkRange>()
    var start = 0
    while (start < totalSamples) {
        val end = minOf(totalSamples, start + maxSamples)
        ranges += ShadecodeSpeechChunkRange(start, end)
        if (end == totalSamples) break
        start = end - overlapSamples
    }
    return ranges
}

/** Remove exact repeated words caused by the short overlap between chunks. */
internal fun shadecodeRemoveSpeechChunkOverlap(previous: String, current: String): String {
    val previousWords = previous.trim().split(Regex("\\s+")).filter(String::isNotBlank)
    val currentWords = current.trim().split(Regex("\\s+")).filter(String::isNotBlank)
    val maxOverlap = minOf(12, previousWords.size, currentWords.size)
    var overlap = 0
    for (candidate in maxOverlap downTo 1) {
        val left = previousWords.takeLast(candidate).map(::normalizedWord)
        val right = currentWords.take(candidate).map(::normalizedWord)
        if (left == right) {
            overlap = candidate
            break
        }
    }
    return currentWords.drop(overlap).joinToString(" ")
}

private fun normalizedWord(word: String): String =
    word.lowercase(Locale.ROOT).trim { !it.isLetterOrDigit() }
