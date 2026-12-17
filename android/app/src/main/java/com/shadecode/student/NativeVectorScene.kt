package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

internal data class NativeVectorPoint(val x: Float, val y: Float)

internal data class NativeVectorElement(
    val id: String,
    val type: String,
    val points: List<NativeVectorPoint>,
    val label: String = "",
    val radius: Float = 0f,
    val palette: String = "primary",
)

internal data class NativeVectorScene(
    val width: Float,
    val height: Float,
    val description: String,
    val elements: List<NativeVectorElement>,
    val durationMillis: Long = 0L,
)

/** Position where a non-text primitive's label should be attached. */
internal fun nativeVectorLabelAnchor(element: NativeVectorElement): NativeVectorPoint? {
    if (element.label.isBlank() || element.points.isEmpty()) return null
    val first = element.points.first()
    val last = element.points.last()
    return when (element.type) {
        "line" -> NativeVectorPoint((first.x + last.x) / 2f, (first.y + last.y) / 2f)
        "arrow", "polyline" -> last
        "circle" -> NativeVectorPoint(first.x + element.radius, first.y)
        "rect" -> NativeVectorPoint(min(first.x, last.x), min(first.y, last.y))
        "text" -> first
        else -> null
    }
}


internal data class NativeVectorValidationResult(
    val scene: NativeVectorScene?,
    val errors: List<String>,
) {
    val isValid: Boolean get() = scene != null && errors.isEmpty()
}

/**
 * Strict authoring validation. Unlike a best-effort renderer, this rejects the whole
 * scene when any authored element is malformed, so mistakes are not silently hidden.
 */
internal fun validateNativeVectorScene(json: String): NativeVectorValidationResult {
    val errors = mutableListOf<String>()
    val root = runCatching { JSONObject(json) }.getOrElse {
        return NativeVectorValidationResult(null, listOf("Scene must be a valid JSON object."))
    }
    val preset = root.opt("preset")
    if (preset != null && preset != JSONObject.NULL) {
        if (preset !is String || preset.isBlank()) {
            errors += "Preset must be a non-empty string."
        } else {
            val scene = nativeVectorPreset(preset)
            if (scene == null) errors += "Unknown vector preset: $preset."
            return NativeVectorValidationResult(scene.takeIf { errors.isEmpty() }, errors)
        }
    }
    fun number(name: String, default: Double? = null): Double? {
        val value = root.opt(name)
        if (value == null && default != null) return default
        return (value as? Number)?.toDouble()
    }
    val width = number("width", 100.0)
    val height = number("height", 100.0)
    if (width == null || !width.isFinite() || width !in 1.0..4096.0) errors += "Width must be between 1 and 4096."
    if (height == null || !height.isFinite() || height !in 1.0..4096.0) errors += "Height must be between 1 and 4096."
    val description = root.opt("description")
    if (description != null && description != JSONObject.NULL && description !is String) {
        errors += "Description must be text."
    } else if (((description as? String)?.length ?: 0) > 500) {
        errors += "Description must be 500 characters or fewer."
    }
    val durationValue = root.opt("durationMs")
    val duration = when {
        durationValue == null -> 0L
        durationValue is Number && durationValue.toDouble().isFinite() &&
            durationValue.toDouble() % 1.0 == 0.0 -> durationValue.toLong()
        else -> -1L
    }
    if (duration !in 0L..60_000L) errors += "Animation duration must be a whole number from 0 to 60000 milliseconds."
    val elements = root.opt("elements") as? JSONArray
    if (elements == null || elements.length() !in 1..128) {
        errors += "A scene must contain between 1 and 128 elements."
    } else {
        val ids = mutableSetOf<String>()
        for (index in 0 until elements.length()) {
            val item = elements.opt(index) as? JSONObject
            if (item == null) {
                errors += "Element ${index + 1} must be an object."
                continue
            }
            val type = (item.opt("type") as? String)?.lowercase()
            if (type !in setOf("line", "arrow", "polyline", "circle", "rect", "text")) {
                errors += "Element ${index + 1} has an unsupported type."
                continue
            }
            val rawId = item.opt("id")
            if (rawId != null && rawId != JSONObject.NULL && rawId !is String) {
                errors += "Element ${index + 1} ID must be text."
            }
            val suppliedId = (rawId as? String)?.takeIf { it.isNotBlank() }
            if (suppliedId != null && suppliedId.length > 64) {
                errors += "Element ${index + 1} ID must be 64 characters or fewer."
            }
            val id = suppliedId?.take(64) ?: "element-$index"
            if (!ids.add(id)) errors += "Element ID '$id' is duplicated."
            val label = item.opt("label")
            if (label != null && label != JSONObject.NULL && label !is String) {
                errors += "Element '$id' label must be text."
            } else if (((label as? String)?.length ?: 0) > 120) {
                errors += "Element '$id' label must be 120 characters or fewer."
            }
            val palette = item.opt("palette")
            if (palette != null && palette != JSONObject.NULL &&
                (palette !is String || palette !in setOf("primary", "secondary", "accent", "muted"))) {
                errors += "Element '$id' uses an unsupported palette token."
            }
            val points = item.opt("points") as? JSONArray
            val pointCountValid = points != null && when (type) {
                "circle", "text" -> points.length() == 1
                "line", "arrow", "rect" -> points.length() == 2
                "polyline" -> points.length() in 2..64
                else -> false
            }
            if (points == null || !pointCountValid) {
                val requirement = when (type) {
                    "circle", "text" -> "exactly 1 point"
                    "line", "arrow", "rect" -> "exactly 2 points"
                    else -> "2 to 64 points"
                }
                errors += "Element '$id' must contain $requirement."
                continue
            }
            for (pointIndex in 0 until points.length()) {
                val point = points.opt(pointIndex) as? JSONObject
                val x = point?.opt("x") as? Number
                val y = point?.opt("y") as? Number
                val validX = x?.toDouble()?.takeIf { value -> value.isFinite() && width != null && value >= 0.0 && value <= width }
                val validY = y?.toDouble()?.takeIf { value -> value.isFinite() && height != null && value >= 0.0 && value <= height }
                if (validX == null || validY == null) {
                    errors += "Element '$id' point ${pointIndex + 1} is outside the scene or invalid."
                }
            }
            if (type == "circle") {
                val radiusValue = item.opt("radius")
                val radius = when {
                    radiusValue == null -> 4.0
                    radiusValue is Number -> radiusValue.toDouble()
                    else -> Double.NaN
                }
                if (!radius.isFinite() || radius !in 1.0..128.0) {
                    errors += "Circle '$id' radius must be between 1 and 128."
                }
            }
        }
    }
    if (errors.isNotEmpty()) return NativeVectorValidationResult(null, errors.distinct())
    val scene = parseNativeVectorSceneUnchecked(json)
    if (scene == null) return NativeVectorValidationResult(null, listOf("Scene could not be parsed."))
    return NativeVectorValidationResult(scene, emptyList())
}

