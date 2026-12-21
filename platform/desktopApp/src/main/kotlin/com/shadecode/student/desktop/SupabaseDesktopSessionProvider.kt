package com.shadecode.student.desktop

import com.shadecode.student.core.LearnerIdentity
import com.shadecode.student.core.LearnerSessionProvider
import com.shadecode.student.core.LearnerSessionState
import com.shadecode.student.core.SessionUnavailableReason
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL

/** Auth material stays inside the desktop platform module, never in shared UI state. */
internal data class DesktopAuthTokens(
    val accessToken: String,
    val refreshToken: String,
    val learnerId: String,
    val email: String,
    val displayName: String,
) {
    init {
        require(accessToken.isNotBlank())
        require(refreshToken.isNotBlank())
        require(learnerId.isNotBlank())
        require(email.isNotBlank())
        require(displayName.isNotBlank())
    }

    fun identity() = LearnerIdentity(learnerId, displayName)

    fun persistedCredentials() = StoredLearnerCredentials(refreshToken, learnerId, email)

    override fun toString(): String =
        "DesktopAuthTokens(learnerId=$learnerId, email=$email, accessToken=[REDACTED], refreshToken=[REDACTED])"
}

internal enum class DesktopAuthFailure {
    CONFIGURATION,
    NETWORK,
    REJECTED,
    UNKNOWN,
}

internal class DesktopAuthException(
    val failure: DesktopAuthFailure,
    cause: Throwable? = null,
) : Exception("Desktop authentication request failed.", cause)

/** Synchronous protocol boundary; callers execute it on Dispatchers.IO. */
internal interface SupabaseAuthClient {
    fun signIn(email: String, password: String): DesktopAuthTokens
    fun refresh(refreshToken: String, fallbackEmail: String): DesktopAuthTokens
}

/**
 * Supabase Auth password and refresh grants. Response bodies and credentials are
 * deliberately never included in exceptions or diagnostics.
 */
