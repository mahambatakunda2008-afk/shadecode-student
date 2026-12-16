package com.shadecode.student

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal data class NativeSchoolAnnouncement(
    val id: String,
    val title: String,
    val body: String,
    val priority: String,
    val publishedAt: String,
    val deliveredAt: String,
    val readAt: String?,
    val groupScoped: Boolean,
)

@Composable
internal fun NativeAnnouncementsScreen(
    padding: PaddingValues,
    session: NativeSession,
    api: NativeApi,
    initialAnnouncementId: String?,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var announcements by remember(session.userId) { mutableStateOf<List<NativeSchoolAnnouncement>>(emptyList()) }
    var selected by remember { mutableStateOf<NativeSchoolAnnouncement?>(null) }
    var loading by remember(session.userId) { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun refresh() {
        scope.launch {
            loading = true
            try {
                val loaded = withContext(Dispatchers.IO) { api.loadSchoolAnnouncements(session) }
                announcements = loaded
                selected = initialAnnouncementId?.let { id -> loaded.firstOrNull { it.id == id } }
                error = null
            } catch (failure: Exception) {
                error = failure.message ?: "Announcements could not be loaded."
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(session.accessToken, initialAnnouncementId) { refresh() }

    Column(
        Modifier.fillMaxSize().padding(padding).background(ShadeBackground)
            .padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("School communication", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text(
                    if (selected == null) "${announcements.count { it.readAt == null }} unread announcements"
                    else if (selected!!.groupScoped) "Class announcement" else "School announcement",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            TextButton(onClick = { if (selected == null) onBack() else selected = null }) {
                Text(if (selected == null) "Close" else "Back")
            }
        }
        if (error != null) {
            Text(error!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
            OutlinedButton(onClick = { refresh() }) { Text("Try again") }
        } else if (loading && announcements.isEmpty()) {
            Text("Loading announcements…", color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else if (selected != null) {
            Column(
                Modifier.fillMaxWidth().background(ShadeSurface, androidx.compose.foundation.shape.RoundedCornerShape(18.dp)).padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (selected!!.priority == "urgent" || selected!!.priority == "high") {
                    Text(if (selected!!.priority == "urgent") "URGENT" else "IMPORTANT", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                }
                Text(selected!!.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(announcementTimestamp(selected!!.publishedAt), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
                Text(selected!!.body, style = MaterialTheme.typography.bodyLarge)
                Spacer(Modifier.height(4.dp))
                OutlinedButton(onClick = { selected = null }) { Text("All announcements") }
            }
        } else if (announcements.isEmpty()) {
            Text("No school announcements yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(announcements, key = { it.id }) { announcement ->
                    Column(
                        Modifier.fillMaxWidth()
                            .background(ShadeSurface, androidx.compose.foundation.shape.RoundedCornerShape(16.dp))
                            .clickable {
                                selected = announcement
                                if (announcement.readAt == null) {
                                    scope.launch {
                                        try {
                                            withContext(Dispatchers.IO) { api.markSchoolAnnouncementRead(session, announcement.id) }
                                            val readAt = Instant.now().toString()
                                            announcements = announcements.map {
                                                if (it.id == announcement.id) it.copy(readAt = readAt) else it
                                            }
                                            selected = announcement.copy(readAt = readAt)
                                        } catch (failure: Exception) {
                                            error = failure.message ?: "Could not save the announcement read state."
                                        }
                                    }
                                }
                            }
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(announcement.title, modifier = Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                            if (announcement.readAt == null) {
                                Text("NEW", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                            }
                        }
                        Text(announcement.body, maxLines = 2, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(announcementTimestamp(announcement.publishedAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

private fun announcementTimestamp(value: String): String = runCatching {
    DateTimeFormatter.ofPattern("d MMM yyyy · HH:mm")
        .withZone(ZoneId.systemDefault())
        .format(Instant.parse(value))
}.getOrDefault(value)
