package com.shadecode.student.desktop

import com.shadecode.student.core.LearningProgress
import kotlinx.coroutines.runBlocking
import java.net.URI
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SupabaseDesktopLearningRepositoryTest {
    @Test
    fun successfulUploadAcknowledgesOnlyTheConfirmedLearnerLessonRow() = withStore { store ->
        val sessions = FakeSession()
        val transport = RecordingTransport { uri, anonKey, token, body ->
            assertTrue(uri.toString().contains("id=eq.lesson-1"))
            assertTrue(uri.toString().contains("user_id=eq.learner-a"))
            assertEquals("public-anon-key", anonKey)
            assertEquals("access-token", token)
            assertTrue(body.contains("\"progress\":40"))
            DesktopProgressHttpResponse(200, """[{"id":"lesson-1","user_id":"learner-a","progress":40}]""")
        }
        val repository = repository(store, sessions, transport)

        seedPending(store, 0.4f)
        val acknowledged = runBlocking { repository.syncPendingProgress("learner-a") }

        assertEquals(1, acknowledged)
        assertTrue(runBlocking { store.listPendingProgress("learner-a") }.isEmpty())
        assertEquals(1, transport.calls)
        assertEquals(0, sessions.refreshCalls)
    }

    @Test
    fun unauthorizedUploadRefreshesOnceAndRetriesWithTheNewToken() = withStore { store ->
        val sessions = FakeSession(refreshedToken = "fresh-access-token")
        val transport = RecordingTransport { _, _, token, _ ->
            if (token == "access-token") {
                DesktopProgressHttpResponse(401, "")
            } else {
                assertEquals("fresh-access-token", token)
                DesktopProgressHttpResponse(200, """[{"id":"lesson-1","user_id":"learner-a","progress":40}]""")
            }
        }
        val repository = repository(store, sessions, transport)

        seedPending(store, 0.4f)
        val acknowledged = runBlocking { repository.syncPendingProgress("learner-a") }

        assertEquals(1, acknowledged)
        assertEquals(2, transport.calls)
        assertEquals(1, sessions.refreshCalls)
        assertTrue(runBlocking { store.listPendingProgress("learner-a") }.isEmpty())
    }

    @Test
    fun failedSessionRefreshLeavesTheSnapshotPendingWithoutRetryingWithOldToken() = withStore { store ->
        val sessions = FakeSession(refreshedToken = null)
        val transport = RecordingTransport { _, _, token, _ ->
            assertEquals("access-token", token)
            DesktopProgressHttpResponse(401, "")
        }
        val repository = repository(store, sessions, transport)

        seedPending(store, 0.4f)
        val acknowledged = runBlocking { repository.syncPendingProgress("learner-a") }

        assertEquals(0, acknowledged)
        assertEquals(1, transport.calls)
        assertEquals(1, sessions.refreshCalls)
        assertEquals(1, runBlocking { store.listPendingProgress("learner-a").size })
    }

    @Test
    fun responseForAnotherLearnerCannotAcknowledgeLocalProgress() = withStore { store ->
        val transport = RecordingTransport { _, _, _, _ ->
            DesktopProgressHttpResponse(200, """[{"id":"lesson-1","user_id":"learner-b","progress":40}]""")
        }
        val repository = repository(store, FakeSession(), transport)

        seedPending(store, 0.4f)
        val acknowledged = runBlocking { repository.syncPendingProgress("learner-a") }

        assertEquals(0, acknowledged)
        assertEquals(1, runBlocking { store.listPendingProgress("learner-a").size })
    }

    @Test
    fun rejectedUploadRemainsPendingForLaterRetry() = withStore { store ->
        val transport = RecordingTransport { _, _, _, _ ->
            DesktopProgressHttpResponse(403, """{"message":"denied"}""")
        }
        val repository = repository(store, FakeSession(), transport)

        seedPending(store, 0.4f)
        val acknowledged = runBlocking { repository.syncPendingProgress("learner-a") }

        assertEquals(0, acknowledged)
        assertEquals(1, runBlocking { store.listPendingProgress("learner-a") }.size)
    }

    @Test
    fun newerProgressArrivingDuringUploadIsNotAcknowledgedByOlderResponse() = withStore { store ->
        val transport = RecordingTransport { _, _, _, _ ->
            runBlocking {
                store.saveProgress(
                    LearningProgress("learner-a", "lesson-1", false, "section-2", 200, 2, 0.6f),
                )
            }
            DesktopProgressHttpResponse(200, """[{"id":"lesson-1","user_id":"learner-a","progress":40}]""")
        }
        val repository = repository(store, FakeSession(), transport)

        seedPending(store, 0.4f)
        val acknowledged = runBlocking { repository.syncPendingProgress("learner-a") }
        val pending = runBlocking { store.listPendingProgress("learner-a") }.single()

        assertEquals(0, acknowledged)
        assertEquals(0.6f, pending.progress)
        assertTrue(pending.syncPending)
        assertFalse(runBlocking { store.listPendingProgress("learner-b") }.isNotEmpty())
    }

    @Test
    fun newerProgressArrivingDuringUploadIsDrainedInTheSameSyncRun() = withStore { store ->
        val calls = java.util.concurrent.atomic.AtomicInteger()
        val transport = RecordingTransport { _, _, _, body ->
            if (calls.incrementAndGet() == 1) {
                runBlocking {
                    store.saveProgress(
                        LearningProgress("learner-a", "lesson-1", false, "section-2", 200, 2, 0.6f),
                    )
                }
                assertTrue(body.contains("\\"progress\\":40"))
                DesktopProgressHttpResponse(200, """[{"id":"lesson-1","user_id":"learner-a","progress":40}]""")
            } else {
                assertTrue(body.contains("\\"progress\\":60"))
                DesktopProgressHttpResponse(200, """[{"id":"lesson-1","user_id":"learner-a","progress":60}]""")
            }
        }
        val repository = repository(store, FakeSession(), transport)

        seedPending(store, 0.4f)
        val acknowledged = runBlocking { repository.syncPendingProgress("learner-a") }

        assertEquals(1, acknowledged)
        assertEquals(2, transport.calls)
        assertTrue(runBlocking { store.listPendingProgress("learner-a") }.isEmpty())
    }

    @Test
    fun transportFailureLeavesTheSnapshotPending() = withStore { store ->
        val transport = RecordingTransport { _, _, _, _ -> throw java.io.IOException("offline") }
        val repository = repository(store, FakeSession(), transport)

        seedPending(store, 0.4f)
        val acknowledged = runBlocking { repository.syncPendingProgress("learner-a") }

        assertEquals(0, acknowledged)
        assertEquals(1, runBlocking { store.listPendingProgress("learner-a") }.size)
    }

    private fun repository(
        store: FileLocalLearningStore,
        sessions: FakeSession,
        transport: DesktopProgressTransport,
    ) = SupabaseDesktopLearningRepository(
        baseUrl = "https://example.supabase.co",
        anonKey = "public-anon-key",
        sessions = sessions,
        localStore = store,
        progressTransport = transport,
    )

    private fun seedPending(store: FileLocalLearningStore, fraction: Float) {
        runBlocking {
            store.saveProgress(
                LearningProgress("learner-a", "lesson-1", false, "section-1", 100, 1, fraction),
            )
        }
    }

    private class FakeSession(
        private val refreshedToken: String? = "fresh-access-token",
    ) : DesktopProgressSession {
        var refreshCalls = 0
            private set

        override suspend fun accessTokenFor(learnerId: String): String? =
            if (learnerId == "learner-a") "access-token" else null

        override suspend fun refreshAfterUnauthorized(
            learnerId: String,
            rejectedAccessToken: String,
        ): String? {
            refreshCalls++
            return refreshedToken
        }
    }

    private class RecordingTransport(
        private val response: (URI, String, String, String) -> DesktopProgressHttpResponse,
    ) : DesktopProgressTransport {
        var calls = 0
            private set

        override fun patch(
            uri: URI,
            anonKey: String,
            accessToken: String,
            body: String,
        ): DesktopProgressHttpResponse {
            calls++
            return response(uri, anonKey, accessToken, body)
        }
    }

    private inline fun withStore(block: (FileLocalLearningStore) -> Unit) {
        val root = Files.createTempDirectory("shadecode-progress-sync-test")
        try {
            block(FileLocalLearningStore(root))
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
