package com.shadecode.student.desktop

import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

internal class WindowsSherpaRuntimeVerifierTest {
    @Test
    fun acceptsOnlyThePinnedExecutableSizeAndExactDllSet() {
        val workspace = Files.createTempDirectory("shadecode-runtime-verify-")
        try {
            val payload = byteArrayOf(1, 2, 3, 4, 5)
            val dll = workspace.resolve("onnxruntime.dll")
            Files.write(dll, payload)
            Files.write(workspace.resolve("sherpa-onnx-offline-tts.exe"), ByteArray(17) { 7 })
            val pin = RuntimeDllPin("onnxruntime.dll", payload.size.toLong(), sha256(payload))

            assertTrue(WindowsSherpaRuntimeVerifier.verify(workspace, 17, listOf(pin)))
            Files.write(workspace.resolve("unexpected.dll"), byteArrayOf(1))
            assertFalse(WindowsSherpaRuntimeVerifier.verify(workspace, 17, listOf(pin)))
        } finally {
            deleteTree(workspace)
        }
    }

    @Test
    fun rejectsModifiedDllsAndExecutableSizeMismatch() {
        val workspace = Files.createTempDirectory("shadecode-runtime-verify-")
        try {
            val payload = byteArrayOf(1, 2, 3, 4)
            Files.write(workspace.resolve("onnxruntime.dll"), payload)
            Files.write(workspace.resolve("sherpa-onnx-offline-tts.exe"), ByteArray(17) { 7 })
            val pin = RuntimeDllPin("onnxruntime.dll", payload.size.toLong(), sha256(payload))

            assertFalse(WindowsSherpaRuntimeVerifier.verify(workspace, 18, listOf(pin)))
            Files.write(workspace.resolve("onnxruntime.dll"), byteArrayOf(9, 9, 9, 9))
            assertFalse(WindowsSherpaRuntimeVerifier.verify(workspace, 17, listOf(pin)))
        } finally {
            deleteTree(workspace)
        }
    }

    @Test
    fun rejectsMissingExecutableAndSymbolicLinkDll() {
        val workspace = Files.createTempDirectory("shadecode-runtime-verify-")
        try {
            val payload = byteArrayOf(1, 2, 3)
            val source = workspace.resolve("source.bin")
            Files.write(source, payload)
            val dll = workspace.resolve("onnxruntime.dll")
            runCatching { Files.createSymbolicLink(dll, source) }
            val pin = RuntimeDllPin("onnxruntime.dll", payload.size.toLong(), sha256(payload))

            assertFalse(WindowsSherpaRuntimeVerifier.verify(workspace, 1, listOf(pin)))
        } finally {
            deleteTree(workspace)
        }
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256")
            .digest(bytes)
            .joinToString("") { byte -> "%02x".format(byte) }

    private fun deleteTree(root: Path) {
        Files.walk(root).use { paths ->
            paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
        }
    }
}