internal class JdkSupabaseAuthClient(
    baseUrl: String,
    private val anonKey: String,
) : SupabaseAuthClient {
    private val normalizedBaseUrl: String

    init {
        val uri = runCatching { URI(baseUrl.trim().trimEnd('/')) }.getOrNull()
        if (
            anonKey.isBlank() ||
            anonKey.contains('\r') ||
            anonKey.contains('\n') ||
            uri == null ||
            uri.scheme != "https" ||
            uri.host.isNullOrBlank() ||
            uri.rawUserInfo != null ||
            (!uri.rawPath.isNullOrEmpty() && uri.rawPath != "/") ||
            uri.rawQuery != null ||
            uri.rawFragment != null
        ) {
            throw DesktopAuthException(DesktopAuthFailure.CONFIGURATION)
        }
        normalizedBaseUrl = uri.toASCIIString()
    }

    override fun signIn(email: String, password: String): DesktopAuthTokens {
        if (email.isBlank() || password.isBlank()) {
            throw DesktopAuthException(DesktopAuthFailure.REJECTED)
        }
        val body = JSONObject()
            .put("email", email.trim())
            .put("password", password)
        return request("password", body, email.trim())
    }

    override fun refresh(refreshToken: String, fallbackEmail: String): DesktopAuthTokens {
        if (refreshToken.isBlank()) {
            throw DesktopAuthException(DesktopAuthFailure.REJECTED)
        }
        val body = JSONObject().put("refresh_token", refreshToken)
        return request("refresh_token", body, fallbackEmail)
    }

    private fun request(
        grantType: String,
        body: JSONObject,
        fallbackEmail: String,
    ): DesktopAuthTokens {
        val connection = try {
            (URL("$normalizedBaseUrl/auth/v1/token?grant_type=$grantType").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                instanceFollowRedirects = false
                doOutput = true
                setRequestProperty("apikey", anonKey)
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
            }
        } catch (error: Exception) {
            throw DesktopAuthException(DesktopAuthFailure.CONFIGURATION, error)
        }

        try {
            connection.outputStream.use { output ->
                output.write(body.toString().toByteArray(Charsets.UTF_8))
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val responseText = stream?.use { input ->
                val bytes = input.readNBytes(MAX_RESPONSE_BYTES + 1)
                if (bytes.size > MAX_RESPONSE_BYTES) {
                    throw DesktopAuthException(DesktopAuthFailure.UNKNOWN)
                }
                bytes.toString(Charsets.UTF_8)
            }.orEmpty()

            if (status !in 200..299) {
                val failure = when {
                    status == 400 || status == 401 -> DesktopAuthFailure.REJECTED
                    status == 429 || status >= 500 -> DesktopAuthFailure.NETWORK
                    else -> DesktopAuthFailure.UNKNOWN
                }
                throw DesktopAuthException(failure)
            }

            val json = runCatching { JSONObject(responseText) }
                .getOrElse { throw DesktopAuthException(DesktopAuthFailure.UNKNOWN) }
            val user = json.optJSONObject("user")
                ?: throw DesktopAuthException(DesktopAuthFailure.UNKNOWN)
            val userId = user.optString("id")
            val email = user.optString("email").ifBlank { fallbackEmail }
            val metadata = user.optJSONObject("user_metadata")
            val displayName = metadata?.optString("full_name").orEmpty()
                .ifBlank { email.substringBefore("@") }
                .ifBlank { "Student" }

            return try {
                DesktopAuthTokens(
                    accessToken = json.optString("access_token"),
                    refreshToken = json.optString("refresh_token"),
                    learnerId = userId,
                    email = email,
                    displayName = displayName,
                )
            } catch (error: IllegalArgumentException) {
                throw DesktopAuthException(DesktopAuthFailure.UNKNOWN, error)
            }
        } catch (error: DesktopAuthException) {
            throw error
        } catch (error: IOException) {
            throw DesktopAuthException(DesktopAuthFailure.NETWORK, error)
        } catch (error: Exception) {
            throw DesktopAuthException(DesktopAuthFailure.UNKNOWN, error)
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        private const val CONNECT_TIMEOUT_MS = 10_000
        private const val READ_TIMEOUT_MS = 15_000
        private const val MAX_RESPONSE_BYTES = 1024 * 1024

        fun fromEnvironment(
            environment: Map<String, String> = System.getenv(),
            packagedConfiguration: Map<String, String> = loadPackagedConfiguration(),
        ): JdkSupabaseAuthClient = JdkSupabaseAuthClient(
            baseUrl = environment["NEXT_PUBLIC_SUPABASE_URL"]
                ?.takeIf { it.isNotBlank() }
                ?: packagedConfiguration["supabase.url"].orEmpty(),
            anonKey = environment["NEXT_PUBLIC_SUPABASE_ANON_KEY"]
                ?.takeIf { it.isNotBlank() }
                ?: packagedConfiguration["supabase.anonKey"].orEmpty(),
        )

        private fun loadPackagedConfiguration(): Map<String, String> {
            val properties = java.util.Properties()
            JdkSupabaseAuthClient::class.java
                .getResourceAsStream("/shadecode-supabase.properties")
                ?.use { stream -> properties.load(stream) }
            return mapOf(
                "supabase.url" to properties.getProperty("supabase.url").orEmpty(),
                "supabase.anonKey" to properties.getProperty("supabase.anonKey").orEmpty(),
            )
        }
    }
}

/**
 * Session lifecycle coordinator. A mutex serializes sign-in, restore/refresh and
 * sign-out so a late refresh cannot resurrect a session after sign-out.
 */
internal interface DesktopProgressSession {
    suspend fun refreshAfterUnauthorized(learnerId: String, rejectedAccessToken: String): String?
    suspend fun accessTokenFor(learnerId: String): String?
}

internal class SupabaseDesktopSessionProvider(
    private val authClient: SupabaseAuthClient,
    private val credentialVault: ProtectedCredentialVault,
) : LearnerSessionProvider, DesktopProgressSession {
    private val mutex = Mutex()
    private var activeTokens: DesktopAuthTokens? = null

    override suspend fun currentState(): LearnerSessionState = mutex.withLock {
        activeTokens?.let { return@withLock LearnerSessionState.SignedIn(it.identity()) }

        val stored = try {
            credentialVault.load()
        } catch (_: Exception) {
            return@withLock LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
        } ?: return@withLock LearnerSessionState.SignedOut

        val refreshed = try {
            withContext(Dispatchers.IO) {
                authClient.refresh(stored.refreshToken, stored.email)
            }
        } catch (error: DesktopAuthException) {
            if (error.failure == DesktopAuthFailure.REJECTED) {
                val cleared = runCatching { credentialVault.clear() }.isSuccess
                return@withLock if (cleared) {
                    LearnerSessionState.Unavailable(SessionUnavailableReason.EXPIRED)
                } else {
                    LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
                }
            }
            return@withLock error.toUnavailableState()
        } catch (_: Exception) {
            return@withLock LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
        }

        if (refreshed.learnerId != stored.learnerId) {
            runCatching { credentialVault.clear() }
            return@withLock LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
        }
        try {
            credentialVault.save(refreshed.persistedCredentials())
        } catch (_: Exception) {
            return@withLock LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
        }
        activeTokens = refreshed
        LearnerSessionState.SignedIn(refreshed.identity())
    }

    override suspend fun signIn(email: String, password: String): LearnerSessionState = mutex.withLock {
        val authenticated = try {
            withContext(Dispatchers.IO) { authClient.signIn(email, password) }
        } catch (error: DesktopAuthException) {
            return@withLock error.toSignInUnavailableState()
        } catch (_: Exception) {
            return@withLock LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
        }

        activeTokens = null
        try {
            credentialVault.clear()
            credentialVault.save(authenticated.persistedCredentials())
        } catch (_: Exception) {
            return@withLock LearnerSessionState.Unavailable(SessionUnavailableReason.UNKNOWN)
        }
        activeTokens = authenticated
        LearnerSessionState.SignedIn(authenticated.identity())
    }

    /** Erase the persisted and in-memory session only for the exact learner. */
    internal suspend fun eraseLearner(learnerId: String): Boolean = mutex.withLock {
        if (learnerId.isBlank()) return@withLock false
        val active = activeTokens
        if (active != null && active.learnerId != learnerId) {
            // A different learner is signed in; never clear their shared credential slot.
            return@withLock true
        }
        val cleared = credentialVault.clearForLearner(learnerId)
        if (cleared && active?.learnerId == learnerId) activeTokens = null
        cleared
    }

    override suspend fun signOut() {
        mutex.withLock {
            activeTokens = null
            credentialVault.clear()
        }
    }

    /**
     * Refreshes only the exact access token rejected by an authenticated API call.
     * If another request already rotated it, return the newer in-memory token.
     */
    override suspend fun refreshAfterUnauthorized(
        learnerId: String,
        rejectedAccessToken: String,
    ): String? = mutex.withLock {
        val current = activeTokens ?: return@withLock null
        if (current.learnerId != learnerId) return@withLock null
        if (current.accessToken != rejectedAccessToken) return@withLock current.accessToken

        val stored = try {
            credentialVault.load()
        } catch (_: Exception) {
            return@withLock null
        } ?: return@withLock null
        if (stored.learnerId != learnerId) return@withLock null

        val refreshed = try {
            withContext(Dispatchers.IO) {
                authClient.refresh(stored.refreshToken, stored.email)
            }
        } catch (error: DesktopAuthException) {
            if (error.failure == DesktopAuthFailure.REJECTED) {
                activeTokens = null
                runCatching { credentialVault.clear() }
            }
            return@withLock null
        } catch (_: Exception) {
            return@withLock null
        }

        if (refreshed.learnerId != learnerId) {
            activeTokens = null
            runCatching { credentialVault.clear() }
            return@withLock null
        }
        try {
            credentialVault.save(refreshed.persistedCredentials())
        } catch (_: Exception) {
            return@withLock null
        }
        activeTokens = refreshed
        refreshed.accessToken
    }

    /** Token access is restricted to platform networking code and is never exposed to UI. */
    override suspend fun accessTokenFor(learnerId: String): String? = mutex.withLock {
        activeTokens?.takeIf { it.learnerId == learnerId }?.accessToken
    }

    private fun DesktopAuthException.toUnavailableState(): LearnerSessionState.Unavailable =
        LearnerSessionState.Unavailable(
            when (failure) {
                DesktopAuthFailure.CONFIGURATION -> SessionUnavailableReason.CONFIGURATION
                DesktopAuthFailure.NETWORK -> SessionUnavailableReason.NETWORK
                DesktopAuthFailure.REJECTED -> SessionUnavailableReason.EXPIRED
                DesktopAuthFailure.UNKNOWN -> SessionUnavailableReason.UNKNOWN
            },
        )

    private fun DesktopAuthException.toSignInUnavailableState(): LearnerSessionState.Unavailable =
        LearnerSessionState.Unavailable(
            when (failure) {
                DesktopAuthFailure.CONFIGURATION -> SessionUnavailableReason.CONFIGURATION
                DesktopAuthFailure.NETWORK -> SessionUnavailableReason.NETWORK
                DesktopAuthFailure.REJECTED -> SessionUnavailableReason.INVALID_CREDENTIALS
                DesktopAuthFailure.UNKNOWN -> SessionUnavailableReason.UNKNOWN
            },
        )
}
