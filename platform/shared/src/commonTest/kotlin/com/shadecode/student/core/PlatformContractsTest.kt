package com.shadecode.student.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs

class PlatformContractsTest {
    @Test
    fun learnerIdentityRejectsBlankIdentifiers() {
        assertFailsWith<IllegalArgumentException> { LearnerIdentity(" ", "Student") }
    }

    @Test
    fun pendingOperationIsBoundToALearner() {
        val operation = PendingOperation("op-1", "learner-1", "lesson.progress", 100)
        assertEquals("learner-1", operation.learnerId)
    }

    @Test
    fun connectivityHasAnExplicitUnknownState() {
        assertEquals("UNKNOWN", ConnectivityState.UNKNOWN.name)
    }

    @Test
    fun cachedLessonRequiresLearnerAndVersion() {
        val lesson = CachedLesson("learner-1", "lesson-1", "Algorithms", "Lesson text", "v1", 100)
        assertEquals("learner-1", lesson.learnerId)
        assertFailsWith<IllegalArgumentException> {
            CachedLesson("", "lesson-1", "Algorithms", "Lesson text", "v1", 100)
        }
    }

    @Test
    fun learnerSessionStateCarriesIdentityButNotCredentials() {
        val learner = LearnerIdentity("learner-1", "Student")
        val state: LearnerSessionState = LearnerSessionState.SignedIn(learner)

        assertEquals(learner, assertIs<LearnerSessionState.SignedIn>(state).learner)
        assertEquals(
            SessionUnavailableReason.NETWORK,
            assertIs<LearnerSessionState.Unavailable>(
                LearnerSessionState.Unavailable(SessionUnavailableReason.NETWORK),
            ).reason,
        )
        assertEquals(
            SessionUnavailableReason.INVALID_CREDENTIALS,
            assertIs<LearnerSessionState.Unavailable>(
                LearnerSessionState.Unavailable(SessionUnavailableReason.INVALID_CREDENTIALS),
            ).reason,
        )
    }

    @Test
    fun sessionRestorationIsExplicitAndDoesNotInventALearner() {
        assertIs<LearnerSessionState.Restoring>(LearnerSessionState.Restoring)
        assertIs<LearnerSessionState.SignedOut>(LearnerSessionState.SignedOut)
    }

    @Test
    fun learningProgressValidatesRevisionAndLearnerScope() {
        val progress = LearningProgress("learner-1", "lesson-1", false, "section-2", 200, 3)
        assertEquals("learner-1", progress.learnerId)
        assertEquals(3, progress.revision)
        assertFailsWith<IllegalArgumentException> {
            LearningProgress("learner-1", "lesson-1", false, null, 200, -1)
        }
    }
}
