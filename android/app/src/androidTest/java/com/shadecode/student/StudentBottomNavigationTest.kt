package com.shadecode.student

import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class StudentBottomNavigationTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun selectingLearnInvokesNativeDestinationCallback() {
        var selected = -1
        compose.setContent {
            MaterialTheme {
                StudentBottomNavigation(
                    selected = 0,
                    onSelect = { selected = it },
                    onOpenExamSimulation = {},
                    onOpenDestination = {},
                )
            }
        }

        compose.onNodeWithText("Learn").performClick()
        compose.runOnIdle { assertEquals(1, selected) }
    }

    @Test
    fun moreSheetOpensTasksThroughNativeDestinationCallback() {
        var opened: String? = null
        compose.setContent {
            MaterialTheme {
                StudentBottomNavigation(
                    selected = 0,
                    onSelect = {},
                    onOpenExamSimulation = {},
                    onOpenDestination = { opened = it },
                )
            }
        }

        compose.onNodeWithText("More").performClick()
        compose.onNodeWithText("Tasks").performClick()
        compose.runOnIdle { assertEquals("tasks", opened) }
    }

    @Test
    fun examSimulationInvokesDedicatedNativeAction() {
        var opened = false
        compose.setContent {
            MaterialTheme {
                StudentBottomNavigation(
                    selected = 0,
                    onSelect = {},
                    onOpenExamSimulation = { opened = true },
                    onOpenDestination = {},
                )
            }
        }

        compose.onNodeWithText("Exam Sim").performClick()
        compose.runOnIdle { assertEquals(true, opened) }
    }
}
