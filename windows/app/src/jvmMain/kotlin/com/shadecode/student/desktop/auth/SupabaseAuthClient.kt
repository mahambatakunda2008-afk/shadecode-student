package com.shadecode.student.desktop.auth

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets

/** Native Supabase password and refresh-token authentication. */
class SupabaseAuthClient(
    supabaseUrl: String,
    private val anonKey: String,
    private val connectTimeoutMs: Int = 12_000,
    private val readTimeoutMs: Int = 15_000,
) {
    private val baseUrl = supabaseUrl.trim().trimEnd('/')

    init {
        require(baseUrl.startsWith("https://")) { "A valid HTTPS Supabase URL is required." }
        require(anonKey.isNotBlank()) { "Supabase public anon key is not configured." }
    }

    fun signIn(email: String, password: CharArray): DesktopAuthSession {
        require(email.isNotBlank()) { "Enter your email address." }
        require(password.isNotEmpty()) { "Enter your password." }
        val body = JSONObject().put("email", email.trim()).put("password", String(password))
        return try {
            authenticate("/auth/v1/token?grant_type=password", body)
        } finally {
            password.fill('\u0000')
        }
    }

    fun refresh(session: DesktopAuthSession): DesktopAuthSession {
        require(session.refreshToken.isNotBlank()) { "This session cannot be refreshed. Sign in again." }
        return authenticate(
            "/auth/v1/token?grant_type=refresh_token",
            JSONObject().put("refresh_token", session.refreshToken),
        )
    }

    private fun authenticate(path: String, body: JSONObject): DesktopAuthSession {
        val json = JSONObject(request("POST", path, body.toString()))
        val user = json.optJSONObject("user")
            ?: throw IllegalStateException("Authentication response did not include a learner account.")
        val userId = user.optString("id").trim()
        val accessToken = json.optString("access_token")
        val refreshToken = json.optString("refresh_token")
        if (userId.isBlank() || accessToken.isBlank() || refreshToken.isBlank()) {
            throw IllegalStateException("Authentication response was incomplete. Please try again.")
        }
        return DesktopAuthSession(
            userId = userId,
            email = user.optString("email"),
            accessToken = accessToken,
            refreshToken = refreshToken,
            expiresAtEpochSeconds = json.optLong("expires_at", 0L),
        )
    }

    private fun request(method: String, path: String, body: String): String {
        val connection = (URL(baseUrl + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            setRequestProperty("apikey", anonKey)
            setRequestProperty("Authorization", "Bearer $anonKey")
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Accept", "application/json")
            doOutput = true
        }
        try {
            connection.outputStream.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val payload = stream?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                val message = runCatching {
                    val error = JSONObject(payload)
                    error.optString("msg")
                        .ifBlank { error.optString("message") }
                        .ifBlank { error.optString("error_description") }
                        .ifBlank { error.optString("error") }
                }.getOrNull()
                throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "Sign-in failed ($code).")
            }
            return payload
        } finally {
            connection.disconnect()
        }
    }
}

data class DesktopAuthSession(
    val userId: String,
    val email: String,
    val accessToken: String,
    val refreshToken: String,
    val expiresAtEpochSeconds: Long,
)
