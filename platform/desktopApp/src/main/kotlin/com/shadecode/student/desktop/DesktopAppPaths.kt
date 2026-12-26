package com.shadecode.student.desktop

import java.nio.file.Path

/**
 * Resolves the private per-user data directory for the desktop application.
 * The path is deliberately separate from the install directory so upgrades do
 * not overwrite learner data and standard users do not need administrator rights.
 */
object DesktopAppPaths {
    fun dataDirectory(
        environment: Map<String, String> = System.getenv(),
        userHome: String = System.getProperty("user.home"),
        osName: String = System.getProperty("os.name"),
    ): Path {
        require(userHome.isNotBlank()) { "User home directory must not be blank" }

        val isWindows = osName.startsWith("Windows", ignoreCase = true)
        val base = if (isWindows) {
            environment["LOCALAPPDATA"]
                ?.takeIf { it.isNotBlank() }
                ?.let { Path.of(it) }
                ?: Path.of(userHome, "AppData", "Local")
        } else {
            Path.of(userHome, ".local", "share")
        }

        return base.resolve("Shadecode").resolve("Student").normalize()
    }
}
