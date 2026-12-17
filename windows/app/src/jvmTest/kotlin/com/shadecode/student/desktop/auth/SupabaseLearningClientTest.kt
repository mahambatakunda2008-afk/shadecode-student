package com.shadecode.student.desktop.auth

import com.shadecode.student.desktop.storage.DesktopDatabase
import com.shadecode.student.desktop.storage.DesktopLessonProgress
import com.shadecode.student.desktop.storage.PendingSyncOperation
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.nio.file.Files
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class SupabaseLearningClientTest {
    @Test
    fun progressOutboxUsesAuthenticatedPatchAndAcknowledgesOnlyServerConfirmation() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        var responseCode = 200
        var capturedMethod = ""
        var capturedAuthorization = ""
        var capturedBody = ""
        server.createContext("/") { exchange ->
            capturedMethod = exchange.requestMethod
            capturedAuthorization = exchange.requestHeaders.getFirst("Authorization").orEmpty()
            capturedBody = exchange.requestBody.bufferedReader().use { it.readText() }
            val response = if (responseCode in 200..299) """[{"id":"lesson-id"}]""" else """{"message":"denied"}"""
            val bytes = response.toByteArray()
            exchange.sendResponseHeaders(responseCode, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        val root = Files.createTempDirectory("shadecode-sync-http-test")
        val accountId = UUID.randomUUID().toString()
        val lessonId = UUID.randomUUID().toString()
        try {
            DesktopDatabase.open(root, accountId).use { database ->
                database.saveProgressAndEnqueue(
                    DesktopLessonProgress(accountId, lessonId, "physics", 0.75f, false, 10L),
                    PendingSyncOperation(
                        UUID.randomUUID().toString(), accountId, "lesson_progress",
                        """{"lessonId":"$lessonId","progress":0.75}""", 10L,
                    ),
                )
                val client = SupabaseLearningClient(
                    DesktopAppConfig("http://127.0.0.1:${server.address.port}", "anon-test"),
                    DesktopAuthSession(accountId, "learner@example.test", "access-test", "refresh-test", Long.MAX_VALUE),
                )
                assertEquals(1, client.syncPendingProgress(database))
                assertEquals("PATCH", capturedMethod)
                assertEquals("Bearer access-test", capturedAuthorization)
                assertEquals(75, org.json.JSONObject(capturedBody).getInt("progress"))
                assertEquals(0, database.pendingSync().size)

                database.saveProgressAndEnqueue(
                    DesktopLessonProgress(accountId, lessonId, "physics", 0.9f, false, 20L),
                    PendingSyncOperation(
                        UUID.randomUUID().toString(), accountId, "lesson_progress",
                        """{"lessonId":"$lessonId","progress":0.9}""", 20L,
                    ),
                )
                responseCode = 401
                assertFailsWith<IllegalStateException> { client.syncPendingProgress(database) }
                assertEquals(1, database.pendingSync().size)
            }
        } finally {
            server.stop(0)
            root.toFile().deleteRecursively()
        }
    }
}
