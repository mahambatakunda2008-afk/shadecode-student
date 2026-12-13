package com.shadecode.student

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Book
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.DocumentScanner
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

/**
 * The persistent top-level navigation for the native student workspace.
 * Feature screens can be extracted independently without changing this contract.
 */
@Composable
internal fun StudentBottomNavigation(
    selected: Int,
    onSelect: (Int) -> Unit,
) {
    NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
        NavigationBarItem(
            selected = selected == 0,
            onClick = { onSelect(0) },
            icon = { Icon(Icons.Default.Home, contentDescription = null) },
            label = { Text("Home") },
            alwaysShowLabel = false,
        )
        NavigationBarItem(
            selected = selected == 1,
            onClick = { onSelect(1) },
            icon = { Icon(Icons.Default.Book, contentDescription = null) },
            label = { Text("Learn") },
            alwaysShowLabel = false,
        )
        NavigationBarItem(
            selected = selected == 2,
            onClick = { onSelect(2) },
            icon = { Icon(Icons.Default.PlayArrow, contentDescription = null) },
            label = { Text("Practice") },
            alwaysShowLabel = false,
        )
        NavigationBarItem(
            selected = selected == 3,
            onClick = { onSelect(3) },
            icon = { Icon(Icons.Default.DocumentScanner, contentDescription = null) },
            label = { Text("Extract") },
            alwaysShowLabel = false,
        )
        NavigationBarItem(
            selected = selected == 4,
            onClick = { onSelect(4) },
            icon = { Icon(Icons.Default.Person, contentDescription = null) },
            label = { Text("Profile") },
            alwaysShowLabel = false,
        )
        NavigationBarItem(
            selected = selected == 5,
            onClick = { onSelect(5) },
            icon = { Icon(Icons.Default.DateRange, contentDescription = null) },
            label = { Text("Plan") },
            alwaysShowLabel = false,
        )
    }
}
