package com.shadecode.student.desktop

import com.sun.jna.platform.win32.Crypt32Util
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

/**
 * Minimal refresh-session material. Access tokens are intentionally memory-only.
 * Never add passwords or access tokens to this persisted record.
 */
internal data class StoredLearnerCredentials(
    val refreshToken: String,
    val learnerId: String,
    val email: String,
) {
    init {
        require(refreshToken.isNotBlank()) { "Refresh token must not be blank" }
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        require(email.isNotBlank()) { "Email must not be blank" }
    }

    override fun toString(): String =
        "StoredLearnerCredentials(learnerId=$learnerId, email=$email, refreshToken=[REDACTED])"
}

/** Boundary around an operating-system data protection facility. */
internal interface CredentialProtector {
    fun protect(plaintext: ByteArray): ByteArray
    fun unprotect(ciphertext: ByteArray): ByteArray
}

/**
 * Windows DPAPI adapter. The default protection scope is the current Windows
 * user; the UI-forbidden flag prevents interactive credential prompts.
 *
 * This class must only be constructed on Windows. There is deliberately no
 * plaintext, machine-wide or cross-platform fallback.
 */
internal class WindowsDpapiCredentialProtector : CredentialProtector {
    init {
        check(System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
            "Windows DPAPI credential protection is available only on Windows."
        }
    }

    override fun protect(plaintext: ByteArray): ByteArray =
        Crypt32Util.cryptProtectData(plaintext, CRYPTPROTECT_UI_FORBIDDEN)

    override fun unprotect(ciphertext: ByteArray): ByteArray =
        Crypt32Util.cryptUnprotectData(ciphertext, CRYPTPROTECT_UI_FORBIDDEN)

    private companion object {
        // WinCrypt.CRYPTPROTECT_UI_FORBIDDEN: do not display credential UI.
        const val CRYPTPROTECT_UI_FORBIDDEN = 0x1
    }
}

/**
 * Stores only DPAPI-protected refresh credentials. Temporary files contain
 * ciphertext only and are atomically moved into place where supported.
 */
internal class ProtectedCredentialVault(
    private val root: Path,
    private val protector: CredentialProtector,
) {
    private val credentialFile: Path
        get() = root.resolve("credentials").resolve("supabase-session.dpapi")

    suspend fun save(credentials: StoredLearnerCredentials) = withContext(Dispatchers.IO) {
        val plaintext = encode(credentials)
        val protectedBytes = try {
            protector.protect(plaintext)
        } finally {
            plaintext.fill(0)
        }
        try {
            require(protectedBytes.isNotEmpty()) { "Credential protection returned empty data." }
            writeAtomically(protectedBytes)
        } finally {
            protectedBytes.fill(0)
        }
    }

    suspend fun load(): StoredLearnerCredentials? = withContext(Dispatchers.IO) {
        val path = credentialFile
        if (!Files.exists(path)) return@withContext null
        val fileSize = Files.size(path)
        require(fileSize in 1..MAX_PROTECTED_BYTES.toLong()) {
            "Protected credential record has an invalid size."
        }
        val encrypted = Files.readAllBytes(path)
        try {
            val plaintext = protector.unprotect(encrypted)
            try {
                decode(plaintext)
            } finally {
                plaintext.fill(0)
            }
        } finally {
            encrypted.fill(0)
        }
    }

    /** Clear credentials only when the protected record belongs to this learner. */
    suspend fun clearForLearner(learnerId: String): Boolean = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        val stored = runCatching { load() }.getOrElse { return@withContext false }
        if (stored == null || stored.learnerId != learnerId) return@withContext true
        runCatching {
            Files.deleteIfExists(credentialFile)
            credentialFile.parent?.let { parent ->
                if (Files.isDirectory(parent)) runCatching { Files.delete(parent) }
            }
        }.isSuccess
    }

    suspend fun clear() = withContext(Dispatchers.IO) {
        Files.deleteIfExists(credentialFile)
        credentialFile.parent?.let { parent ->
            if (Files.isDirectory(parent)) {
                runCatching { Files.delete(parent) }
            }
        }
    }

    private fun writeAtomically(bytes: ByteArray) {
        val target = credentialFile
        val parent = target.parent
        Files.createDirectories(parent)
        val temporary = Files.createTempFile(parent, ".shadecode-credential-", ".tmp")
        try {
            Files.write(temporary, bytes)
            try {
                Files.move(temporary, target, ATOMIC_MOVE, REPLACE_EXISTING)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(temporary, target, REPLACE_EXISTING)
            }
        } finally {
            Files.deleteIfExists(temporary)
        }
    }

    private fun encode(credentials: StoredLearnerCredentials): ByteArray {
        val bytes = ByteArrayOutputStream()
        DataOutputStream(bytes).use { output ->
            output.write(MAGIC)
            output.writeInt(FORMAT_VERSION)
            output.writeBoundedString(credentials.refreshToken)
            output.writeBoundedString(credentials.learnerId)
            output.writeBoundedString(credentials.email)
        }
        return bytes.toByteArray()
    }

    private fun decode(bytes: ByteArray): StoredLearnerCredentials =
        DataInputStream(ByteArrayInputStream(bytes)).use { input ->
            val magic = ByteArray(MAGIC.size)
            input.readFully(magic)
            require(magic.contentEquals(MAGIC)) { "Invalid protected credential record." }
            require(input.readInt() == FORMAT_VERSION) { "Unsupported protected credential version." }
            val result = StoredLearnerCredentials(
                refreshToken = input.readBoundedString(),
                learnerId = input.readBoundedString(),
                email = input.readBoundedString(),
            )
            require(input.available() == 0) { "Unexpected data in protected credential record." }
            result
        }

    private fun DataOutputStream.writeBoundedString(value: String) {
        val encoded = value.toByteArray(Charsets.UTF_8)
        require(encoded.size in 1..MAX_FIELD_BYTES) { "Credential field has an invalid size." }
        writeInt(encoded.size)
        write(encoded)
    }

    private fun DataInputStream.readBoundedString(): String {
        val size = readInt()
        require(size in 1..MAX_FIELD_BYTES) { "Credential field has an invalid size." }
        val encoded = ByteArray(size)
        readFully(encoded)
        return encoded.toString(Charsets.UTF_8)
    }

    companion object {
        private const val FORMAT_VERSION = 1
        private const val MAX_FIELD_BYTES = 16 * 1024
        private const val MAX_PROTECTED_BYTES = 128 * 1024
        private val MAGIC = byteArrayOf(0x53, 0x43, 0x43, 0x52) // "SCCR"
    }
}