internal fun parseNativeVectorScene(json: String): NativeVectorScene? =
    validateNativeVectorScene(json).scene

private fun parseNativeVectorSceneUnchecked(json: String): NativeVectorScene? = runCatching {

    val root = JSONObject(json)
    root.optString("preset").takeIf { it.isNotBlank() }?.let { preset ->
        return@runCatching nativeVectorPreset(preset) ?: error("Unknown vector preset")
    }
    val width = root.optDouble("width", 100.0).toFloat()
    val height = root.optDouble("height", 100.0).toFloat()
    require(width in 1f..4096f && height in 1f..4096f)
    val source = root.optJSONArray("elements") ?: JSONArray()
    require(source.length() in 1..128)
    val elements = buildList {
        for (index in 0 until source.length()) {
            val item = source.optJSONObject(index) ?: continue
            val type = item.optString("type").lowercase()
            if (type !in setOf("line", "arrow", "polyline", "circle", "rect", "text")) continue
            val rawPoints = item.optJSONArray("points") ?: JSONArray()
            val points = buildList {
                for (pointIndex in 0 until rawPoints.length()) {
                    val point = rawPoints.optJSONObject(pointIndex) ?: continue
                    val x = point.optDouble("x", Double.NaN).toFloat()
                    val y = point.optDouble("y", Double.NaN).toFloat()
                    if (x.isFinite() && y.isFinite() && x in 0f..width && y in 0f..height) {
                        add(NativeVectorPoint(x, y))
                    }
                }
            }
            val minimumPoints = if (type == "circle" || type == "text") 1 else 2
            if (points.size < minimumPoints) continue
            add(
                NativeVectorElement(
                    id = item.optString("id").take(64).ifBlank { "element-$index" },
                    type = type,
                    points = points.take(64),
                    label = item.optString("label").take(120),
                    radius = item.optDouble("radius", 4.0).toFloat().coerceIn(1f, 128f),
                    palette = item.optString("palette", "primary").takeIf {
                        it in setOf("primary", "secondary", "accent", "muted")
                    } ?: "primary",
                ),
            )
        }
    }
    require(elements.isNotEmpty())
    NativeVectorScene(
        width = width,
        height = height,
        description = root.optString("description").take(500),
        elements = elements,
        durationMillis = root.optLong("durationMs", 0L).coerceIn(0L, 60_000L),
    )
}.getOrNull()

