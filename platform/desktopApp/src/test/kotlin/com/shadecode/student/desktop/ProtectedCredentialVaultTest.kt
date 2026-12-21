package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertContentEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ProtectedCredentialVaultTest {
    @Test
    fun windowsDpapiProtectsAndRestoresForCurrentUser() {
        if (!System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) return
        val protector = WindowsDpapiCredentialProtector()
        val plaintext = "dpapi-round-trip-test".toByteArray(Charsets.UTF_8)
        val encrypted = protector.protect(plaintext)
        try {
            assertFalse(encrypted.contentEquals(plaintext))
            assertContentEquals(plaintext, protector.unprotect(encrypted))
        } finally {
            plaintext.fill(0)
            encrypted.fill(0)
        }
    }

    @Test
    fun savesOnlyProtectedBytesAndRestoresRefreshCredentials() = withTempDirectory { root ->
        val protector = TestCredentialProtector()
        val vault = ProtectedCredentialVault(root, protector)
        val credentials = StoredLearnerCredentials(
            refreshToken = "refresh-secret-value",
            learnerId = "learner-123",
            email = "student@example.test",
        )

        runBlocking {
            vault.save(credentials)
            assertEquals(credentials, vault.load())
        }

        val stored = Files.readAllBytes(root.resolve("credentials/supabase-session.dpapi"))
        val storedText = stored.toString(Charsets.ISO_8859_1)
        assertFalse(storedText.contains(credentials.refreshToken))
        assertFalse(storedText.contains(credentials.learnerId))
        assertFalse(storedText.contains(credentials.email))
    }

    @Test
    fun clearRemovesProtectedCredentials() = withTempDirectory { root ->
        val vault = ProtectedCredentialVault(root, TestCredentialProtector())
        runBlocking {
            vault.save(StoredLearnerCredentials("refresh", "learner", "student@example.test"))
            vault.clear()
            assertNull(vault.load())
        }
        assertFalse(Files.exists(root.resolve("credentials/supabase-session.dpapi")))
    }

    @Test
    fun erasureClearsOnlyTheMatchingLearnersProtectedCredential() = withTempDirectory { root ->
        val vault = ProtectedCredentialVault(root, TestCredentialProtector())
        runBlocking {
            vault.save(StoredLearnerCredentials("refresh-a", "learner-a", "a@example.test"))
            assertTrue(vault.clearForLearner("learner-b"))
            assertEquals("learner-a", vault.load()?.learnerId)
            assertTrue(vault.clearForLearner("learner-a"))
            assertNull(vault.load())
        }
    }

    @Test
    fun corruptProtectedRecordFailsClosed() = withTempDirectory { root ->
        val vault = ProtectedCredentialVault(root, TestCredentialProtector())
        runBlocking {
            vault.save(StoredLearnerCredentials("refresh", "learner", "student@example.test"))
        }
        Files.write(root.resolve("credentials/supabase-session.dpapi"), byteArrayOf(1, 2, 3))

        val failure = runCatching { runBlocking { vault.load() } }.exceptionOrNull()
        assertNotNull(failure)
    }

    @Test
    fun replacementLeavesNoTemporaryCredentialFiles() = withTempDirectory { root ->
        val vault = ProtectedCredentialVault(root, TestCredentialProtector())
        runBlocking {
            vault.save(StoredLearnerCredentials("old-refresh", "learner", "student@example.test"))
            vault.save(StoredLearnerCredentials("new-refresh", "learner", "student@example.test"))
            assertEquals("new-refresh", vault.load()?.refreshToken)
        }
        Files.list(root.resolve("credentials")).use { files ->
            assertTrue(files.noneMatch { it.fileName.toString().endsWith(".tmp") })
        }
    }

    private class TestCredentialProtector : CredentialProtector {
        // Test-only reversible envelope. This is deliberately NOT encryption and
        // must never be used by the application composition root.
        override fun protect(plaintext: ByteArray): ByteArray =
            byteArrayOf(0x54, 0x45, 0x53, 0x54) + plaintext.reversedArray()

        override fun unprotect(ciphertext: ByteArray): ByteArray {
            require(ciphertext.size > 4)
            require(ciphertext.copyOfRange(0, 4).contentEquals(byteArrayOf(0x54, 0x45, 0x53, 0x54)))
            return ciphertext.copyOfRange(4, ciphertext.size).reversedArray()
        }
    }

    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-credential-vault-test")
        try {
            block(root)
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
