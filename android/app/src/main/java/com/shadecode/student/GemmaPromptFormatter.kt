package com.shadecode.student

/**
 * Formats a user message using Gemma's turn-based chat template.
 * Real line-feed characters are required between the role markers.
 */
internal fun formatGemmaPrompt(prompt: String): String =
    "<start_of_turn>user\n$prompt<end_of_turn>\n<start_of_turn>model\n"
