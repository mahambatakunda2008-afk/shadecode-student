package com.shadecode.student.desktop

import com.shadecode.student.core.CachedLesson
import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopAccountErasureTest {
    @Test
    fun refusesToEraseUntilSyncIsConfirmedQuiescent() = withTempDirectory { root ->
        val learning = FileLocalLearningStore(root)
        val plans = FileStudyPlanStore(root)
        val offlinePlans = FileStudyPlanStore(root.resolve("offline-planner"))
        val reminders = FileStudyReminderStore(root.resolve("study-reminders"))
        runBlocking {
            learning.saveLesson(CachedLesson("learner-a", "lesson-a", "A", "private", "v1", 1))
            val report = DesktopAccountErasure.erase(
                learnerId = "learner-a",
                localLearningStore = learning,
                studyPlanStore = plans,
                offlinePlannerStore = offlinePlans,
                reminderStore = reminders,
                credentialVault = null,
                sessionProvider = null,
                operationGate = DesktopLearnerOperationGate(),
                quiesceSync = { false },
            )
            assertFalse(report.syncQuiesced)
            assertFalse(report.localDataCleanupComplete)
            assertNotNull(learning.getLesson("learner-a", "lesson-a"))
        }
    }

    @Test
    fun successfulQuiescenceDeletesOwnedRecordsAndKeepsOtherLearnerData() = withTempDirectory { root ->
        val learning = FileLocalLearningStore(root)
        val plans = FileStudyPlanStore(root)
        val offlinePlans = FileStudyPlanStore(root.resolve("offline-planner"))
        val reminders = FileStudyReminderStore(root.resolve("study-reminders"))
        runBlocking {
            learning.saveLesson(CachedLesson("learner-a", "lesson-a", "A", "private A", "v1", 1))
            learning.saveLesson(CachedLesson("learner-b", "lesson-b", "B", "private B", "v1", 2))
            val report = DesktopAccountErasure.erase(
                learnerId = "learner-a",
                localLearningStore = learning,
                studyPlanStore = plans,
                offlinePlannerStore = offlinePlans,
                reminderStore = reminders,
                credentialVault = null,
                sessionProvider = null,
                operationGate = DesktopLearnerOperationGate(),
                quiesceSync = { true },
            )
            assertTrue(report.syncQuiesced)
            assertTrue(report.localDataCleanupComplete)
            assertNull(learning.getLesson("learner-a", "lesson-a"))
            assertNotNull(learning.getLesson("learner-b", "lesson-b"))
        }
    }

    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-desktop-erasure-test")
        try {
            block(root)
        } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
