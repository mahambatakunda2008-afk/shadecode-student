package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
import com.shadecode.student.core.StudyPlanSnapshot
import com.shadecode.student.core.StudySession
import com.shadecode.student.core.StudySessionState
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class DesktopStudyPlanRepositoryTest {
    @Test
    fun loadsAuthenticatedPlanAndParsesScheduledSessions() = withTempDirectory { root ->
        val planJson = """
            {
              "id":"plan-uuid",
              "userId":"learner-a",
              "updatedAt":"2026-12-20T10:00:00.000Z",
              "weeklySchedules":[{
                "weekNumber":1,
                "sessions":[{
                  "id":"session-1",
                  "date":"2026-12-22T00:00:00.000Z",
                  "subject":"Mathematics",
                  "topic":"Functions",
                  "durationMinutes":45,
                  "type":"practice",
                  "completed":false
                }]
              }]
            }
        """.trimIndent()
        val transport = StudyPlanTransport { method, url, _, token, _ ->
            assertEquals("access-token", token)
            when {
                method == "GET" && url.contains("/study_plans?") ->
                    StudyPlanHttpResponse(200, """[{"id":"plan-uuid","plan":$planJson,"updated_at":"2026-12-20T10:00:00Z"}]""")
                method == "GET" && url.contains("/study_plan_progress?") ->
                    StudyPlanHttpResponse(200, "[]")
                else -> error("Unexpected request: $method $url")
            }
        }
        val sessions = object : DesktopProgressSession {
            override suspend fun accessTokenFor(learnerId: String): String? =
                if (learnerId == "learner-a") "access-token" else null
            override suspend fun refreshAfterUnauthorized(learnerId: String, rejectedAccessToken: String): String? = null
        }
        val repository = DesktopStudyPlanRepository(
            baseUrl = "https://example.supabase.co",
            anonKey = "public-anon-key",
            sessions = sessions,
            store = FileStudyPlanStore(root),
            transport = transport,
        )

        val plan = runBlocking { repository.loadPlan("learner-a") }

        assertNotNull(plan)
        assertEquals("plan-uuid", plan.id)
        assertEquals("learner-a", plan.learnerId)
        assertEquals(1, plan.sessions.size)
        assertEquals("Mathematics", plan.sessions.single().subject)
        assertEquals("Functions", plan.sessions.single().topic)
        assertEquals(45, plan.sessions.single().durationMinutes)
        assertTrue(Files.exists(root.resolve("study-plans")))
    }

    @Test
    fun rejectsAPlanWhoseEmbeddedOwnerDoesNotMatchTheSignedInLearner() = withTempDirectory { root ->
        val planJson = """{"id":"plan-uuid","userId":"learner-b","weeklySchedules":[]}"""
        val transport = StudyPlanTransport { _, url, _, _, _ ->
            if (url.contains("/study_plans?")) {
                StudyPlanHttpResponse(200, """[{"id":"plan-uuid","plan":$planJson}]""")
            } else StudyPlanHttpResponse(200, "[]")
        }
        val sessions = object : DesktopProgressSession {
            override suspend fun accessTokenFor(learnerId: String): String? = "access-token"
            override suspend fun refreshAfterUnauthorized(learnerId: String, rejectedAccessToken: String): String? = null
        }
        val repository = DesktopStudyPlanRepository(
            "https://example.supabase.co", "public-anon-key", sessions,
            FileStudyPlanStore(root), transport,
        )

        val failure = runCatching { runBlocking { repository.loadPlan("learner-a") } }.exceptionOrNull()
        assertTrue(failure != null)
    }
    @Test
    fun offlineCompletionIsPersistedBeforeAnyCloudAttempt() = withTempDirectory { root ->
        val store = FileStudyPlanStore(root)
        val plan = StudyPlanSnapshot(
            id = "plan-uuid",
            learnerId = "learner-a",
            title = "Weekly plan",
            timeZoneId = "Africa/Harare",
            revision = 1,
            updatedAtEpochMillis = 1_000L,
            sessions = listOf(
                StudySession(
                    id = "session-1",
                    learnerId = "learner-a",
                    planId = "plan-uuid",
                    title = "Functions",
                    subject = "Mathematics",
                    topic = "Functions",
                    startsAtEpochMillis = 10_000L,
                    durationMinutes = 45,
                ),
            ),
        )
        runBlocking { store.savePlan(plan) }
        val sessions = object : DesktopProgressSession {
            override suspend fun accessTokenFor(learnerId: String): String? = null
            override suspend fun refreshAfterUnauthorized(learnerId: String, rejectedAccessToken: String): String? = null
        }
        val transport = StudyPlanTransport { _, _, _, _, _ ->
            error("Cloud transport must not be called without a signed-in access token")
        }
        val repository = DesktopStudyPlanRepository(
            "https://example.supabase.co",
            "public-anon-key",
            sessions,
            store,
            transport,
        )

        val completed = runBlocking {
            repository.completeSession(
                learnerId = "learner-a",
                planId = "plan-uuid",
                sessionId = "session-1",
                actualDurationMinutes = 42,
                completedAtEpochMillis = 20_000L,
            )
        }
        val savedProgress = runBlocking { store.readProgress("learner-a", "plan-uuid") }

        assertEquals(StudySessionState.COMPLETED, completed.sessions.single().state)
        assertEquals(setOf("session-1"), savedProgress?.completedSessionIds)
        assertEquals(42, savedProgress?.actualDurationMinutesBySession?.get("session-1"))
        assertEquals(20_000L, savedProgress?.completedAtEpochMillisBySession?.get("session-1"))
    }

    @Test
    fun completionIsPersistedBeforeAnUnavailableCloudSync() = withTempDirectory { root ->
        val store = FileStudyPlanStore(root)
        val plan = com.shadecode.student.core.StudyPlanSnapshot(
            id = "plan-uuid",
            learnerId = "learner-a",
            title = "Weekly plan",
            timeZoneId = "Africa/Harare",
            revision = 1,
            updatedAtEpochMillis = 1_000L,
            sessions = listOf(
                com.shadecode.student.core.StudySession(
                    id = "session-1",
                    learnerId = "learner-a",
                    planId = "plan-uuid",
                    title = "Functions",
                    subject = "Mathematics",
                    topic = "Functions",
                    startsAtEpochMillis = 2_000L,
                    durationMinutes = 45,
                ),
            ),
        )
        runBlocking { store.savePlan(plan) }
        val sessions = object : DesktopProgressSession {
            override suspend fun accessTokenFor(learnerId: String): String? = "access-token"
            override suspend fun refreshAfterUnauthorized(learnerId: String, rejectedAccessToken: String): String? = null
        }
        val transport = StudyPlanTransport { _, _, _, _, _ -> StudyPlanHttpResponse(503, "offline") }
        val repository = DesktopStudyPlanRepository(
            "https://example.supabase.co", "public-anon-key", sessions, store, transport,
        )

        val updated = runBlocking {
            repository.completeSession("learner-a", "plan-uuid", "session-1", 38, 3_000L)
        }
        val persisted = runBlocking { store.readProgress("learner-a", "plan-uuid") }

        assertEquals(com.shadecode.student.core.StudySessionState.COMPLETED, updated.sessions.single().state)
        assertEquals(setOf("session-1"), persisted?.completedSessionIds)
        assertEquals(38, persisted?.actualDurationMinutesBySession?.get("session-1"))
    }

    @Test
    fun pendingOfflineProgressCanBeRetriedThroughTheAuthenticatedRpc() = withTempDirectory { root ->
        val store = FileStudyPlanStore(root)
        val progress = com.shadecode.student.core.StudyPlanProgressSnapshot(
            learnerId = "learner-a",
            planId = "plan-uuid",
            completedSessionIds = setOf("session-1"),
            completedAtEpochMillisBySession = mapOf("session-1" to 3_000L),
            actualDurationMinutesBySession = mapOf("session-1" to 38),
            revision = 1,
            updatedAtEpochMillis = 3_000L,
        )
        runBlocking {
            store.savePlan(
                com.shadecode.student.core.StudyPlanSnapshot(
                    id = "plan-uuid",
                    learnerId = "learner-a",
                    title = "Weekly plan",
                    timeZoneId = "Africa/Harare",
                    revision = 1,
                    updatedAtEpochMillis = 3_000L,
                    sessions = listOf(
                        com.shadecode.student.core.StudySession(
                            id = "session-1",
                            learnerId = "learner-a",
                            planId = "plan-uuid",
                            title = "Functions",
                            subject = "Mathematics",
                            topic = "Functions",
                            startsAtEpochMillis = 2_000L,
                            durationMinutes = 45,
                            state = com.shadecode.student.core.StudySessionState.COMPLETED,
                            completedAtEpochMillis = 3_000L,
                            actualDurationMinutes = 38,
                        ),
                    ),
                ),
            )
            store.saveProgress(progress)
        }
        var sentBody = ""
        val sessions = object : DesktopProgressSession {
            override suspend fun accessTokenFor(learnerId: String): String? = "access-token"
            override suspend fun refreshAfterUnauthorized(learnerId: String, rejectedAccessToken: String): String? = null
        }
        val transport = StudyPlanTransport { method, url, _, token, body ->
            assertEquals("POST", method)
            assertTrue(url.endsWith("/rest/v1/rpc/merge_study_plan_progress"))
            assertEquals("access-token", token)
            sentBody = body.orEmpty()
            StudyPlanHttpResponse(200, "{}")
        }
        val repository = DesktopStudyPlanRepository(
            "https://example.supabase.co", "public-anon-key", sessions, store, transport,
        )

        val synced = runBlocking { repository.syncPendingProgress("learner-a") }

        assertTrue(synced)
        assertTrue(sentBody.contains("\"p_plan_id\":\"plan-uuid\""))
        assertTrue(sentBody.contains("\"session-1\""))
    }

    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-study-plan-test")
        try {
            block(root)
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }

}
