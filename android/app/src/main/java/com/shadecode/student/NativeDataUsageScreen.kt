package com.shadecode.student

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun NativeDataUsageScreen(padding: PaddingValues, onOpenContentPacks: () -> Unit) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    val lifecycleOwner = LocalLifecycleOwner.current
    var snapshot by remember { mutableStateOf<NativeDataUsageSnapshot?>(null) }
    var budgetMb by remember { mutableStateOf("50") }
    var warningPercent by remember { mutableStateOf("80") }
    var message by remember { mutableStateOf<String?>(null) }

    suspend fun refresh() {
        snapshot = withContext(Dispatchers.IO) { NativeDataUsageTracker.sample(context) }
        snapshot?.let {
            budgetMb = (it.dailyBudgetBytes / (1024L * 1024L)).toString()
            warningPercent = it.warningPercent.toString()
        }
    }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) scope.launch { refresh() }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(Unit) { refresh() }

    LazyColumn(
        modifier = Modifier.fillMaxWidth().padding(padding).padding(horizontal = 18.dp),
        contentPadding = PaddingValues(vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Text("Data usage", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text("A private, on-device estimate of Shadecode Student's daily network use. No usage telemetry is sent.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    val current = snapshot
                    if (current == null) {
                        Text("Measuring app usage…")
                    } else if (!current.supported) {
                        Text("Android's app traffic counters are unavailable on this device. Usage totals cannot be estimated reliably here.")
                    } else {
                        Text(formatNativeBytes(current.usedBytesToday) + " used today", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                        Text("Daily budget: " + formatNativeBytes(current.dailyBudgetBytes))
                        LinearProgressIndicator(
                            progress = { (current.usedBytesToday.toFloat() / current.dailyBudgetBytes.toFloat()).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Text(
                            when {
                                current.budgetReached -> "Daily budget reached. Automatic background lesson prefetch is paused until the next local day."
                                current.warningReached -> "You have passed your " + current.warningPercent + "% warning threshold."
                                else -> formatNativeBytes(current.remainingBytes) + " remaining in today's budget."
                            },
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Button(onClick = { scope.launch { refresh() } }, modifier = Modifier.fillMaxWidth()) {
                        Text("Refresh estimate")
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Offline lesson packs", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text("Choose individual topics to download or remove without replacing the rest of your offline library.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Button(onClick = onOpenContentPacks, modifier = Modifier.fillMaxWidth()) { Text("Manage lesson packs") }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = ShadeSurface)) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Daily budget", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = budgetMb,
                        onValueChange = { budgetMb = it.filter(Char::isDigit).take(5); message = null },
                        label = { Text("Budget in MB") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = warningPercent,
                        onValueChange = { warningPercent = it.filter(Char::isDigit).take(3); message = null },
                        label = { Text("Warn me at (%)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            val mb = budgetMb.toLongOrNull()
                            val warning = warningPercent.toIntOrNull()
                            if (mb == null || mb !in 1L..10240L || warning == null || warning !in 1..100) {
                                message = "Set a budget from 1 to 10,240 MB and a warning from 1% to 100%."
                            } else {
                                NativeDataUsageTracker.setBudget(context, mb * 1024L * 1024L)
                                NativeDataUsageTracker.setWarningPercent(context, warning)
                                scope.launch {
                                    refresh()
                                    message = "Daily budget saved on this device."
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Save budget") }
                    message?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }
        }
        item {
            Text(
                "How it works: Android reports cumulative bytes for the whole app. Shadecode stores daily deltas locally. The estimate may undercount traffic before the first sample of a new day or immediately after a device restart, and it cannot separate lessons, messages, or individual features. Essential sync and notifications are never blocked by this budget.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

private fun formatNativeBytes(bytes: Long): String = when {
    bytes >= 1024L * 1024L * 1024L -> "%.2f GB".format(bytes / (1024.0 * 1024.0 * 1024.0))
    bytes >= 1024L * 1024L -> "%.1f MB".format(bytes / (1024.0 * 1024.0))
    bytes >= 1024L -> "%.0f KB".format(bytes / 1024.0)
    else -> "$bytes B"
}
