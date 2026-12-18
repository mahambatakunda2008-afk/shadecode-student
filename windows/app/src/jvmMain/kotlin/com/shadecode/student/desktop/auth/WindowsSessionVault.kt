package com.shadecode.student.desktop.auth

import com.sun.jna.platform.win32.Crypt32Util
import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption

/**
 * Persists the signed-in session using Windows DPAPI, bound to the current
 * Windows user profile. Tokens are never written to learner SQLite.
 */
class WindowsSessionVault(private val directory: Path) {
    private val sessionFile = directory.resolve("session.dpapi")

    fun save(session: DesktopAuthSession) {
        requireWindows()
        require(session.userId.isNotBlank() && session.accessToken.isNotBlank() && session.refreshToken.isNotBlank()) {
            "A complete authenticated session is required."
        }
        Files.createDirectories(directory)
        val plain = JSONObject()
            .put("user_id", session.userId)
            .put("email", session.email)
            .put("access_token", session.accessToken)
            .put("refresh_token", session.refreshToken)
            .put("expires_at", session.expiresAtEpochSeconds)
            .toString()
            .toByteArray(Charsets.UTF_8)
        val encrypted = Crypt32Util.cryptProtectData(plain)
        plain.fill(0)
        val temporary = Files.createTempFile(directory, "session-", ".tmp")
        try {
            Files.write(temporary, encrypted, StandardOpenOption.TRUNCATE_EXISTING)
            Files.move(temporary, sessionFile, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        } finally {
            encrypted.fill(0)
            Files.deleteIfExists(temporary)
        }
    }

    fun load(): DesktopAuthSession? {
        requireWindows()
        if (!Files.isRegularFile(sessionFile)) return null
        val encrypted = Files.readAllBytes(sessionFile)
        val plain = try {
            Crypt32Util.cryptUnprotectData(encrypted)
        } catch (error: Exception) {
            throw IllegalStateException("The saved Windows session cannot be unlocked for this user.", error)
        } finally {
            encrypted.fill(0)
        }
        return try {
            val json = JSONObject(String(plain, Charsets.UTF_8))
            DesktopAuthSession(
                userId = json.getString("user_id"),
                email = json.optString("email"),
                accessToken = json.getString("access_token"),
                refreshToken = json.getString("refresh_token"),
                expiresAtEpochSeconds = json.optLong("expires_at", 0L),
            )
        } finally {
            plain.fill(0)
        }
    }

    fun clear() {
        requireWindows()
        Files.deleteIfExists(sessionFile)
    }

    private fun requireWindows() {
        check(System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
            "Windows DPAPI session storage is available only on Windows."
        }
    }
}
