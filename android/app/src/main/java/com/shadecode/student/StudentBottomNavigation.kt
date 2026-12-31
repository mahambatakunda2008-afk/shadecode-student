package com.shadecode.student

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Book
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/**
 * Native counterpart to the web learner bottom navigation.
 *
 * The school learner's primary destinations are Home, Learn, Practice and
 * Exam Sim. The More sheet exposes the remaining native destinations without
 * pretending that web-only features already have native implementations.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun StudentBottomNavigation(
    selected: Int,
    onSelect: (Int) -> Unit,
    onOpenExamSimulation: () -> Unit,
    onOpenDestination: (String) -> Unit,
) {
    var moreOpen by remember { mutableStateOf(false) }
    val itemColors = NavigationBarItemDefaults.colors(
        selectedIconColor = MaterialTheme.colorScheme.primary,
        selectedTextColor = MaterialTheme.colorScheme.primary,
        indicatorColor = MaterialTheme.colorScheme.primaryContainer,
        unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
    )

    NavigationBar(containerColor = ShadeSurface, tonalElevation = 0.dp) {
        NavigationBarItem(
            selected = selected == 0,
            onClick = { onSelect(0) },
            icon = { Icon(Icons.Default.Home, contentDescription = "Home") },
            label = { Text("Home") },
            alwaysShowLabel = true,
            colors = itemColors,
        )
        NavigationBarItem(
            selected = selected == 1,
            onClick = { onSelect(1) },
            icon = { Icon(Icons.Default.Book, contentDescription = "Learn") },
            label = { Text("Learn") },
            alwaysShowLabel = true,
            colors = itemColors,
        )
        NavigationBarItem(
            selected = selected == 2,
            onClick = { onSelect(2) },
            icon = { Icon(Icons.Default.PlayArrow, contentDescription = "Practice") },
            label = { Text("Practice") },
            alwaysShowLabel = true,
            colors = itemColors,
        )
        NavigationBarItem(
            selected = false,
            onClick = onOpenExamSimulation,
            icon = { Icon(Icons.Default.PlayArrow, contentDescription = "Exam Sim") },
            label = { Text("Exam Sim") },
            alwaysShowLabel = true,
            colors = itemColors,
        )
        NavigationBarItem(
            selected = moreOpen,
            onClick = { moreOpen = true },
            icon = { Icon(Icons.Default.MoreHoriz, contentDescription = "More") },
            label = { Text("More") },
            alwaysShowLabel = true,
            colors = itemColors,
        )
    }

    if (moreOpen) {
        ModalBottomSheet(
            onDismissRequest = { moreOpen = false },
            containerColor = ShadeSurface,
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("More study tools", style = MaterialTheme.typography.titleLarge)
                Text("Open another part of your learning workspace.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                listOf(
                    "Tasks" to "tasks",
                    "Past Papers" to "past-papers",
                    "Timetable" to "timetable",
                    "Snap & Extract" to "extract",
                    "Virtual Lab" to "virtual-lab",
                    "Cortex" to "cortex",
                    "Profile & Settings" to "profile",
                    "My School Fees" to "my-school-finance",
                    "Teacher Messages" to "school-messages",
                ).forEach { (label, route) ->
                    TextButton(
                        onClick = {
                            moreOpen = false
                            onOpenDestination(route)
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(label, modifier = Modifier.fillMaxWidth())
                    }
                }
            }
        }
    }
}
