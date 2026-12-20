package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** Platform implementation of the versioned Cortex conversation contract (contracts/v1). */
enum class NativeCortexTeachingStyle(val wireValue: String) {
    GUIDED("Guided"),
    CASUAL("Casual"),
    DEEP_LEARNING("Deep Learning"),
    SOCRATIC("Socratic");

    companion object {
        fun fromWire(value: String): NativeCortexTeachingStyle =
            entries.firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("Unknown Cortex teaching style.")
    }
}

enum class NativeCortexExecutionMode(val wireValue: String) {
    LOCAL("local"),
    CLOUD("cloud"),
    CACHED("cached");

    companion object {
        fun fromWire(value: String): NativeCortexExecutionMode =
            entries.firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("Unknown Cortex execution mode.")
    }
}

data class NativeCortexChatMessage(
    val role: String,
    val content: String,
)

data class NativeCortexCapabilities(
    val localModelAvailable: Boolean,
    val networkAvailable: Boolean,
)

data class NativeCortexChatRequest(
    val requestId: String = UUID.randomUUID().toString(),
    val style: NativeCortexTeachingStyle = NativeCortexTeachingStyle.GUIDED,
    val messages: List<NativeCortexChatMessage>,
    val capabilities: NativeCortexCapabilities? = null,
) {
    fun validate() {
        require(runCatching { UUID.fromString(requestId) }.isSuccess) { "A valid request ID is required." }
        require(messages.isNotEmpty() && messages.size <= MAX_MESSAGES) { "Provide between 1 and $MAX_MESSAGES messages." }
        messages.forEach { message ->
            require(message.role == "user" || message.role == "assistant") { "Only user and assistant messages are accepted." }
            require(message.content.isNotBlank() && message.content.length <= MAX_MESSAGE_CHARS) {
                "A message is empty or exceeds $MAX_MESSAGE_CHARS characters."
            }
        }
        require(messages.last().role == "user") { "The latest message must be from the user." }
    }

    fun toJson(): JSONObject {
        validate()
        val turns = JSONArray()
        messages.forEach { turns.put(JSONObject().put("role", it.role).put("content", it.content)) }
        val result = JSONObject()
            .put("contractVersion", CONTRACT_VERSION)
            .put("requestId", requestId)
            .put("style", style.wireValue)
            .put("messages", turns)
        capabilities?.let {
            result.put("capabilities", JSONObject()
                .put("localModelAvailable", it.localModelAvailable)
                .put("networkAvailable", it.networkAvailable))
        }
        return result
    }

    companion object {
        fun parse(json: JSONObject): NativeCortexChatRequest {
            require(json.optInt("contractVersion", -1) == CONTRACT_VERSION) { "Unsupported Cortex contract version." }
            val requestId = json.optString("requestId")
            val style = NativeCortexTeachingStyle.fromWire(json.optString("style", "Guided"))
            val source = json.optJSONArray("messages")
                ?: throw IllegalArgumentException("Conversation messages are required.")
            val messages = buildList {
                for (index in 0 until source.length()) {
                    val item = source.optJSONObject(index)
                        ?: throw IllegalArgumentException("Invalid conversation message.")
                    add(NativeCortexChatMessage(item.optString("role"), item.optString("content")))
                }
            }
            val caps = json.optJSONObject("capabilities")?.let {
                NativeCortexCapabilities(
                    localModelAvailable = it.optBoolean("localModelAvailable", false),
                    networkAvailable = it.optBoolean("networkAvailable", false),
                )
            }
            return NativeCortexChatRequest(requestId, style, messages, caps).also { it.validate() }
        }
    }
}

data class NativeCortexChatResponse(
    val requestId: String,
    val reply: String,
    val mode: NativeCortexExecutionMode,
    val provider: String? = null,
    val model: String? = null,
    val offline: Boolean? = null,
) {
    fun validate(expectedRequestId: String) {
        require(requestId == expectedRequestId) { "Cortex response does not match this request." }
        require(reply.isNotBlank() && reply.length <= MAX_REPLY_CHARS) { "Cortex returned an invalid reply." }
        require(mode != NativeCortexExecutionMode.CLOUD || offline != true) {
            "A cloud response cannot be marked as offline."
        }
    }

    companion object {
        fun parse(json: JSONObject, expectedRequestId: String): NativeCortexChatResponse {
            require(json.optInt("contractVersion", -1) == CONTRACT_VERSION) { "Unsupported Cortex response version." }
            val execution = json.optJSONObject("execution")
                ?: throw IllegalArgumentException("Cortex execution metadata is missing.")
            return NativeCortexChatResponse(
                requestId = json.optString("requestId"),
                reply = json.optString("reply"),
                mode = NativeCortexExecutionMode.fromWire(execution.optString("mode")),
                provider = execution.optString("provider").takeIf { it.isNotBlank() },
                model = execution.optString("model").takeIf { it.isNotBlank() },
                offline = if (execution.has("offline")) execution.optBoolean("offline") else null,
            ).also { it.validate(expectedRequestId) }
        }
    }
}

data class NativeCortexError(
    val requestId: String,
    val code: String,
    val message: String,
    val retryable: Boolean,
) {
    companion object {
        fun parse(json: JSONObject, expectedRequestId: String): NativeCortexError {
            require(json.optInt("contractVersion", -1) == CONTRACT_VERSION) { "Unsupported Cortex error version." }
            val error = json.optJSONObject("error")
                ?: throw IllegalArgumentException("Cortex error details are missing.")
            val requestId = json.optString("requestId")
            require(requestId == expectedRequestId) { "Cortex error does not match this request." }
            val code = error.optString("code")
            require(code in ERROR_CODES) { "Unknown Cortex error code." }
            val message = error.optString("message").trim()
            require(message.isNotEmpty() && message.length <= 500) { "Invalid Cortex error message." }
            return NativeCortexError(requestId, code, message, error.optBoolean("retryable"))
        }
    }
}

private const val CONTRACT_VERSION = 1
private const val MAX_MESSAGES = 24
private const val MAX_MESSAGE_CHARS = 8_000
private const val MAX_REPLY_CHARS = 30_000
private val ERROR_CODES = setOf(
    "unauthorized", "invalid_request", "rate_limited",
    "provider_unavailable", "service_unavailable", "method_not_allowed", "timeout", "internal_error",
)
