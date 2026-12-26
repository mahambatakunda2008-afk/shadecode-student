package com.shadecode.student.desktop

import com.shadecode.student.core.LearnerSessionState
import com.shadecode.student.core.SessionUnavailableReason
import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SupabaseDesktopSessionProviderTest {
    @Test
    fun credentialTypesRedactSecretsFromStringOutput() {
        val tokens = tokens()
        val stored = StoredLearnerCredentials("refresh-private", "learner-1", "student@example.test")

        assertFalse(tokens.toString().contains("access-secret-1"))
        assertFalse(tokens.toString().contains("refresh-1"))
        assertFalse(stored.toString().contains("refresh-private"))
    }

    @Test
    fun authClientRejectsInsecureOrIncompleteEndpointConfiguration() {
        assertFailsWith<DesktopAuthException> {
            JdkSupabaseAuthClient("http://supabase.example.test", "anon-key")
        }
        assertFailsWith<DesktopAuthException> {
            JdkSupabaseAuthClient("https://supabase.example.test", "")
        }
    }

    @Test
    fun packagedSupabaseConfigurationIsUsedWhenRuntimeEnvironmentIsEmpty() {
        val client = JdkSupabaseAuthClient.fromEnvironment(
            environment = emptyMap(),
            packagedConfiguration = mapOf(
                "supabase.url" to "https://project.supabase.co",
                "supabase.anonKey" to "public-anon-key",
            ),
        )
        assertIs<JdkSupabaseAuthClient>(client)
    }

    @Test
    fun explicitRuntimeSupabaseConfigurationTakesPrecedenceOverPackagedValues() {
        assertFailsWith<DesktopAuthException> {
            JdkSupabaseAuthClient.fromEnvironment(
                environment = mapOf(
                    "NEXT_PUBLIC_SUPABASE_URL" to "http://insecure.example.test",
                    "NEXT_PUBLIC_SUPABASE_ANON_KEY" to "runtime-key",
                ),
                packagedConfiguration = mapOf(
                    "supabase.url" to "https://project.supabase.co",
                    "supabase.anonKey" to "public-anon-key",
                ),
            )
        }
    }

    @Test
    fun missingPackagedAndRuntimeSupabaseConfigurationFailsClosed() {
        assertFailsWith<DesktopAuthException> {
            JdkSupabaseAuthClient.fromEnvironment(
                environment = emptyMap(),
                packagedConfiguration = emptyMap(),
            )
        }
    }

    @Test
    fun signInPersistsOnlyProtectedRefreshCredentialAndReturnsIdentity() = withTempDirectory { root ->
        val client = FakeSupabaseAuthClient()
        val vault = testVault(root)
        val provider = SupabaseDesktopSessionProvider(client, vault)

        val state = runBlocking { provider.signIn("student@example.test", "never-persist-this-password") }

        assertEquals("student", assertIs<LearnerSessionState.SignedIn>(state).learner.displayName)
        assertEquals("never-persist-this-password", client.receivedPassword)
        assertEquals("refresh-1", runBlocking { vault.load() }?.refreshToken)
        val storedText = Files.readAllBytes(root.resolve("credentials/supabase-session.dpapi"))
            .toString(Charsets.ISO_8859_1)
        assertFalse(storedText.contains("access-secret-1"))
        assertFalse(storedText.contains("refresh-1"))
        assertFalse(storedText.contains("never-persist-this-password"))
    }

    @Test
    fun restoreRefreshesAndRotatesTheStoredCredential() = withTempDirectory { root ->
        val vault = testVault(root)
        runBlocking {
            vault.save(StoredLearnerCredentials("refresh-old", "learner-1", "student@example.test"))
        }
        val client = FakeSupabaseAuthClient().apply {
            refreshResult = tokens(access = "access-new", refresh = "refresh-new")
        }
        val provider = SupabaseDesktopSessionProvider(client, vault)

        val state = runBlocking { provider.currentState() }

        assertEquals("learner-1", assertIs<LearnerSessionState.SignedIn>(state).learner.id)
        assertEquals("refresh-old", client.receivedRefreshToken)
        assertEquals("refresh-new", runBlocking { vault.load() }?.refreshToken)
        assertEquals("access-new", runBlocking { provider.accessTokenFor("learner-1") })
    }

    @Test
    fun unauthorizedApiRefreshRotatesTokenAndIgnoresLateOldTokenFailures() = withTempDirectory { root ->
        val client = FakeSupabaseAuthClient().apply {
            refreshResult = tokens(access = "access-rotated", refresh = "refresh-rotated")
        }
        val vault = testVault(root)
        val provider = SupabaseDesktopSessionProvider(client, vault)
        runBlocking { provider.signIn("student@example.test", "password") }

        val refreshed = runBlocking {
            provider.refreshAfterUnauthorized("learner-1", "access-secret-1")
        }
        val staleRetry = runBlocking {
            provider.refreshAfterUnauthorized("learner-1", "access-secret-1")
        }

        assertEquals("access-rotated", refreshed)
        assertEquals("access-rotated", staleRetry)
        assertEquals(1, client.refreshCalls)
        assertEquals("refresh-rotated", runBlocking { vault.load() }?.refreshToken)
    }

    @Test
    fun networkFailureKeepsProtectedSessionForRetry() = withTempDirectory { root ->
        val vault = testVault(root)
        runBlocking { vault.save(StoredLearnerCredentials("refresh-old", "learner-1", "student@example.test")) }
        val client = FakeSupabaseAuthClient().apply {
            refreshFailure = DesktopAuthException(DesktopAuthFailure.NETWORK)
        }
        val provider = SupabaseDesktopSessionProvider(client, vault)

        val state = runBlocking { provider.currentState() }

        assertEquals(
            SessionUnavailableReason.NETWORK,
            assertIs<LearnerSessionState.Unavailable>(state).reason,
        )
        assertEquals("refresh-old", runBlocking { vault.load() }?.refreshToken)
    }

    @Test
    fun rejectedRefreshClearsCredentialAndReportsExpiredSession() = withTempDirectory { root ->
        val vault = testVault(root)
        runBlocking { vault.save(StoredLearnerCredentials("revoked-refresh", "learner-1", "student@example.test")) }
        val client = FakeSupabaseAuthClient().apply {
            refreshFailure = DesktopAuthException(DesktopAuthFailure.REJECTED)
        }
        val provider = SupabaseDesktopSessionProvider(client, vault)

        val state = runBlocking { provider.currentState() }

        assertEquals(
            SessionUnavailableReason.EXPIRED,
            assertIs<LearnerSessionState.Unavailable>(state).reason,
        )
        assertNull(runBlocking { vault.load() })
    }

    @Test
    fun refreshForDifferentLearnerIsRejectedAndStoredCredentialIsCleared() = withTempDirectory { root ->
        val vault = testVault(root)
        runBlocking { vault.save(StoredLearnerCredentials("refresh-old", "learner-1", "student@example.test")) }
        val client = FakeSupabaseAuthClient().apply {
            refreshResult = tokens(learner = "learner-2", refresh = "attacker-refresh")
        }
        val provider = SupabaseDesktopSessionProvider(client, vault)

        val state = runBlocking { provider.currentState() }

        assertEquals(
            SessionUnavailableReason.UNKNOWN,
            assertIs<LearnerSessionState.Unavailable>(state).reason,
        )
        assertNull(runBlocking { vault.load() })
        assertNull(runBlocking { provider.accessTokenFor("learner-2") })
    }

    @Test
    fun signOutClearsInMemoryAndPersistedSession() = withTempDirectory { root ->
        val vault = testVault(root)
        val provider = SupabaseDesktopSessionProvider(FakeSupabaseAuthClient(), vault)
        runBlocking { provider.signIn("student@example.test", "password") }

        runBlocking { provider.signOut() }

        assertNull(runBlocking { vault.load() })
        assertNull(runBlocking { provider.accessTokenFor("learner-1") })
        assertIs<LearnerSessionState.SignedOut>(runBlocking { provider.currentState() })
    }

    @Test
    fun invalidSignInCredentialsHaveAnExplicitState() = withTempDirectory { root ->
        val client = FakeSupabaseAuthClient().apply {
            signInFailure = DesktopAuthException(DesktopAuthFailure.REJECTED)
        }
        val provider = SupabaseDesktopSessionProvider(client, testVault(root))

        val state = runBlocking { provider.signIn("student@example.test", "wrong-password") }

        assertEquals(
            SessionUnavailableReason.INVALID_CREDENTIALS,
            assertIs<LearnerSessionState.Unavailable>(state).reason,
        )
        assertTrue(client.receivedPassword == "wrong-password")
    }

    private inner class FakeSupabaseAuthClient : SupabaseAuthClient {
        var receivedPassword: String? = null
        var receivedRefreshToken: String? = null
        var refreshCalls: Int = 0
        var signInFailure: DesktopAuthException? = null
        var refreshFailure: DesktopAuthException? = null
        var signInResult = tokens()
        var refreshResult = tokens()

        override fun signIn(email: String, password: String): DesktopAuthTokens {
            receivedPassword = password
            signInFailure?.let { throw it }
            return signInResult
        }

        override fun refresh(refreshToken: String, fallbackEmail: String): DesktopAuthTokens {
            refreshCalls += 1
            receivedRefreshToken = refreshToken
            refreshFailure?.let { throw it }
            return refreshResult
        }
    }

    private fun tokens(
        learner: String = "learner-1",
        access: String = "access-secret-1",
        refresh: String = "refresh-1",
    ) = DesktopAuthTokens(
        accessToken = access,
        refreshToken = refresh,
        learnerId = learner,
        email = "student@example.test",
        displayName = "student",
    )

    private fun testVault(root: java.nio.file.Path) =
        ProtectedCredentialVault(root, TestCredentialProtector())

    private class TestCredentialProtector : CredentialProtector {
        // Test-only reversible envelope. Never use this as application encryption.
        override fun protect(plaintext: ByteArray): ByteArray =
            byteArrayOf(0x54, 0x45, 0x53, 0x54) + plaintext.reversedArray()

        override fun unprotect(ciphertext: ByteArray): ByteArray {
            require(ciphertext.size > 4)
            require(ciphertext.copyOfRange(0, 4).contentEquals(byteArrayOf(0x54, 0x45, 0x53, 0x54)))
            return ciphertext.copyOfRange(4, ciphertext.size).reversedArray()
        }
    }

    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-session-provider-test")
        try {
            block(root)
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
