package com.shadecode.student

private fun vp(x: Float, y: Float) = NativeVectorPoint(x, y)
private fun ve(
    id: String,
    type: String,
    vararg points: NativeVectorPoint,
    label: String = "",
    radius: Float = 0f,
    palette: String = "primary",
) = NativeVectorElement(id, type, points.toList(), label, radius, palette)

/**
 * Small, named curriculum scenes. Presets are deterministic, offline and use only
 * the same bounded primitives accepted by teacher-authored scene JSON.
 */
internal fun nativeVectorPreset(name: String): NativeVectorScene? {
    val key = name.trim().lowercase().replace('_', '-')
    val elements = when (key) {
        "forces", "force-vector" -> listOf(
            ve("body", "circle", vp(34f, 35f), radius = 9f),
            ve("force", "arrow", vp(34f, 35f), vp(88f, 35f), label = "F", palette = "accent"),
            ve("weight", "arrow", vp(34f, 35f), vp(34f, 65f), label = "W", palette = "secondary"),
            ve("normal", "arrow", vp(34f, 35f), vp(34f, 7f), label = "N", palette = "secondary"),
        )
        "waves", "transverse-wave" -> listOf(
            ve("equilibrium", "line", vp(5f, 35f), vp(95f, 35f), palette = "muted"),
            ve("wave", "polyline",
                vp(5f, 35f), vp(15f, 19f), vp(25f, 9f), vp(35f, 19f), vp(45f, 35f),
                vp(55f, 51f), vp(65f, 61f), vp(75f, 51f), vp(85f, 35f), vp(95f, 19f),
                palette = "accent"),
            ve("crest-label", "text", vp(19f, 7f), label = "crest", palette = "secondary"),
            ve("amplitude", "arrow", vp(25f, 35f), vp(25f, 9f), palette = "secondary"),
        )
        "graphs", "coordinate-graph" -> listOf(
            ve("x-axis", "arrow", vp(8f, 88f), vp(94f, 88f)),
            ve("y-axis", "arrow", vp(8f, 88f), vp(8f, 8f)),
            ve("curve", "polyline",
                vp(12f, 78f), vp(24f, 65f), vp(36f, 55f), vp(48f, 48f),
                vp(60f, 43f), vp(72f, 39f), vp(86f, 36f), palette = "accent"),
            ve("x-label", "text", vp(91f, 96f), label = "x"),
            ve("y-label", "text", vp(2f, 8f), label = "y"),
        )
        "circuits", "simple-circuit" -> listOf(
            ve("top-wire", "line", vp(18f, 20f), vp(42f, 20f)),
            ve("resistor", "rect", vp(42f, 14f), vp(62f, 26f), palette = "accent"),
            ve("right-wire", "line", vp(62f, 20f), vp(82f, 20f)),
            ve("right-side", "line", vp(82f, 20f), vp(82f, 72f)),
            ve("bottom-wire", "line", vp(82f, 72f), vp(18f, 72f)),
            ve("left-wire-top", "line", vp(18f, 20f), vp(18f, 43f)),
            ve("battery-long", "line", vp(10f, 43f), vp(26f, 43f), palette = "secondary"),
            ve("battery-short", "line", vp(13f, 50f), vp(23f, 50f), palette = "secondary"),
            ve("left-wire-bottom", "line", vp(18f, 50f), vp(18f, 72f)),
            ve("resistor-label", "text", vp(44f, 10f), label = "R"),
            ve("battery-label", "text", vp(28f, 49f), label = "cell"),
        )
        "particles", "particle-model" -> listOf(
            ve("particle-1", "circle", vp(22f, 24f), radius = 5f, palette = "accent"),
            ve("particle-2", "circle", vp(48f, 24f), radius = 5f, palette = "accent"),
            ve("particle-3", "circle", vp(74f, 24f), radius = 5f, palette = "accent"),
            ve("particle-4", "circle", vp(22f, 58f), radius = 5f, palette = "accent"),
            ve("particle-5", "circle", vp(48f, 58f), radius = 5f, palette = "accent"),
            ve("particle-6", "circle", vp(74f, 58f), radius = 5f, palette = "accent"),
            ve("container", "rect", vp(8f, 8f), vp(88f, 76f), palette = "muted"),
        )
        "flowchart", "process-flow" -> listOf(
            ve("start", "rect", vp(34f, 5f), vp(66f, 19f), palette = "secondary"),
            ve("start-label", "text", vp(40f, 14f), label = "Start"),
            ve("first-arrow", "arrow", vp(50f, 19f), vp(50f, 31f)),
            ve("process", "rect", vp(28f, 31f), vp(72f, 49f), palette = "accent"),
            ve("process-label", "text", vp(34f, 42f), label = "Process"),
            ve("second-arrow", "arrow", vp(50f, 49f), vp(50f, 61f)),
            ve("end", "rect", vp(34f, 61f), vp(66f, 76f), palette = "secondary"),
            ve("end-label", "text", vp(42f, 71f), label = "End"),
        )
        else -> return null
    }
    val description = when (key) {
        "forces", "force-vector" -> "A body with force, weight and normal reaction vectors."
        "waves", "transverse-wave" -> "A transverse wave showing its equilibrium line, crest and amplitude."
        "graphs", "coordinate-graph" -> "A coordinate graph with labelled axes and a rising curve."
        "circuits", "simple-circuit" -> "A simple closed circuit with a cell and a resistor."
        "particles", "particle-model" -> "A particle model showing particles inside a container."
        else -> "A simple process flowchart from start through a process to end."
    }
    return NativeVectorScene(100f, 100f, description, elements)
}
