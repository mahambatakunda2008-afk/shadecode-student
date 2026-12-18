package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.storage.DesktopDatabase
import org.json.JSONArray
import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.UUID
import kotlin.math.PI
import kotlin.math.sqrt

private data class DesktopLabEntry(
    val id: String,
    val activity: String,
    val summary: String,
    val detail: String,
    val createdAt: Long,
)

private fun desktopLabPath(accountId: String): Path {
    val digest = MessageDigest.getInstance("SHA-256")
        .digest(accountId.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
    return DesktopDatabase.defaultDataDirectory().resolve("virtual-lab").resolve("$digest.json")
}

private fun readDesktopLabNotebook(path: Path): List<DesktopLabEntry> = runCatching {
    if (!Files.isRegularFile(path)) return@runCatching emptyList()
    val rows = JSONArray(Files.readString(path))
    buildList {
        for (index in 0 until rows.length()) {
            val row = rows.optJSONObject(index) ?: continue
            val id = row.optString("id")
            val activity = row.optString("activity")
            val summary = row.optString("summary")
            if (id.isNotBlank() && activity in setOf("Physics", "Biology", "Chemistry") && summary.isNotBlank()) {
                add(DesktopLabEntry(id, activity, summary, row.optString("detail"), row.optLong("createdAt")))
            }
        }
    }.take(250)
}.getOrDefault(emptyList())

private fun writeDesktopLabNotebook(path: Path, entries: List<DesktopLabEntry>) {
    Files.createDirectories(path.parent)
    val rows = JSONArray()
    entries.take(250).forEach { entry ->
        rows.put(JSONObject()
            .put("id", entry.id)
            .put("activity", entry.activity)
            .put("summary", entry.summary)
            .put("detail", entry.detail)
            .put("createdAt", entry.createdAt))
    }
    val temporary = path.resolveSibling(path.fileName.toString() + ".tmp")
    Files.writeString(temporary, rows.toString())
    try {
        Files.move(temporary, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    } catch (_: Exception) {
        Files.move(temporary, path, StandardCopyOption.REPLACE_EXISTING)
    }
}

private val LabCyan = Color(0xFF62D9F5)
private val LabWhite = Color(0xFFF4F7FC)
private val LabMuted = Color(0xFF9AAAC2)

@Composable
fun NativeVirtualLabScreen(accountId: String) {
    val notebookPath = remember(accountId) { desktopLabPath(accountId) }
    var activity by remember(accountId) { mutableStateOf("Physics") }
    var lengthCm by remember { mutableStateOf(50f) }
    var cycles by remember { mutableStateOf(10f) }
    var measuredSeconds by remember { mutableStateOf(14.2f) }
    var concentration by remember { mutableStateOf(0.5f) }
    var initialMass by remember { mutableStateOf(5f) }
    var finalMass by remember { mutableStateOf(5f) }
    var acidVolume by remember { mutableStateOf(25f) }
    var acidConcentration by remember { mutableStateOf(0.1f) }
    var titre by remember { mutableStateOf(24.8f) }
    var notebook by remember(notebookPath) { mutableStateOf(readDesktopLabNotebook(notebookPath)) }
    var showNotebook by remember { mutableStateOf(false) }
    var saveMessage by remember { mutableStateOf<String?>(null) }

    val period = 2.0 * PI * sqrt((lengthCm / 100.0) / 9.81)
    val measuredPeriod = measuredSeconds / cycles.coerceAtLeast(1f)
    val gravity = 4.0 * PI * PI * (lengthCm / 100.0) / (measuredPeriod * measuredPeriod)
    val percentage = if (initialMass == 0f) 0f else (finalMass - initialMass) / initialMass * 100f
    val baseConcentration = if (titre > 0f) acidConcentration * acidVolume / titre else 0f
    val visibleEntries = notebook.filter { it.activity == activity }

    fun saveReading(summary: String, detail: String) {
        val entry = DesktopLabEntry(UUID.randomUUID().toString(), activity, summary, detail, System.currentTimeMillis())
        val updated = (listOf(entry) + notebook).take(250)
        runCatching { writeDesktopLabNotebook(notebookPath, updated) }
            .onSuccess { notebook = updated; saveMessage = "Measurement saved on this PC." }
            .onFailure { saveMessage = "Could not save this measurement: ${it.message ?: "storage error"}" }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 4.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text("VIRTUAL LAB", color = LabCyan, style = MaterialTheme.typography.labelMedium)
                Text("Investigate. Measure. Explain.", color = LabWhite, style = MaterialTheme.typography.headlineMedium)
                Text("Offline practical workbench for Physics, Biology and Chemistry. Calculations use the values you enter, not simulated sensor readings.", color = LabMuted)
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("Physics", "Biology", "Chemistry").forEach { name ->
                    if (activity == name) Button(onClick = { activity = name; saveMessage = null }) { Text(name) }
                    else OutlinedButton(onClick = { activity = name; saveMessage = null }) { Text(name) }
                }
            }
        }
        when (activity) {
            "Physics" -> item {
                LabPanel("Physics · Simple pendulum", "Investigate how length affects period. Enter the measured time for a set of complete oscillations.") {
                    LabSlider("Length", lengthCm, 10f..150f, "%.0f cm".format(lengthCm)) { lengthCm = it }
                    LabSlider("Complete oscillations", cycles, 5f..50f, "%.0f".format(cycles)) { cycles = it }
                    LabResult("Predicted period", "%.3f s".format(period))
                    LabResult("Predicted total time", "%.2f s".format(period * cycles))
                    LabSlider("Measured total time", measuredSeconds, 5f..60f, "%.2f s".format(measuredSeconds)) { measuredSeconds = it }
                    LabResult("Measured period", "%.3f s".format(measuredPeriod))
                    LabResult("Calculated gravitational field strength", "%.3f m s⁻²".format(gravity))
                    Text("For a real practical, use a stopwatch and enter the observed time. This value is editable and is not a sensor measurement.", color = LabMuted, style = MaterialTheme.typography.bodySmall)
                    Button(onClick = {
                        saveReading(
                            "L %.2f m · t %.2f s · g %.3f m s⁻²".format(lengthCm / 100f, measuredSeconds, gravity),
                            "Oscillations: %.0f; measured T = %.4f s; predicted T = %.4f s; g = 4π²L/T². Assumes small angular displacement, light string, point-mass bob and negligible air resistance.".format(cycles, measuredPeriod, period),
                        )
                    }, modifier = Modifier.fillMaxWidth()) { Text("Save measurement") }
                }
            }
            "Biology" -> item {
                LabPanel("Biology · Osmosis in potato tissue", "Record mass changes after potato cylinders are immersed in sucrose solutions.") {
                    LabSlider("Sucrose concentration", concentration, 0f..1f, "%.2f mol dm⁻³".format(concentration)) { concentration = it }
                    LabSlider("Initial mass", initialMass, 1f..10f, "%.2f g".format(initialMass)) { initialMass = it }
                    LabSlider("Final mass", finalMass, 0.5f..15f, "%.2f g".format(finalMass)) { finalMass = it }
                    LabResult("Change in mass", "%+.2f g".format(finalMass - initialMass))
                    LabResult("Percentage change", "%+.2f%%".format(percentage))
                    Text(if (percentage > 0) "Mass increased: water entered the tissue by osmosis." else if (percentage < 0) "Mass decreased: water left the tissue by osmosis." else "No net change in mass.")
                    Text("Repeat at several concentrations. Estimate the isotonic concentration where percentage mass change is zero.", color = LabMuted, style = MaterialTheme.typography.bodySmall)
                    Button(onClick = {
                        saveReading(
                            "%.2f mol dm⁻³ · %+.2f%% mass change".format(concentration, percentage),
                            "Initial mass: %.3f g; final mass: %.3f g; change: %+.3f g; percentage = (final − initial) / initial × 100.".format(initialMass, finalMass, finalMass - initialMass),
                        )
                    }, modifier = Modifier.fillMaxWidth()) { Text("Save measurement") }
                }
            }
            else -> item {
                LabPanel("Chemistry · Acid-base titration", "Calculate an unknown alkali concentration using a monoprotic acid and monobasic alkali with 1:1 stoichiometry.") {
                    LabSlider("Known acid concentration", acidConcentration, 0.02f..0.5f, "%.3f mol dm⁻³".format(acidConcentration)) { acidConcentration = it }
                    LabSlider("Pipetted acid volume", acidVolume, 10f..50f, "%.2f cm³".format(acidVolume)) { acidVolume = it }
                    LabSlider("Alkali titre", titre, 10f..50f, "%.2f cm³".format(titre)) { titre = it }
                    LabResult("Calculated alkali concentration", "%.4f mol dm⁻³".format(baseConcentration))
                    Text("Repeat and record accurate titres. Use concordant titres for the final mean, not the rough titre.", color = LabMuted, style = MaterialTheme.typography.bodySmall)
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
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("PRACTICAL NOTEBOOK", color = LabCyan, style = MaterialTheme.typography.labelMedium)
                    Text("${visibleEntries.size} saved records for $activity", color = LabMuted, style = MaterialTheme.typography.bodySmall)
                }
                OutlinedButton(onClick = { showNotebook = !showNotebook }) { Text(if (showNotebook) "Hide notebook" else "Open notebook") }
            }
            saveMessage?.let { Text(it, color = if (it.startsWith("Could")) Color(0xFFFFA5A5) else LabCyan, style = MaterialTheme.typography.bodySmall) }
        }
        if (showNotebook) {
            if (visibleEntries.isEmpty()) item { Text("No measurements saved for this practical yet.", color = LabMuted) }
            else items(visibleEntries, key = { it.id }) { entry ->
                Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF111B30))) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(entry.summary, color = LabWhite, style = MaterialTheme.typography.titleMedium)
                        Text(entry.detail, color = LabMuted, style = MaterialTheme.typography.bodySmall)
                        Text(java.text.DateFormat.getDateTimeInstance().format(java.util.Date(entry.createdAt)), color = LabMuted, style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
        item {
            Text("Notebook entries preserve your records. They are not proof of physical practical competence. Account data is stored locally in a separate file for this signed-in learner.", color = LabMuted, style = MaterialTheme.typography.labelSmall)
            Spacer(Modifier.height(12.dp))
        }
    }
}

@Composable
private fun LabPanel(title: String, description: String, content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFF182640))) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, color = LabWhite, style = MaterialTheme.typography.titleLarge)
            Text(description, color = LabMuted, style = MaterialTheme.typography.bodySmall)
            content()
        }
    }
}

@Composable
private fun LabSlider(label: String, value: Float, range: ClosedFloatingPointRange<Float>, display: String, onChange: (Float) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = LabWhite, modifier = Modifier.weight(1f))
            Text(display, color = LabCyan, style = MaterialTheme.typography.labelLarge)
        }
        Slider(value = value, onValueChange = onChange, valueRange = range)
    }
}

@Composable
private fun LabResult(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = LabMuted)
        Text(value, color = LabWhite, style = MaterialTheme.typography.titleSmall)
    }
}
