package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse

internal class WindowsSherpaRuntimeInstallerTest {
    @Test
    fun requiresExplicitRuntimeLicenceAcceptanceBeforeAnyDownload() = runBlocking {
        val root = Files.createTempDirectory("shadecode-runtime-installer-")
        var downloadAttempted = false
        try {
            val installer = WindowsSherpaRuntimeInstaller(root) {
                downloadAttempted = true
                error("Download must not run before acceptance.")
            }

            assertFailsWith<IllegalArgumentException> {
                installer.install(runtimeLicenceAccepted = false)
            }
            assertFalse(downloadAttempted)
        } finally {
            deleteTree(root)
        }
    }

    @Test
    fun refusesUnsupportedPlatformWithoutStartingDownload() = runBlocking {
        val root = Files.createTempDirectory("shadecode-runtime-installer-")
        var downloadAttempted = false
        try {
            val installer = WindowsSherpaRuntimeInstaller(root) {
                downloadAttempted = true
                error("Download must not run on an unsupported platform.")
            }

            if (!System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
                assertFailsWith<IllegalArgumentException> {
                    installer.install(runtimeLicenceAccepted = true)
                }
                assertFalse(downloadAttempted)
            }
        } finally {
            deleteTree(root)
        }
    }

    private fun deleteTree(root: Path) {
        Files.walk(root).use { paths ->
            paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
        }
    }
}
