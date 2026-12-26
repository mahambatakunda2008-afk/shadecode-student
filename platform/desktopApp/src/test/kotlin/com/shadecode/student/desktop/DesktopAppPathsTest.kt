package com.shadecode.student.desktop

import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals

class DesktopAppPathsTest {
    @Test
    fun usesLocalAppDataOnWindows() {
        val actual = DesktopAppPaths.dataDirectory(
            environment = mapOf("LOCALAPPDATA" to "C:\\Users\\Student\\AppData\\Local"),
            userHome = "C:\\Users\\Student",
            osName = "Windows 11",
        )

        assertEquals(
            Path.of("C:\\Users\\Student\\AppData\\Local", "Shadecode", "Student"),
            actual,
        )
    }

    @Test
    fun fallsBackToWindowsLocalAppDataLocationWhenEnvironmentIsMissing() {
        val actual = DesktopAppPaths.dataDirectory(
            environment = emptyMap(),
            userHome = "C:\\Users\\Student",
            osName = "Windows 11",
        )

        assertEquals(
            Path.of("C:\\Users\\Student", "AppData", "Local", "Shadecode", "Student"),
            actual,
        )
    }

    @Test
    fun usesUserLocalShareDirectoryOutsideWindows() {
        val actual = DesktopAppPaths.dataDirectory(
            environment = emptyMap(),
            userHome = "/home/student",
            osName = "Linux",
        )

        assertEquals(Path.of("/home/student/.local/share/Shadecode/Student"), actual)
    }
}
