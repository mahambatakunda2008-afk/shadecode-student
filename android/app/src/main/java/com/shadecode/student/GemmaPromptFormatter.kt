package com.shadecode.student

/**
 * Formats a bounded user message using Gemma's turn-based chat template.
 * Real line-feed characters are required between the role markers.
 */
internal fun formatGemmaPrompt(prompt: String, maxPromptChars: Int = Int.MAX_VALUE): String {
    require(maxPromptChars >= 0) { "maxPromptChars must not be negative" }
    val boundedPrompt = prompt.take(maxPromptChars)
    return "<start_of_turn>user\n$boundedPrompt<end_of_turn>\n<start_of_turn>model\n"
}
