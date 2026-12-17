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

internal fun parseNativeVectorScene(json: String): NativeVectorScene? = runCatching {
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
            "line", "arrow" -> line(points.first(), points.last(), if (element.type == "arrow") '>' else '*')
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
                val radius = max(1, (element.radius / scene.width * width).roundToInt())
                for (step in 0 until 48) {
                    val angle = step * Math.PI / 24.0
                    plot(center.first + (kotlin.math.cos(angle) * radius).roundToInt(),
                        center.second + (kotlin.math.sin(angle) * radius).roundToInt(), 'o')
                }
            }
            "text" -> {
                val (x, y) = points.first()
                element.label.take(width - x).forEachIndexed { index, char -> plot(x + index, y, char) }
            }
        }
    }
    return grid.joinToString("\n") { String(it) }.trimEnd()
}
