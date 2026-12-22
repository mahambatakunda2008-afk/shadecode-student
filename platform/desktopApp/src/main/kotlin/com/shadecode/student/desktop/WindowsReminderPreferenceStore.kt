package com.shadecode.student.desktop

import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest

/**
 * Learner-scoped, device-local consent for Windows background study notifications.
 * Missing preference files always mean disabled.
 */
internal class WindowsReminderPreferenceStore(private val root: Path) {
    @Synchronized
    fun isEnabled(learnerId: String): Boolean {
        require(learnerId.isNotBlank())
        val file = preferencePath(learnerId)
        if (!Files.isRegularFile(file)) return false
        return runCatching {
            JSONObject(Files.readString(file)).optBoolean("backgroundNotificationsEnabled", false)
        }.getOrDefault(false)
    }

    @Synchronized
    fun setEnabled(learnerId: String, enabled: Boolean) {
        require(learnerId.isNotBlank())
        Files.createDirectories(root)
        val target = preferencePath(learnerId)
        val temporary = Files.createTempFile(root, "reminder-preference-", ".tmp")
        try {
            Files.writeString(
                temporary,
                JSONObject()
                    .put("backgroundNotificationsEnabled", enabled)
                    .toString(),
            )
            try {
                Files.move(temporary, target, ATOMIC_MOVE, REPLACE_EXISTING)
            } catch (_: java.nio.file.AtomicMoveNotSupportedException) {
                Files.move(temporary, target, REPLACE_EXISTING)
            }
        } finally {
            Files.deleteIfExists(temporary)
        }
    }

    internal fun preferencePathForTest(learnerId: String): Path = preferencePath(learnerId)

    private fun preferencePath(learnerId: String): Path {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(learnerId.toByteArray(Charsets.UTF_8))
            .take(16)
            .joinToString("") { "%02x".format(it) }
        return root.resolve("$digest.json")
    }
}
