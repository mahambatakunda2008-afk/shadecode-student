package com.shadecode.student.desktop

import kotlinx.coroutines.runBlocking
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