/** Accessible spoken summary, including visible diagram labels for screen-reader users. */
internal fun nativeVectorAccessibilityDescription(scene: NativeVectorScene): String {
    val summary = scene.description.ifBlank { "Educational vector diagram" }
    val labels = scene.elements.map { it.label.trim() }
        .filter { it.isNotBlank() }
        .distinct()
    return if (labels.isEmpty()) summary else summary + ". Diagram labels: " + labels.joinToString(", ") + "."
}

/** A bounded, deterministic animation clock. Reduced-motion mode always resolves to its final frame. */
internal fun nativeVectorAnimationProgress(elapsedMillis: Long, durationMillis: Long, reducedMotion: Boolean): Float {
    if (reducedMotion || durationMillis <= 0L) return 1f
    return (elapsedMillis.coerceAtLeast(0L).toFloat() / durationMillis.toFloat()).coerceIn(0f, 1f)
}

/** Remaining animation time, used to resume a paused scene without restarting its clock. */
internal fun nativeVectorRemainingDurationMillis(durationMillis: Long, progress: Float): Long {
    if (durationMillis <= 0L) return 0L
    return (durationMillis.toDouble() * (1f - progress.coerceIn(0f, 1f))).toLong()
}

/** Produces a compact text-only fallback for low-end screens and accessibility/debug output. */
internal fun renderNativeVectorAscii(scene: NativeVectorScene, columns: Int = 40, rows: Int = 16): String {
    val width = columns.coerceIn(12, 80)
    val height = rows.coerceIn(6, 32)
    val grid = Array(height) { CharArray(width) { ' ' } }
    fun project(point: NativeVectorPoint): Pair<Int, Int> =
        ((point.x / scene.width) * (width - 1)).roundToInt().coerceIn(0, width - 1) to
            ((point.y / scene.height) * (height - 1)).roundToInt().coerceIn(0, height - 1)
    fun plot(x: Int, y: Int, char: Char = '*') {
        if (x in 0 until width && y in 0 until height) grid[y][x] = char
    }
    fun line(a: Pair<Int, Int>, b: Pair<Int, Int>, char: Char = '*') {
        var x = a.first; var y = a.second
        val dx = kotlin.math.abs(b.first - x); val sx = if (x < b.first) 1 else -1
        val dy = -kotlin.math.abs(b.second - y); val sy = if (y < b.second) 1 else -1
        var error = dx + dy
        while (true) {
            plot(x, y, char)
            if (x == b.first && y == b.second) break
            val twice = 2 * error
            if (twice >= dy) { error += dy; x += sx }
            if (twice <= dx) { error += dx; y += sy }
        }
    }
    scene.elements.forEach { element ->
        val points = element.points.map(::project)
        when (element.type) {
            "line" -> line(points.first(), points.last())
            "arrow" -> {
                val start = points.first()
                val end = points.last()
                line(start, end)
                val dx = end.first - start.first
                val dy = end.second - start.second
                val arrowHead = if (kotlin.math.abs(dx) >= kotlin.math.abs(dy)) {
                    if (dx >= 0) '>' else '<'
                } else {
                    if (dy >= 0) 'v' else '^'
                }
                plot(end.first, end.second, arrowHead)
            }
            "polyline" -> points.zipWithNext().forEach { line(it.first, it.second) }
            "rect" -> {
                val a = points.first(); val b = points.last()
                for (x in min(a.first, b.first)..max(a.first, b.first)) {
                    plot(x, a.second, '#'); plot(x, b.second, '#')
                }
                for (y in min(a.second, b.second)..max(a.second, b.second)) {
                    plot(a.first, y, '#'); plot(b.first, y, '#')
                }
            }
            "circle" -> {
                val center = points.first()
                val radiusX = max(1, (element.radius / scene.width * (width - 1)).roundToInt())
                val radiusY = max(1, (element.radius / scene.height * (height - 1)).roundToInt())
                for (step in 0 until 48) {
                    val angle = step * Math.PI / 24.0
                    plot(center.first + (kotlin.math.cos(angle) * radiusX).roundToInt(),
                        center.second + (kotlin.math.sin(angle) * radiusY).roundToInt(), 'o')
                }
            }
            "text" -> {
                val (x, y) = points.first()
                element.label.take(width - x).forEachIndexed { index, char -> plot(x + index, y, char) }
            }
        }
        if (element.type != "text") {
            nativeVectorLabelAnchor(element)?.let { labelAnchor ->
                val (anchorX, anchorY) = project(labelAnchor)
                val label = element.label
                val labelX = if (anchorX + 1 + label.length <= width) anchorX + 1
                    else (anchorX - label.length).coerceAtLeast(0)
                val labelY = (anchorY - 1).coerceAtLeast(0)
                label.forEachIndexed { index, char -> plot(labelX + index, labelY, char) }
            }
        }
    }
    return grid.joinToString("\n") { String(it) }.trimEnd()
}
