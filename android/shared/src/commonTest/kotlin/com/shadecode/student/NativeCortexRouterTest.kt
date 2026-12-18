package com.shadecode.student

import kotlin.test.Test
import kotlin.test.assertEquals

class NativeCortexRouterTest {
    private val router = NativeCortexRouter()

    @Test
    fun deterministicTasksAlwaysUseLocalRules() {
        val offline = CortexCapabilities(localModelAvailable = false, networkAvailable = true)
        assertEquals(CortexRoute.LOCAL_RULES, router.route(CortexTask.MATH_CHECK, offline))
        assertEquals(CortexRoute.LOCAL_RULES, router.route(CortexTask.FORMULA_EVALUATION, offline))
        assertEquals(CortexRoute.LOCAL_RULES, router.route(CortexTask.CURRICULUM_MATCH, offline))
    }

    @Test
    fun cachedExplanationsAndCurriculumMatchesUseCacheFirst() {
        val cached = CortexCapabilities(localModelAvailable = true, networkAvailable = true, hasCachedResult = true)
        assertEquals(CortexRoute.CACHE, router.route(CortexTask.EXPLANATION, cached))
        assertEquals(CortexRoute.CACHE, router.route(CortexTask.CURRICULUM_MATCH, cached))
    }

    @Test
    fun generationPrefersLocalModelBeforeCloud() {
        val local = CortexCapabilities(localModelAvailable = true, networkAvailable = true)
        assertEquals(CortexRoute.LOCAL_MODEL, router.route(CortexTask.LESSON_GENERATION, local))
    }

    @Test
    fun cloudIsUsedOnlyWhenNoLocalModelIsAvailableAndNetworkExists() {
        val online = CortexCapabilities(localModelAvailable = false, networkAvailable = true)
        val offline = CortexCapabilities(localModelAvailable = false, networkAvailable = false)
        assertEquals(CortexRoute.CLOUD, router.route(CortexTask.CHAT, online))
        assertEquals(CortexRoute.CACHE, router.route(CortexTask.CHAT, offline))
    }
}
