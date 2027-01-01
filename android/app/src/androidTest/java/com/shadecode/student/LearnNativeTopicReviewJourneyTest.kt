package com.shadecode.student

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.fetchSemanticsNodes
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import android.content.Context
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test

class LearnNativeTopicReviewJourneyTest {
    @get:Rule
    val compose = createComposeRule()

    private lateinit var database: NativeDatabase
    private lateinit var context: Context

    @Before
    fun setUp() = runBlocking {
        context = ApplicationProvider.getApplicationContext()
        database = Room.inMemoryDatabaseBuilder(context, NativeDatabase::class.java)
            .allowMainThreadQueries()
            .build()
    }

    @After
    fun tearDown() = runBlocking {
        database.close()
    }

    @Test
    fun dashboardTopicRequestOpensMatchingCachedLessonInNativeReader() = runBlocking {
        val subject = NativeSubjectEntity(
            id = "maths",
            name = "Mathematics",
            normalizedName = "mathematics",
        )
        val lesson = NativeLessonEntity(
            id = "local:vectors-intro",
            subjectId = subject.id,
            topic = "Vectors",
            title = "Saved vectors lesson",
            description = "A cached lesson for reviewing vectors.",
            difficulty = "AS Level",
            blocksJson = """[{"type":"concept","title":"Vector basics","content":"A vector has magnitude and direction."}]""",
            progress = 0.25f,
        )
        database.subjects().replaceAll(listOf(subject))
        database.lessons().replaceAll(listOf(lesson))

        compose.setContent {
            MaterialTheme {
                LearnNativeScreen(
                    padding = PaddingValues(0.dp),
                    session = NativeSession("test-access-token", "test-refresh-token", "test-account", "test@example.invalid"),
                    profile = NativeProfile("test-account", "test@example.invalid", "Student", "as-level", listOf("mathematics"), true),
                    subjects = listOf(subject),
                    database = database,
                    api = NativeApi(),
                    sessionStore = NativeStore(context),
                    topicRequest = "Mathematics" to "Vectors",
                )
            }
        }

        compose.waitUntil(timeoutMillis = 15_000) {
            compose.onAllNodesWithText("Saved vectors lesson").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Saved vectors lesson").assertIsDisplayed()
        compose.onNodeWithText("A vector has magnitude and direction.").assertIsDisplayed()
    }

    @Test
    fun unmatchedDashboardTopicAppearsInNativeLessonGenerationField() = runBlocking {
        val subject = NativeSubjectEntity(
            id = "maths",
            name = "Mathematics",
            normalizedName = "mathematics",
        )
        database.subjects().replaceAll(listOf(subject))

        compose.setContent {
            MaterialTheme {
                LearnNativeScreen(
                    padding = PaddingValues(0.dp),
                    session = NativeSession("test-access-token", "test-refresh-token", "test-account", "test@example.invalid"),
                    profile = NativeProfile("test-account", "test@example.invalid", "Student", "as-level", listOf("mathematics"), true),
                    subjects = listOf(subject),
                    database = database,
                    api = NativeApi(),
                    sessionStore = NativeStore(context),
                    topicRequest = "Mathematics" to "Differentiation from first principles",
                )
            }
        }

        compose.waitUntil(timeoutMillis = 15_000) {
            compose.onAllNodesWithText("Differentiation from first principles").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Differentiation from first principles").assertIsDisplayed()
        compose.onNodeWithText("What do you want to learn?").assertIsDisplayed()
    }
}
