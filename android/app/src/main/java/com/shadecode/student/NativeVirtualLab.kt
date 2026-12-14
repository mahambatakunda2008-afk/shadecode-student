package com.shadecode.student

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.sqrt

/** Native, offline-first starter laboratory. All models run locally and make their assumptions visible. */
@Composable
internal fun NativeVirtualLabScreen(
    padding: androidx.compose.foundation.layout.PaddingValues,
    onBack: () -> Unit,
) {
    var activity by remember { mutableStateOf("Physics") }
    var lengthCm by remember { mutableStateOf(50f) }
    var cycles by remember { mutableStateOf(10f) }
    var concentration by remember { mutableStateOf(0.5f) }
    var initialMass by remember { mutableStateOf(5.0f) }
    var finalMass by remember { mutableStateOf(5.0f) }
    var acidVolume by remember { mutableStateOf(25f) }
    var titre by remember { mutableStateOf(24.8f) }
    BackHandler(onBack = onBack)
    val period = 2.0 * PI * sqrt((lengthCm / 100.0) / 9.81)
    val totalTime = period * cycles
    val percentageChange = if (initialMass == 0.0) 0.0 else (finalMass - initialMass) / initialMass * 100.0

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding).padding(horizontal = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Spacer(Modifier.height(16.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column(Modifier.weight(1f)) {
                    Text("Virtual Lab", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                    Text("Native practical investigations · works offline", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                OutlinedButton(onClick = onBack) { Text("Back") }
            }
        }
        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("Physics", "Biology", "Chemistry").forEach { name ->
                    if (activity == name) Button(onClick = { activity = name }, modifier = Modifier.weight(1f)) { Text(name) }
                    else OutlinedButton(onClick = { activity = name }, modifier = Modifier.weight(1f)) { Text(name) }
                }
            }
        }
        when (activity) {
            "Physics" -> {
                item {
                    LabCard("Physics · Simple pendulum", "Investigate how pendulum length affects period. The ideal model assumes small oscillations and negligible air resistance.") {
                        Text("Length: %.0f cm".format(lengthCm), fontWeight = FontWeight.SemiBold)
                        Slider(value = lengthCm, onValueChange = { lengthCm = it }, valueRange = 10f..100f)
                        Text("Oscillations timed: %.0f".format(cycles), fontWeight = FontWeight.SemiBold)
                        Slider(value = cycles, onValueChange = { cycles = it }, valueRange = 5f..30f, steps = 4)
                        ResultLine("Predicted period", "%.3f s".format(period))
                        ResultLine("Time for %.0f oscillations".format(cycles), "%.2f s".format(totalTime))
                        ResultLine("Estimated g from model", "9.81 m s⁻²")
                        Text("Try doubling the length. The period increases by √2, not by a factor of two.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            "Biology" -> {
                item {
                    LabCard("Biology · Osmosis", "Enter the mass of a potato cylinder before and after immersion. Change the final mass to explore the calculation.") {
                        Text("External solution concentration: %.2f mol dm⁻³".format(concentration), fontWeight = FontWeight.SemiBold)
                        Slider(value = concentration, onValueChange = { concentration = it }, valueRange = 0f..1f)
                        Text("Initial mass: %.2f g".format(initialMass), fontWeight = FontWeight.SemiBold)
                        Slider(value = initialMass.toFloat(), onValueChange = { initialMass = it.toDouble(); if (finalMass == 0.0) finalMass = it.toDouble() }, valueRange = 1f..10f)
                        Text("Final mass: %.2f g".format(finalMass), fontWeight = FontWeight.SemiBold)
                        Slider(value = finalMass.toFloat(), onValueChange = { finalMass = it.toDouble() }, valueRange = 0.5f..15f)
                        ResultLine("Change in mass", "%+.2f g".format(finalMass - initialMass))
                        ResultLine("Percentage change", "%+.1f%%".format(percentageChange))
                        Text(if (percentageChange > 0) "The tissue gained mass. Water entered the cells by osmosis." else if (percentageChange < 0) "The tissue lost mass. Water moved out of the cells by osmosis." else "There was no net change in mass.")
                        Text("A single observation cannot establish the isotonic concentration. Repeat across several concentrations and plot percentage change against concentration.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            else -> {
                item {
                    LabCard("Chemistry · Acid-base titration", "Explore titre calculations using concordant readings. This is a calculation workbench, not a simulated chemical reaction.") {
                        Text("Pipette volume: %.1f cm³".format(acidVolume), fontWeight = FontWeight.SemiBold)
                        Slider(value = acidVolume, onValueChange = { acidVolume = it }, valueRange = 10f..50f)
                        Text("Burette titre: %.2f cm³".format(titre), fontWeight = FontWeight.SemiBold)
                        Slider(value = titre, onValueChange = { titre = it }, valueRange = 10f..50f)
                        ResultLine("Titre / pipette volume", "%.4f".format(titre / acidVolume))
                        ResultLine("Mean titre (one reading)", "%.2f cm³".format(titre))
                        Text("For a real experiment, record the rough titre and repeat until at least two accurate titres agree closely. Use the mean of concordant titres.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Practical integrity", fontWeight = FontWeight.Bold)
                    Text("These are local teaching models. They do not replace real apparatus, experimental observations, laboratory safety instruction or practical assessment.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    Text("Next integration: saved lab notebooks, repeat measurements, graphs, curriculum mapping and Cortex feedback.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

@Composable
private fun LabCard(title: String, description: String, content: @Composable ColumnScope.() -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(description, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
            content()
        }
    }
}

@Composable
private fun ResultLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontWeight = FontWeight.Bold)
    }
}


@Composable
internal fun NativeVirtualLabEntryCard(onOpen: () -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Virtual Lab", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text("Run interactive Physics, Biology and Chemistry investigations. Models work on this device without a network connection.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(onClick = onOpen, modifier = Modifier.fillMaxWidth()) { Text("Open Virtual Lab") }
        }
    }
}
