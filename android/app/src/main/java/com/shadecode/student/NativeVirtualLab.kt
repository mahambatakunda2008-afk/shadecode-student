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
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.PI
import kotlin.math.sqrt
import java.util.UUID

/** Native, offline-first practical workbench with a durable local notebook. */
@Composable
internal fun NativeVirtualLabScreen(
    padding: androidx.compose.foundation.layout.PaddingValues,
    session: NativeSession,
    api: NativeApi,
    onBack: () -> Unit,
) {
    var activity by remember { mutableStateOf("Physics") }
    var lengthCm by remember { mutableStateOf(50f) }
    var cycles by remember { mutableStateOf(10f) }
    var measuredSeconds by remember { mutableStateOf(14.2f) }
    var concentration by remember { mutableStateOf(0.5f) }
    var initialMass by remember { mutableStateOf(5f) }
    var finalMass by remember { mutableStateOf(5f) }
    var acidVolume by remember { mutableStateOf(25f) }
    var acidConcentration by remember { mutableStateOf(0.1f) }
    var titre by remember { mutableStateOf(24.8f) }
    var accountId by remember { mutableStateOf("device-local") }
    var readings by remember { mutableStateOf<List<NativeLabNotebookEntry>>(emptyList()) }
    var showNotebook by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val store = remember(context) { NativeStore(context) }
    val scope = rememberCoroutineScope()

    BackHandler(onBack = onBack)
    LaunchedEffect(store) {
        val session = withContext(Dispatchers.IO) { store.readSession() }
        accountId = session?.userId?.takeIf { it.isNotBlank() } ?: "device-local"
        readings = withContext(Dispatchers.IO) { store.readLabNotebook(accountId) }
    }

    val period = 2.0 * PI * sqrt((lengthCm / 100.0) / 9.81)
    val predictedTime = period * cycles
    val measuredPeriod = measuredSeconds / cycles.coerceAtLeast(1f)
    val gravity = 4.0 * PI * PI * (lengthCm / 100.0) / (measuredPeriod * measuredPeriod)
    val percentage = if (initialMass == 0f) 0f else (finalMass - initialMass) / initialMass * 100f
    val baseConcentration = if (titre > 0f) acidConcentration * acidVolume / titre else 0f
    val visible = readings.filter { it.activity == activity }

    fun saveReading(summary: String, detail: String) {
        val entry = NativeLabNotebookEntry(UUID.randomUUID().toString(), activity, summary, detail, System.currentTimeMillis())
        val updated = (listOf(entry) + readings).take(250)
        readings = updated
        scope.launch(Dispatchers.IO) { store.saveLabNotebook(accountId, updated) }
    }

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
                    ShadecodeSpeechSynthesisControls(
                        text = when (activity) {
                            "Physics" -> "Physics practical: simple pendulum. Change the pendulum length and count complete oscillations. Current length ${lengthCm.toInt()} centimetres. Current number of oscillations ${cycles.toInt()}. Predicted period ${"%.3f".format(period)} seconds. Entered measured time ${"%.2f".format(measuredSeconds)} seconds. Calculated gravitational acceleration ${"%.3f".format(gravity)} metres per second squared."
                            "Biology" -> "Biology practical: osmosis in potato tissue. Initial mass ${initialMass} grams. Final mass ${finalMass} grams. Percentage mass change ${"%.2f".format(percentage)} percent. Compare mass changes across concentrations to investigate water movement through partially permeable membranes."
                            else -> "Chemistry practical: acid base titration. Acid volume ${acidVolume} millilitres. Acid concentration ${acidConcentration} moles per litre. Mean titre ${titre} millilitres. Calculated base concentration ${"%.3f".format(baseConcentration)} moles per litre. Record concordant titres and use the balanced equation to determine the mole ratio."
                        },
                        session = session,
                        api = api,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                }
                OutlinedButton(onClick = onBack) { Text("Back") }
            }
        }
        item {
            androidx.compose.material3.SingleChoiceSegmentedButtonRow(
                modifier = Modifier.fillMaxWidth(),
            ) {
                listOf("Physics", "Biology", "Chemistry").forEachIndexed { index, name ->
                    SegmentedButton(
                        selected = activity == name,
                        onClick = { activity = name },
                        shape = androidx.compose.material3.SegmentedButtonDefaults.itemShape(index = index, count = 3),
                    ) {
                        Text(name, maxLines = 1)
                    }
                }
            }
        }
        when (activity) {
            "Physics" -> item {
                LabCard("Physics · Simple pendulum", "Change length and compare the measured period. Enter a time for the selected number of complete oscillations.") {
                    Text("Length: %.0f cm".format(lengthCm), fontWeight = FontWeight.SemiBold)
                    Slider(value = lengthCm, onValueChange = { lengthCm = it }, valueRange = 10f..150f)
                    Text("Complete oscillations: %.0f".format(cycles), fontWeight = FontWeight.SemiBold)
                    Slider(value = cycles, onValueChange = { cycles = it }, valueRange = 5f..50f, steps = 8)
                    ResultLine("Predicted period", "%.3f s".format(period))
                    ResultLine("Predicted total time", "%.2f s".format(predictedTime))
                    Text("Entered measured time: %.2f s".format(measuredSeconds), fontWeight = FontWeight.SemiBold)
                    Slider(value = measuredSeconds, onValueChange = { measuredSeconds = it }, valueRange = 5f..60f)
                    ResultLine("Measured period", "%.3f s".format(measuredPeriod))
                    ResultLine("Calculated g", "%.3f m s⁻²".format(gravity))
                    Text("For a real practical, use a stopwatch and enter the observed time. This editable value is not a sensor measurement.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    Button(onClick = {
                        saveReading(
                            "L %.2f m · t %.2f s · g %.3f m s⁻²".format(lengthCm / 100f, measuredSeconds, gravity),
                            "Oscillations: %.0f; T = %.4f s; predicted T = %.4f s; g = 4π²L/T². Assumes small angular displacement, light string, point-mass bob and negligible air resistance.".format(cycles, measuredPeriod, period),
                        )
                    }, modifier = Modifier.fillMaxWidth()) { Text("Save measurement") }
                }
            }
            "Biology" -> item {
                LabCard("Biology · Osmosis in potato tissue", "Record initial and final masses for potato cylinders immersed in solutions of different concentrations.") {
                    Text("Sucrose concentration: %.2f mol dm⁻³".format(concentration), fontWeight = FontWeight.SemiBold)
                    Slider(value = concentration, onValueChange = { concentration = it }, valueRange = 0f..1f)
                    Text("Initial mass: %.2f g".format(initialMass), fontWeight = FontWeight.SemiBold)
                    Slider(value = initialMass, onValueChange = { initialMass = it }, valueRange = 1f..10f)
                    Text("Final mass: %.2f g".format(finalMass), fontWeight = FontWeight.SemiBold)
                    Slider(value = finalMass, onValueChange = { finalMass = it }, valueRange = 0.5f..15f)
                    ResultLine("Change in mass", "%+.2f g".format(finalMass - initialMass))
                    ResultLine("Percentage change", "%+.2f%%".format(percentage))
                    Text(if (percentage > 0) "Mass increased: water entered the tissue by osmosis." else if (percentage < 0) "Mass decreased: water left the tissue by osmosis." else "No net change in mass.")
                    Text("Repeat at several concentrations. Estimate the isotonic concentration where percentage change in mass is zero.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    Button(onClick = {
                        saveReading(
                            "%.2f mol dm⁻³ · %+.2f%% mass change".format(concentration, percentage),
                            "Initial mass: %.3f g; final mass: %.3f g; change: %+.3f g; percentage = (final − initial) / initial × 100.".format(initialMass, finalMass, finalMass - initialMass),
                        )
                    }, modifier = Modifier.fillMaxWidth()) { Text("Save measurement") }
                }
            }
            else -> item {
                LabCard("Chemistry · Acid-base titration", "Calculate an unknown alkali concentration from a monoprotic acid and monobasic alkali using 1:1 stoichiometry.") {
                    Text("Known acid concentration: %.3f mol dm⁻³".format(acidConcentration), fontWeight = FontWeight.SemiBold)
                    Slider(value = acidConcentration, onValueChange = { acidConcentration = it }, valueRange = 0.02f..0.5f)
                    Text("Pipetted acid volume: %.2f cm³".format(acidVolume), fontWeight = FontWeight.SemiBold)
                    Slider(value = acidVolume, onValueChange = { acidVolume = it }, valueRange = 10f..50f)
                    Text("Alkali titre: %.2f cm³".format(titre), fontWeight = FontWeight.SemiBold)
                    Slider(value = titre, onValueChange = { titre = it }, valueRange = 10f..50f)
                    ResultLine("Calculated alkali concentration", "%.4f mol dm⁻³".format(baseConcentration))
                    Text("Repeat and record each accurate titre. Use concordant titres for the final mean, not the rough titre.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                    Button(onClick = {
                        saveReading(
                            "Titre %.2f cm³ · alkali %.4f mol dm⁻³".format(titre, baseConcentration),
                            "Acid: %.4f mol dm⁻³ × %.2f cm³; titre: %.2f cm³. For 1:1 stoichiometry, CₐVₐ = CᵦVᵦ. This is a calculation from entered data, not a simulated endpoint.".format(acidConcentration, acidVolume, titre),
                        )
                    }, modifier = Modifier.fillMaxWidth()) { Text("Save titre") }
                }
            }
        }
        item {
            OutlinedButton(
                onClick = { showNotebook = !showNotebook },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text((if (showNotebook) "Hide" else "Open") + " notebook · " + visible.size + " saved")
            }
        }
        if (showNotebook) {
            item {
                LabCard("Notebook · " + activity, "Saved locally and available without internet.") {
                    if (visible.isEmpty()) {
                        Text("No measurements saved for this practical yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        visible.forEachIndexed { index, entry ->
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text((index + 1).toString() + ". " + entry.summary, fontWeight = FontWeight.SemiBold)
                                Text(entry.detail, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
                                Text(java.text.DateFormat.getDateTimeInstance().format(java.util.Date(entry.createdAt)), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
                            }
                            if (index != visible.lastIndex) androidx.compose.material3.HorizontalDivider()
                        }
                    }
                }
            }
        }
        item {
            Text(
                "Notebook entries preserve your records, not proof of physical practical competence.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                style = MaterialTheme.typography.labelSmall,
                modifier = Modifier.padding(bottom = 8.dp),
            )
        }
    }
}

@Composable
private fun LabCard(title: String, description: String, content: @Composable ColumnScope.() -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), shape = MaterialTheme.shapes.large) {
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
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), shape = MaterialTheme.shapes.large) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Virtual Lab", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text("Run native Physics, Biology and Chemistry investigations. Save repeat measurements in an offline notebook on this device.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(onClick = onOpen, modifier = Modifier.fillMaxWidth()) { Text("Open Virtual Lab") }
        }
    }
}
