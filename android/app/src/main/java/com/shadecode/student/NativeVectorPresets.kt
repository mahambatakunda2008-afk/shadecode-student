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
        "vector-quantity", "vector-diagram" -> listOf(
            ve("reference-axis", "line", vp(12f, 72f), vp(88f, 72f), palette = "muted"),
            ve("vector-a", "arrow", vp(18f, 68f), vp(78f, 18f), label = "A", palette = "accent"),
            ve("magnitude-label", "text", vp(48f, 12f), label = "magnitude", palette = "secondary"),
            ve("direction-label", "text", vp(20f, 56f), label = "direction theta", palette = "secondary"),
            ve("tail-label", "text", vp(8f, 82f), label = "tail"),
        )
        "forces", "force-vector" -> listOf(
            ve("body", "circle", vp(34f, 35f), radius = 9f),
            ve("surface", "line", vp(15f, 44f), vp(65f, 44f), palette = "muted"),
            ve("force", "arrow", vp(34f, 35f), vp(88f, 35f), label = "F", palette = "accent"),
            ve("weight", "arrow", vp(34f, 35f), vp(34f, 65f), label = "W", palette = "secondary"),
            ve("normal", "arrow", vp(34f, 44f), vp(34f, 7f), label = "N", palette = "secondary"),
        )
        "longitudinal-wave", "longitudinal" -> listOf(
            // Particle spacing, not a sinusoidal displacement, represents the
            // alternating compressions and rarefactions of a longitudinal wave.
            ve("energy-transfer", "arrow", vp(10f, 35f), vp(90f, 35f), label = "energy transfer", palette = "secondary"),
            ve("particle-axis", "line", vp(6f, 62f), vp(94f, 62f), palette = "muted"),
            ve("particle-1", "circle", vp(10f, 62f), radius = 2.5f, palette = "accent"),
            ve("particle-2", "circle", vp(14f, 62f), radius = 2.5f, palette = "accent"),
            ve("particle-3", "circle", vp(18f, 62f), radius = 2.5f, palette = "accent"),
            ve("particle-4", "circle", vp(38f, 62f), radius = 2.5f, palette = "accent"),
            ve("particle-5", "circle", vp(48f, 62f), radius = 2.5f, palette = "accent"),
            ve("particle-6", "circle", vp(58f, 62f), radius = 2.5f, palette = "accent"),
            ve("particle-7", "circle", vp(78f, 62f), radius = 2.5f, palette = "accent"),
            ve("particle-8", "circle", vp(82f, 62f), radius = 2.5f, palette = "accent"),
            ve("particle-9", "circle", vp(86f, 62f), radius = 2.5f, palette = "accent"),
            ve("compression-left", "text", vp(7f, 82f), label = "compression", palette = "secondary"),
            ve("rarefaction", "text", vp(40f, 82f), label = "rarefaction", palette = "secondary"),
            ve("compression-right", "text", vp(76f, 82f), label = "compression", palette = "secondary"),
        )
        "coherent-sources", "coherent-wave-sources" -> listOf(
            // Equal-radius wavefronts are emitted in step by two sources with
            // the same frequency and a fixed phase relationship.
            ve("source-one", "circle", vp(28f, 52f), radius = 3f, palette = "accent"),
            ve("source-two", "circle", vp(72f, 52f), radius = 3f, palette = "accent"),
            ve("source-one-front-near", "circle", vp(28f, 52f), radius = 14f, palette = "secondary"),
            ve("source-one-front-far", "circle", vp(28f, 52f), radius = 27f, palette = "secondary"),
            ve("source-two-front-near", "circle", vp(72f, 52f), radius = 14f, palette = "secondary"),
            ve("source-two-front-far", "circle", vp(72f, 52f), radius = 27f, palette = "secondary"),
            ve("source-one-label", "text", vp(20f, 64f), label = "S1"),
            ve("source-two-label", "text", vp(76f, 64f), label = "S2"),
            ve("frequency-label", "text", vp(8f, 8f), label = "same frequency"),
            ve("phase-label", "text", vp(8f, 91f), label = "constant phase difference", palette = "secondary"),
        )
        "diffraction", "diffraction-wave" -> listOf(
            // Plane wavefronts approach a narrow opening in a barrier. Beyond
            // the opening, curved fronts spread into the region behind it.
            ve("upper-barrier", "line", vp(48f, 5f), vp(48f, 40f), palette = "muted"),
            ve("lower-barrier", "line", vp(48f, 60f), vp(48f, 95f), palette = "muted"),
            ve("incoming-front-1", "line", vp(14f, 12f), vp(14f, 88f), palette = "secondary"),
            ve("incoming-front-2", "line", vp(25f, 12f), vp(25f, 88f), palette = "secondary"),
            ve("incoming-front-3", "line", vp(36f, 12f), vp(36f, 88f), palette = "secondary"),
            ve("upper-spread-front", "polyline",
                vp(51f, 50f), vp(54f, 39f), vp(63f, 30f), vp(76f, 24f), vp(91f, 22f),
                palette = "accent"),
            ve("lower-spread-front", "polyline",
                vp(51f, 50f), vp(54f, 61f), vp(63f, 70f), vp(76f, 76f), vp(91f, 78f),
                palette = "accent"),
            ve("gap-label", "text", vp(51f, 46f), label = "gap", palette = "secondary"),
            ve("incoming-label", "text", vp(5f, 5f), label = "incoming wavefronts", palette = "secondary"),
            ve("spread-label", "text", vp(68f, 10f), label = "spreading", palette = "secondary"),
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
        "linear-graph", "line-graph", "linear-function" -> listOf(
            ve("x-axis", "arrow", vp(8f, 50f), vp(94f, 50f)),
            ve("y-axis", "arrow", vp(50f, 92f), vp(50f, 8f)),
            ve("negative-x-grid", "line", vp(25f, 12f), vp(25f, 88f), palette = "muted"),
            ve("positive-x-grid", "line", vp(75f, 12f), vp(75f, 88f), palette = "muted"),
            ve("negative-y-grid", "line", vp(10f, 25f), vp(90f, 25f), palette = "muted"),
            ve("positive-y-grid", "line", vp(10f, 75f), vp(90f, 75f), palette = "muted"),
            ve("linear-function", "polyline", vp(12f, 88f), vp(22f, 78f), vp(32f, 68f), vp(42f, 58f), vp(50f, 50f), vp(62f, 38f), vp(72f, 28f), vp(82f, 18f), vp(90f, 10f), palette = "accent"),
            // The grid spacing represents one unit in each direction. Numeric
            // tick labels make the straight-line example readable as a graph,
            // rather than a decorative pair of axes.
            ve("negative-x-value", "text", vp(20f, 59f), label = "-1", palette = "secondary"),
            ve("positive-x-value", "text", vp(72f, 59f), label = "1", palette = "secondary"),
            ve("positive-y-value", "text", vp(37f, 28f), label = "1", palette = "secondary"),
            ve("negative-y-value", "text", vp(34f, 78f), label = "-1", palette = "secondary"),
            ve("origin-label", "text", vp(52f, 56f), label = "O"),
            ve("x-label", "text", vp(94f, 54f), label = "x"),
            ve("y-label", "text", vp(53f, 8f), label = "y"),
        )
        "quadratic-graph", "parabola" -> listOf(
            ve("x-axis", "arrow", vp(8f, 84f), vp(94f, 84f)),
            ve("y-axis", "arrow", vp(50f, 94f), vp(50f, 8f)),
            ve("left-grid", "line", vp(20f, 18f), vp(20f, 84f), palette = "muted"),
            ve("right-grid", "line", vp(80f, 18f), vp(80f, 84f), palette = "muted"),
            ve("lower-grid", "line", vp(12f, 54f), vp(88f, 54f), palette = "muted"),
            ve("upper-grid", "line", vp(12f, 24f), vp(88f, 24f), palette = "muted"),
            ve("parabola", "polyline", vp(20f, 24f), vp(27f, 45f), vp(35f, 62f), vp(42f, 75f), vp(50f, 84f), vp(58f, 75f), vp(65f, 62f), vp(73f, 45f), vp(80f, 24f), palette = "accent"),
            // The plotted scale is x = -2..2 and y = 0..4. The vertex is
            // explicitly identified as the minimum at the origin.
            ve("negative-x-tick", "line", vp(20f, 81f), vp(20f, 87f), palette = "secondary"),
            ve("positive-x-tick", "line", vp(80f, 81f), vp(80f, 87f), palette = "secondary"),
            ve("y-two-tick", "line", vp(47f, 54f), vp(53f, 54f), palette = "secondary"),
            ve("y-four-tick", "line", vp(47f, 24f), vp(53f, 24f), palette = "secondary"),
            ve("negative-x-value", "text", vp(16f, 94f), label = "-2", palette = "secondary"),
            ve("positive-x-value", "text", vp(78f, 94f), label = "2", palette = "secondary"),
            ve("y-two-value", "text", vp(38f, 57f), label = "2", palette = "secondary"),
            ve("y-four-value", "text", vp(38f, 27f), label = "4", palette = "secondary"),
            ve("vertex-label", "text", vp(53f, 92f), label = "minimum (0,0)"),
            ve("x-label", "text", vp(94f, 88f), label = "x"),
            ve("y-label", "text", vp(53f, 8f), label = "y"),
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
            ve("positive-terminal-label", "text", vp(27f, 39f), label = "+", palette = "secondary"),
            ve("negative-terminal-label", "text", vp(27f, 55f), label = "-", palette = "secondary"),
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
        "cells", "animal-cell" -> listOf(
            ve("cell-membrane", "circle", vp(50f, 50f), radius = 42f, palette = "secondary"),
            ve("nucleus", "circle", vp(48f, 48f), radius = 13f, palette = "accent"),
            ve("nucleolus", "circle", vp(51f, 48f), radius = 4f),
            ve("mitochondrion", "circle", vp(25f, 35f), radius = 7f, palette = "accent"),
            ve("vacuole", "circle", vp(72f, 65f), radius = 8f, palette = "muted"),
            ve("membrane-label", "text", vp(4f, 5f), label = "membrane"),
            ve("nucleus-label", "text", vp(58f, 42f), label = "nucleus"),
            ve("mitochondrion-label", "text", vp(4f, 27f), label = "mitochondrion"),
        )
        "total-internal-reflection", "tir", "optical-fibre", "optical-fiber" -> listOf(
            ve("upper-boundary", "line", vp(8f, 30f), vp(92f, 30f), palette = "secondary"),
            ve("lower-boundary", "line", vp(8f, 76f), vp(92f, 76f), palette = "secondary"),
            // Equal horizontal and vertical offsets make each idealised
            // reflection obey equal angles about the local surface normal.
            ve("incident-ray", "arrow", vp(10f, 76f), vp(28f, 30f), palette = "accent"),
            ve("reflected-ray-1", "arrow", vp(28f, 30f), vp(46f, 76f), palette = "accent"),
            ve("reflected-ray-2", "arrow", vp(46f, 76f), vp(64f, 30f), palette = "accent"),
            ve("reflected-ray-3", "arrow", vp(64f, 30f), vp(82f, 76f), palette = "accent"),
            ve("upper-normal", "line", vp(28f, 8f), vp(28f, 52f), palette = "muted"),
            ve("lower-normal", "line", vp(46f, 54f), vp(46f, 96f), palette = "muted"),
            ve("upper-normal-2", "line", vp(64f, 8f), vp(64f, 52f), palette = "muted"),
            ve("lower-normal-2", "line", vp(82f, 54f), vp(82f, 96f), palette = "muted"),
            ve("core-label", "text", vp(10f, 48f), label = "higher n core"),
            ve("cladding-label", "text", vp(58f, 12f), label = "lower n"),
            ve("critical-label", "text", vp(30f, 88f), label = "i > critical angle"),
        )
        "optics", "reflection" -> listOf(
            ve("mirror", "line", vp(82f, 12f), vp(82f, 88f), palette = "secondary"),
            ve("normal", "line", vp(15f, 50f), vp(94f, 50f), palette = "muted"),
            ve("incident-ray", "arrow", vp(20f, 14f), vp(82f, 50f), palette = "accent"),
            ve("reflected-ray", "arrow", vp(82f, 50f), vp(20f, 86f), palette = "accent"),
            ve("incident-label", "text", vp(22f, 8f), label = "incident"),
            ve("reflected-label", "text", vp(18f, 90f), label = "reflected"),
            ve("normal-label", "text", vp(85f, 45f), label = "normal"),
        )
        "chemistry", "beaker" -> listOf(
            ve("beaker-left", "line", vp(25f, 12f), vp(31f, 86f)),
            ve("beaker-bottom", "line", vp(31f, 86f), vp(69f, 86f)),
            ve("beaker-right", "line", vp(69f, 86f), vp(75f, 12f)),
            ve("beaker-rim", "line", vp(20f, 12f), vp(80f, 12f), palette = "secondary"),
            ve("liquid", "line", vp(29f, 56f), vp(71f, 56f), palette = "accent"),
            ve("bubble-1", "circle", vp(42f, 43f), radius = 3f, palette = "accent"),
            ve("bubble-2", "circle", vp(55f, 33f), radius = 2f, palette = "accent"),
            ve("label", "text", vp(35f, 94f), label = "solution"),
        )
        "wave-interference", "constructive-interference" -> listOf(
            ve("equilibrium", "line", vp(8f, 52f), vp(92f, 52f), palette = "muted"),
            ve("wave-one", "polyline",
                vp(10f, 52f), vp(20f, 44f), vp(30f, 36f), vp(40f, 44f),
                vp(50f, 52f), vp(60f, 60f), vp(70f, 68f), vp(80f, 60f),
                vp(90f, 52f), palette = "secondary"),
            ve("wave-two", "polyline",
                vp(10f, 52f), vp(20f, 44f), vp(30f, 36f), vp(40f, 44f),
                vp(50f, 52f), vp(60f, 60f), vp(70f, 68f), vp(80f, 60f),
                vp(90f, 52f), palette = "secondary"),
            ve("resultant", "polyline",
                vp(10f, 52f), vp(20f, 36f), vp(30f, 20f), vp(40f, 36f),
                vp(50f, 52f), vp(60f, 68f), vp(70f, 84f), vp(80f, 68f),
                vp(90f, 52f), palette = "accent"),
            ve("wave-one-label", "text", vp(12f, 29f), label = "wave 1"),
            ve("wave-two-label", "text", vp(12f, 39f), label = "wave 2"),
            ve("result-label", "text", vp(60f, 15f), label = "resultant"),
        )
        "isobaric-work", "pressure-volume-work", "pv-work" -> listOf(
            // The outlined rectangle is the area under a constant-pressure
            // expansion path: W_by = P * (V2 - V1).
            ve("pressure-axis", "arrow", vp(14f, 88f), vp(14f, 10f), palette = "muted"),
            ve("volume-axis", "arrow", vp(14f, 88f), vp(92f, 88f), palette = "muted"),
            ve("pressure-label", "text", vp(5f, 7f), label = "P"),
            ve("volume-label", "text", vp(89f, 94f), label = "V"),
            ve("area-under-path", "rect", vp(30f, 30f), vp(80f, 80f), palette = "secondary"),
            ve("isobaric-expansion", "arrow", vp(30f, 30f), vp(80f, 30f), label = "P constant", palette = "accent"),
            ve("initial-volume", "line", vp(30f, 30f), vp(30f, 88f), palette = "muted"),
            ve("final-volume", "line", vp(80f, 30f), vp(80f, 88f), palette = "muted"),
            ve("pressure-value", "text", vp(16f, 24f), label = "1.0 x 10^5 Pa", palette = "secondary"),
            ve("initial-volume-label", "text", vp(24f, 94f), label = "V1 = 0.1"),
            ve("final-volume-label", "text", vp(70f, 94f), label = "V2 = 0.3"),
            ve("volume-change-label", "text", vp(42f, 61f), label = "delta V = 0.2", palette = "secondary"),
            ve("work-formula", "text", vp(38f, 48f), label = "W = P delta V", palette = "accent"),
            ve("work-answer", "text", vp(38f, 15f), label = "W = 20 kJ", palette = "accent"),
            ve("area-caption", "text", vp(31f, 84f), label = "area under path", palette = "muted"),
        )
        "heat-engine-energy-flow", "thermal-engine", "heat-engine" -> listOf(
            // A heat engine converts part of its heat input into useful work
            // and rejects the remainder to a colder reservoir.
            ve("hot-reservoir", "rect", vp(3f, 36f), vp(25f, 66f), palette = "accent"),
            ve("engine", "rect", vp(39f, 36f), vp(61f, 66f), palette = "secondary"),
            ve("cold-reservoir", "rect", vp(75f, 36f), vp(97f, 66f), palette = "muted"),
            ve("hot-label", "text", vp(5f, 28f), label = "hot source", palette = "accent"),
            ve("engine-label", "text", vp(42f, 48f), label = "ENGINE"),
            ve("cold-label", "text", vp(77f, 28f), label = "cold sink", palette = "muted"),
            ve("heat-input", "arrow", vp(26f, 49f), vp(38f, 49f), label = "2500 J", palette = "accent"),
            ve("waste-heat", "arrow", vp(62f, 49f), vp(74f, 49f), label = "1750 J", palette = "muted"),
            ve("useful-work", "arrow", vp(50f, 35f), vp(50f, 12f), label = "750 J work", palette = "accent"),
            ve("efficiency-formula", "text", vp(22f, 82f), label = "eta = W / Q in = 30%", palette = "accent"),
            ve("energy-balance", "text", vp(16f, 92f), label = "2500 J = 750 J + 1750 J", palette = "secondary"),
            ve("direction-caption", "text", vp(13f, 7f), label = "heat in  ->  work out + waste heat", palette = "muted"),
        )
        "first-law-energy-balance", "first-law", "thermodynamic-energy-balance" -> listOf(
            // Positive heat enters the system; positive work leaves it.
            // The remaining energy is stored as the change in internal energy.
            ve("system-boundary", "rect", vp(32f, 28f), vp(70f, 72f), palette = "secondary"),
            ve("system-label", "text", vp(40f, 38f), label = "SYSTEM"),
            ve("internal-energy-label", "text", vp(39f, 51f), label = "delta U", palette = "accent"),
            ve("heat-input", "arrow", vp(5f, 49f), vp(31f, 49f), label = "Q in", palette = "accent"),
            ve("work-output", "arrow", vp(71f, 49f), vp(96f, 49f), label = "W out", palette = "secondary"),
            ve("heat-caption", "text", vp(5f, 39f), label = "heat added", palette = "accent"),
            ve("work-caption", "text", vp(73f, 39f), label = "work done by system", palette = "secondary"),
            ve("energy-equation", "text", vp(23f, 87f), label = "delta U = Q - W", palette = "accent"),
            ve("sign-caption", "text", vp(15f, 96f), label = "Q > 0 in   |   W > 0 out", palette = "muted"),
            ve("conservation-caption", "text", vp(17f, 13f), label = "energy is conserved", palette = "muted"),
        )
        "pv-path-comparison", "path-dependent-work", "thermodynamic-paths" -> listOf(
            // Both paths join the same states. Their areas under P(V) differ,
            // so the work differs even though the endpoint states are identical.
            ve("pressure-axis", "arrow", vp(12f, 88f), vp(12f, 10f), palette = "muted"),
            ve("volume-axis", "arrow", vp(12f, 88f), vp(94f, 88f), palette = "muted"),
            ve("pressure-label", "text", vp(4f, 7f), label = "P"),
            ve("volume-label", "text", vp(91f, 94f), label = "V"),
            ve("path-a", "polyline",
                vp(24f, 70f), vp(38f, 58f), vp(52f, 46f), vp(66f, 34f), vp(80f, 22f),
                palette = "accent"),
            ve("path-b", "polyline",
                vp(24f, 70f), vp(38f, 66f), vp(52f, 58f), vp(66f, 44f), vp(80f, 22f),
                palette = "secondary"),
            ve("path-a-label", "text", vp(47f, 16f), label = "path A", palette = "accent"),
            ve("path-b-label", "text", vp(48f, 75f), label = "path B", palette = "secondary"),
            ve("initial-state", "circle", vp(24f, 70f), radius = 2.5f, palette = "accent"),
            ve("final-state", "circle", vp(80f, 22f), radius = 2.5f, palette = "accent"),
            ve("initial-label", "text", vp(15f, 76f), label = "same initial state"),
            ve("final-label", "text", vp(70f, 13f), label = "same final state"),
            ve("path-a-area-guide", "line", vp(24f, 70f), vp(24f, 88f), palette = "muted"),
            ve("path-b-area-guide", "line", vp(80f, 22f), vp(80f, 88f), palette = "muted"),
            ve("work-note", "text", vp(18f, 97f), label = "different areas: W_A != W_B", palette = "secondary"),
            ve("state-note", "text", vp(18f, 8f), label = "same delta U for same endpoints", palette = "accent"),
        )
        "thermodynamic-pv-cycle", "pv-cycle" -> listOf(
            // Schematic three-stage cycle: isothermal expansion, isobaric
            // compression, then isochoric pressure increase.
            ve("pressure-axis", "arrow", vp(14f, 88f), vp(14f, 10f), palette = "muted"),
            ve("volume-axis", "arrow", vp(14f, 88f), vp(92f, 88f), palette = "muted"),
            ve("pressure-label", "text", vp(5f, 7f), label = "P"),
            ve("volume-label", "text", vp(88f, 94f), label = "V"),
            ve("isothermal-expansion", "polyline",
                vp(28f, 28f), vp(39f, 35f), vp(51f, 43f), vp(63f, 51f), vp(76f, 58f),
                palette = "accent"),
            // Vertical guides make the enclosed loop area visible as the
            // pressure-volume work contribution across the expansion range.
            ve("work-area-guide-1", "line", vp(39f, 35f), vp(39f, 58f), palette = "muted"),
            ve("work-area-guide-2", "line", vp(51f, 43f), vp(51f, 58f), palette = "muted"),
            ve("work-area-guide-3", "line", vp(63f, 51f), vp(63f, 58f), palette = "muted"),
            ve("isobaric-compression", "arrow", vp(76f, 58f), vp(28f, 58f), palette = "secondary"),
            ve("isochoric-pressure-rise", "arrow", vp(28f, 58f), vp(28f, 28f), palette = "secondary"),
            ve("state-a", "circle", vp(28f, 28f), radius = 2.5f, palette = "accent"),
            ve("state-b", "circle", vp(76f, 58f), radius = 2.5f, palette = "accent"),
            ve("state-c", "circle", vp(28f, 58f), radius = 2.5f, palette = "accent"),
            ve("state-a-label", "text", vp(19f, 20f), label = "A"),
            ve("state-b-label", "text", vp(79f, 61f), label = "B"),
            ve("state-c-label", "text", vp(18f, 63f), label = "C"),
            ve("isothermal-label", "text", vp(43f, 23f), label = "isothermal"),
            ve("isobaric-label", "text", vp(45f, 67f), label = "isobaric"),
            ve("isochoric-label", "text", vp(31f, 43f), label = "isochoric"),
            ve("cycle-note", "text", vp(35f, 80f), label = "net work = enclosed area", palette = "muted"),
        )
        "superposition-interference", "wave-superposition" -> listOf(
            // Two separate examples make the algebraic sum visible: in-phase
            // displacements reinforce, while equal antiphase displacements cancel.
            ve("constructive-equilibrium", "line", vp(8f, 27f), vp(92f, 27f), palette = "muted"),
            ve("constructive-wave-one", "polyline",
                vp(10f, 27f), vp(20f, 21f), vp(30f, 15f), vp(40f, 21f), vp(50f, 27f),
                vp(60f, 33f), vp(70f, 39f), vp(80f, 33f), vp(90f, 27f), palette = "secondary"),
            ve("constructive-wave-two", "polyline",
                vp(10f, 27f), vp(20f, 21f), vp(30f, 15f), vp(40f, 21f), vp(50f, 27f),
                vp(60f, 33f), vp(70f, 39f), vp(80f, 33f), vp(90f, 27f), palette = "secondary"),
            ve("constructive-resultant", "polyline",
                vp(10f, 27f), vp(20f, 15f), vp(30f, 3f), vp(40f, 15f), vp(50f, 27f),
                vp(60f, 39f), vp(70f, 51f), vp(80f, 39f), vp(90f, 27f), palette = "accent"),
            ve("constructive-label", "text", vp(8f, 7f), label = "constructive: reinforce", palette = "accent"),
            ve("constructive-result-label", "text", vp(61f, 8f), label = "larger resultant"),
            ve("destructive-equilibrium", "line", vp(8f, 75f), vp(92f, 75f), palette = "muted"),
            ve("destructive-wave-one", "polyline",
                vp(10f, 75f), vp(20f, 69f), vp(30f, 63f), vp(40f, 69f), vp(50f, 75f),
                vp(60f, 81f), vp(70f, 87f), vp(80f, 81f), vp(90f, 75f), palette = "secondary"),
            ve("destructive-wave-two", "polyline",
                vp(10f, 75f), vp(20f, 81f), vp(30f, 87f), vp(40f, 81f), vp(50f, 75f),
                vp(60f, 69f), vp(70f, 63f), vp(80f, 69f), vp(90f, 75f), palette = "secondary"),
            ve("destructive-resultant", "line", vp(10f, 75f), vp(90f, 75f), palette = "accent"),
            ve("destructive-label", "text", vp(8f, 56f), label = "destructive: oppose", palette = "accent"),
            ve("destructive-result-label", "text", vp(61f, 57f), label = "zero resultant"),
            ve("superposition-label", "text", vp(8f, 96f), label = "resultant = displacement sum", palette = "secondary"),
        )
        "destructive-interference", "wave-cancellation" -> listOf(
            ve("equilibrium", "line", vp(8f, 52f), vp(92f, 52f), palette = "muted"),
            ve("wave-one", "polyline",
                vp(10f, 52f), vp(20f, 44f), vp(30f, 36f), vp(40f, 44f),
                vp(50f, 52f), vp(60f, 60f), vp(70f, 68f), vp(80f, 60f),
                vp(90f, 52f), palette = "secondary"),
            ve("wave-two", "polyline",
                vp(10f, 52f), vp(20f, 60f), vp(30f, 68f), vp(40f, 60f),
                vp(50f, 52f), vp(60f, 44f), vp(70f, 36f), vp(80f, 44f),
                vp(90f, 52f), palette = "secondary"),
            ve("resultant", "polyline",
                vp(10f, 52f), vp(20f, 52f), vp(30f, 52f), vp(40f, 52f),
                vp(50f, 52f), vp(60f, 52f), vp(70f, 52f), vp(80f, 52f),
                vp(90f, 52f), palette = "accent"),
            ve("wave-one-label", "text", vp(12f, 29f), label = "wave 1"),
            ve("wave-two-label", "text", vp(12f, 72f), label = "wave 2"),
            ve("result-label", "text", vp(60f, 43f), label = "zero resultant"),
        )
        "refraction" -> listOf(
            ve("boundary", "line", vp(8f, 50f), vp(92f, 50f), palette = "secondary"),
            ve("normal", "line", vp(50f, 8f), vp(50f, 92f), palette = "muted"),
            ve("incident-ray", "arrow", vp(14f, 12f), vp(50f, 50f), palette = "accent"),
            ve("refracted-ray", "arrow", vp(50f, 50f), vp(72f, 92f), palette = "accent"),
            ve("incident-label", "text", vp(8f, 8f), label = "incident ray"),
            ve("normal-label", "text", vp(53f, 14f), label = "normal"),
            ve("refracted-label", "text", vp(72f, 78f), label = "refracted"),
            ve("medium-one", "text", vp(8f, 42f), label = "air"),
            ve("medium-two", "text", vp(8f, 60f), label = "glass"),
        )
        "voltaic-cell", "galvanic-cell" -> listOf(
            ve("left-vessel-left", "line", vp(10f, 43f), vp(10f, 82f)),
            ve("left-vessel-bottom", "line", vp(10f, 82f), vp(44f, 82f)),
            ve("left-vessel-right", "line", vp(44f, 82f), vp(43f, 43f)),
            ve("right-vessel-left", "line", vp(57f, 43f), vp(56f, 82f)),
            ve("right-vessel-bottom", "line", vp(56f, 82f), vp(90f, 82f)),
            ve("right-vessel-right", "line", vp(90f, 82f), vp(90f, 43f)),
            ve("left-solution", "line", vp(11f, 61f), vp(43f, 61f), palette = "accent"),
            ve("right-solution", "line", vp(57f, 61f), vp(89f, 61f), palette = "accent"),
            ve("magnesium-electrode", "line", vp(25f, 27f), vp(25f, 72f), palette = "secondary"),
            ve("copper-electrode", "line", vp(75f, 27f), vp(75f, 72f), palette = "secondary"),
            ve("salt-bridge", "polyline", vp(25f, 48f), vp(25f, 19f), vp(75f, 19f), vp(75f, 48f), palette = "muted"),
            ve("wire-left", "line", vp(25f, 27f), vp(25f, 8f)),
            ve("electron-flow", "arrow", vp(25f, 8f), vp(75f, 8f), label = "e-", palette = "accent"),
            ve("wire-right", "line", vp(75f, 8f), vp(75f, 27f)),
            ve("anode-label", "text", vp(3f, 30f), label = "anode (-)"),
            ve("cathode-label", "text", vp(68f, 30f), label = "cathode (+)"),
            ve("magnesium-label", "text", vp(12f, 70f), label = "Mg / Mg2+"),
            ve("copper-label", "text", vp(65f, 70f), label = "Cu2+ / Cu"),
            ve("salt-bridge-label", "text", vp(37f, 14f), label = "salt bridge"),
        )
        "electrolysis", "electrolytic-cell" -> listOf(
            ve("beaker-left", "line", vp(24f, 34f), vp(24f, 82f)),
            ve("beaker-bottom", "line", vp(24f, 82f), vp(76f, 82f)),
            ve("beaker-right", "line", vp(76f, 82f), vp(76f, 34f)),
            ve("electrolyte", "line", vp(25f, 56f), vp(75f, 56f), palette = "accent"),
            ve("left-electrode", "line", vp(40f, 20f), vp(40f, 68f), palette = "secondary"),
            ve("right-electrode", "line", vp(60f, 20f), vp(60f, 68f), palette = "secondary"),
            ve("left-wire", "line", vp(40f, 20f), vp(40f, 9f)),
            ve("right-wire", "line", vp(60f, 20f), vp(60f, 9f)),
            ve("battery-top", "line", vp(40f, 9f), vp(52f, 9f)),
            ve("battery-long", "line", vp(52f, 4f), vp(52f, 14f), palette = "secondary"),
            ve("battery-short", "line", vp(57f, 6f), vp(57f, 12f), palette = "secondary"),
            ve("battery-right-lead", "line", vp(57f, 9f), vp(60f, 9f)),
            ve("bubble-left-1", "circle", vp(36f, 48f), radius = 2f, palette = "accent"),
            ve("bubble-left-2", "circle", vp(35f, 39f), radius = 2f, palette = "accent"),
            ve("bubble-right-1", "circle", vp(64f, 46f), radius = 2f, palette = "accent"),
            ve("bubble-right-2", "circle", vp(65f, 36f), radius = 2f, palette = "accent"),
            ve("anode-label", "text", vp(26f, 27f), label = "anode (+)"),
            ve("cathode-label", "text", vp(62f, 27f), label = "cathode (-)"),
            ve("electrolyte-label", "text", vp(29f, 66f), label = "electrolyte"),
        )
        "computing", "logic-gate" -> listOf(
            ve("input-a", "text", vp(5f, 33f), label = "A"),
            ve("input-b", "text", vp(5f, 68f), label = "B"),
            ve("wire-a", "line", vp(14f, 36f), vp(36f, 36f)),
            ve("wire-b", "line", vp(14f, 71f), vp(36f, 71f)),
            ve("gate", "rect", vp(36f, 25f), vp(68f, 82f), palette = "accent"),
            ve("gate-label", "text", vp(47f, 55f), label = "AND"),
            ve("output-wire", "arrow", vp(68f, 53f), vp(91f, 53f)),
            ve("output-label", "text", vp(91f, 43f), label = "Y"),
        )
        "plant-cell" -> listOf(
            ve("cell-wall", "rect", vp(8f, 8f), vp(92f, 92f), palette = "secondary"),
            ve("cell-membrane", "rect", vp(14f, 14f), vp(86f, 86f)),
            ve("central-vacuole", "rect", vp(34f, 28f), vp(72f, 74f), palette = "muted"),
            ve("nucleus", "circle", vp(25f, 35f), radius = 9f, palette = "accent"),
            ve("chloroplast-1", "circle", vp(24f, 70f), radius = 5f, palette = "accent"),
            ve("chloroplast-2", "circle", vp(77f, 24f), radius = 5f, palette = "accent"),
            ve("chloroplast-3", "circle", vp(78f, 78f), radius = 5f, palette = "accent"),
            ve("wall-label", "text", vp(4f, 5f), label = "cell wall"),
            ve("vacuole-label", "text", vp(40f, 53f), label = "vacuole"),
        )
        "titration" -> listOf(
            ve("stand-base", "line", vp(8f, 88f), vp(48f, 88f), palette = "secondary"),
            ve("stand-rod", "line", vp(24f, 12f), vp(24f, 88f), palette = "secondary"),
            ve("clamp", "line", vp(24f, 22f), vp(54f, 22f)),
            ve("burette", "rect", vp(48f, 10f), vp(55f, 59f), palette = "accent"),
            ve("tap", "line", vp(51f, 59f), vp(62f, 59f)),
            ve("tip", "line", vp(55f, 59f), vp(55f, 68f)),
            ve("drop", "circle", vp(55f, 72f), radius = 2f, palette = "accent"),
            ve("flask-neck", "line", vp(46f, 78f), vp(64f, 78f)),
            ve("flask-left", "line", vp(46f, 78f), vp(38f, 94f)),
            ve("flask-right", "line", vp(64f, 78f), vp(72f, 94f)),
            ve("flask-base", "line", vp(38f, 94f), vp(72f, 94f)),
            ve("burette-label", "text", vp(59f, 18f), label = "burette"),
            ve("flask-label", "text", vp(73f, 90f), label = "flask"),
        )
        "series-circuit" -> listOf(
            ve("top-wire", "line", vp(18f, 20f), vp(38f, 20f)),
            ve("lamp-1", "circle", vp(45f, 20f), radius = 7f, palette = "accent"),
            ve("wire-1", "line", vp(52f, 20f), vp(72f, 20f)),
            ve("lamp-2", "circle", vp(79f, 20f), radius = 7f, palette = "accent"),
            ve("right-wire", "line", vp(79f, 27f), vp(79f, 72f)),
            ve("bottom-wire", "line", vp(79f, 72f), vp(18f, 72f)),
            ve("left-wire-top", "line", vp(18f, 20f), vp(18f, 43f)),
            ve("cell-long", "line", vp(10f, 43f), vp(26f, 43f), palette = "secondary"),
            ve("cell-short", "line", vp(13f, 50f), vp(23f, 50f), palette = "secondary"),
            ve("positive-terminal-label", "text", vp(28f, 39f), label = "+", palette = "secondary"),
            ve("negative-terminal-label", "text", vp(27f, 53f), label = "-", palette = "secondary"),
            ve("left-wire-bottom", "line", vp(18f, 50f), vp(18f, 72f)),
            ve("lamp-1-label", "text", vp(38f, 9f), label = "L1"),
            ve("lamp-2-label", "text", vp(73f, 9f), label = "L2"),
        )
        "parallel-circuit" -> listOf(
            ve("left-rail", "line", vp(20f, 18f), vp(20f, 82f)),
            ve("right-rail", "line", vp(82f, 18f), vp(82f, 82f)),
            // The cell is placed in series with the supply rail. Its long plate
            // is the positive terminal and its short plate is the negative.
            ve("top-rail-left", "line", vp(20f, 18f), vp(45f, 18f)),
            ve("top-rail-right", "line", vp(55f, 18f), vp(82f, 18f)),
            ve("cell-long", "line", vp(45f, 10f), vp(45f, 26f), palette = "secondary"),
            ve("cell-short", "line", vp(55f, 13f), vp(55f, 23f), palette = "secondary"),
            ve("positive-terminal-label", "text", vp(35f, 14f), label = "+", palette = "secondary"),
            ve("negative-terminal-label", "text", vp(58f, 14f), label = "-", palette = "secondary"),
            ve("bottom-rail", "line", vp(20f, 82f), vp(82f, 82f)),
            ve("branch-1-left", "line", vp(20f, 38f), vp(41f, 38f)),
            ve("lamp-1", "circle", vp(48f, 38f), radius = 7f, palette = "accent"),
            ve("branch-1-right", "line", vp(55f, 38f), vp(82f, 38f)),
            ve("branch-2-left", "line", vp(20f, 62f), vp(41f, 62f)),
            ve("lamp-2", "circle", vp(48f, 62f), radius = 7f, palette = "accent"),
            ve("branch-2-right", "line", vp(55f, 62f), vp(82f, 62f)),
            ve("label-1", "text", vp(43f, 30f), label = "L1"),
            ve("label-2", "text", vp(43f, 75f), label = "L2"),
        )
        "convex-lens", "converging-lens" -> listOf(
            ve("optical-axis", "line", vp(4f, 50f), vp(96f, 50f), palette = "muted"),
            ve("lens-left", "polyline", vp(58f, 10f), vp(53f, 28f), vp(50f, 50f), vp(53f, 72f), vp(58f, 90f), palette = "secondary"),
            ve("lens-right", "polyline", vp(62f, 10f), vp(67f, 28f), vp(70f, 50f), vp(67f, 72f), vp(62f, 90f), palette = "secondary"),
            ve("object", "arrow", vp(10f, 50f), vp(10f, 25f), label = "object", palette = "accent"),
            ve("parallel-ray", "line", vp(10f, 25f), vp(60f, 25f), palette = "accent"),
            ve("refracted-ray", "arrow", vp(60f, 25f), vp(94f, 67f), palette = "accent"),
            ve("centre-ray", "arrow", vp(10f, 25f), vp(94f, 67f), palette = "secondary"),
            ve("focus-left", "circle", vp(40f, 50f), radius = 2f, palette = "secondary"),
            ve("focus-right", "circle", vp(80f, 50f), radius = 2f, palette = "secondary"),
            ve("focus-left-label", "text", vp(34f, 60f), label = "F"),
            ve("focus-right-label", "text", vp(78f, 60f), label = "F"),
            ve("image", "arrow", vp(94f, 50f), vp(94f, 67f), label = "image", palette = "secondary"),
        )
        "projectile-motion" -> listOf(
            ve("ground", "line", vp(5f, 88f), vp(96f, 88f), palette = "muted"),
            ve("trajectory", "polyline", vp(10f, 72f), vp(22f, 48f), vp(36f, 32f), vp(50f, 27f), vp(64f, 32f), vp(78f, 48f), vp(90f, 72f), palette = "accent"),
            ve("initial-velocity", "arrow", vp(10f, 72f), vp(28f, 48f), label = "u", palette = "secondary"),
            ve("horizontal-component", "arrow", vp(10f, 72f), vp(28f, 72f), label = "uₓ", palette = "secondary"),
            ve("vertical-component", "arrow", vp(10f, 72f), vp(10f, 48f), label = "uᵧ", palette = "secondary"),
            ve("gravity", "arrow", vp(50f, 27f), vp(50f, 52f), label = "g", palette = "secondary"),
            ve("horizontal-axis", "arrow", vp(5f, 88f), vp(96f, 88f)),
            ve("vertical-axis", "arrow", vp(5f, 88f), vp(5f, 8f)),
            ve("apex-label", "text", vp(53f, 20f), label = "maximum height"),
        )
        "polarization", "polarisation" -> listOf(
            ve("incoming-axis", "line", vp(5f, 50f), vp(40f, 50f), palette = "muted"),
            ve("incoming-horizontal", "arrow", vp(12f, 50f), vp(12f, 36f), palette = "secondary"),
            ve("incoming-diagonal", "arrow", vp(22f, 50f), vp(22f, 39f), palette = "secondary"),
            ve("incoming-vertical", "arrow", vp(32f, 50f), vp(32f, 34f), palette = "secondary"),
            ve("incoming-label", "text", vp(5f, 20f), label = "unpolarized"),
            ve("filter", "rect", vp(43f, 22f), vp(53f, 78f), palette = "accent"),
            ve("filter-axis", "line", vp(48f, 28f), vp(48f, 72f), palette = "secondary"),
            ve("filter-label", "text", vp(40f, 14f), label = "polarizer"),
            ve("outgoing-axis", "line", vp(56f, 50f), vp(96f, 50f), palette = "muted"),
            ve("outgoing-1", "arrow", vp(66f, 50f), vp(66f, 34f), palette = "accent"),
            ve("outgoing-2", "arrow", vp(78f, 50f), vp(78f, 34f), palette = "accent"),
            ve("outgoing-3", "arrow", vp(90f, 50f), vp(90f, 34f), palette = "accent"),
            ve("outgoing-label", "text", vp(59f, 20f), label = "one plane"),
        )
        "algorithm-trace" -> listOf(
            ve("input", "rect", vp(30f, 5f), vp(70f, 20f), palette = "secondary"),
            ve("input-label", "text", vp(39f, 15f), label = "Input n"),
            ve("arrow-1", "arrow", vp(50f, 20f), vp(50f, 31f)),
            ve("process", "rect", vp(26f, 31f), vp(74f, 49f), palette = "accent"),
            ve("process-label", "text", vp(32f, 42f), label = "n = n + 1"),
            ve("arrow-2", "arrow", vp(50f, 49f), vp(50f, 60f)),
            ve("output", "rect", vp(30f, 60f), vp(70f, 78f), palette = "secondary"),
            ve("output-label", "text", vp(38f, 71f), label = "Output n"),
        )
        else -> return null
    }
    val description = when {
        key == "forces" || key == "force-vector" -> "A body with force, weight and normal reaction vectors."
        key == "longitudinal-wave" || key == "longitudinal" -> "A longitudinal particle model showing compressions and rarefactions along the direction of energy transfer."
        key == "diffraction" || key == "diffraction-wave" -> "Plane wavefronts pass through a narrow gap and spread into the region beyond the barrier."
        key == "coherent-sources" || key == "coherent-wave-sources" -> "Two coherent point sources emit equal-frequency wavefronts with a constant phase difference."
        key == "superposition-interference" || key == "wave-superposition" -> "Two wave examples compare constructive reinforcement with destructive cancellation, illustrating the algebraic sum of displacements."
        key == "heat-engine-energy-flow" || key == "thermal-engine" || key == "heat-engine" -> "A heat engine absorbs 2500 J from a hot source, delivers 750 J of useful work, and rejects 1750 J to a cold sink. Its thermal efficiency is 30 percent."
        key == "first-law-energy-balance" || key == "first-law" || key == "thermodynamic-energy-balance" -> "Energy enters the system as heat, leaves as work done by the system, and the balance changes internal energy: delta U = Q - W. Positive Q is into the system; positive W is done by the system."
        key == "pv-path-comparison" || key == "path-dependent-work" || key == "thermodynamic-paths" -> "Two distinct pressure-volume paths connect the same initial and final states. The areas under the paths, and therefore the work, differ; the internal-energy change is the same for the same endpoints."
        key == "isobaric-work" || key == "pressure-volume-work" || key == "pv-work" -> "A constant-pressure expansion on a pressure-volume diagram; the outlined area under the path represents work done by the gas, W = P delta V."
        key == "thermodynamic-pv-cycle" || key == "pv-cycle" -> "A schematic pressure-volume cycle showing isothermal expansion, isobaric compression and isochoric pressure increase."
        key == "waves" || key == "transverse-wave" -> "A transverse wave showing its equilibrium line, crest and amplitude."
        key == "graphs" || key == "coordinate-graph" -> "A coordinate graph with labelled axes and a rising curve."
        key == "linear-graph" || key == "line-graph" || key == "linear-function" -> "A straight-line graph crossing the origin, with axes and a reference grid."
        key == "quadratic-graph" || key == "parabola" -> "A quadratic graph of y = x squared, with labelled coordinates and its minimum at the origin."
        key == "circuits" || key == "simple-circuit" -> "A simple closed circuit with a cell and a resistor."
        key == "particles" || key == "particle-model" -> "A particle model showing particles inside a container."
        key == "cells" || key == "animal-cell" -> "A simplified animal cell showing its membrane, nucleus and selected organelles."
        key == "total-internal-reflection" || key == "tir" || key == "optical-fibre" || key == "optical-fiber" -> "A ray repeatedly reflects inside a higher-index optical-fibre core at angles above the critical angle."
        key == "optics" || key == "reflection" -> "A plane-mirror ray diagram showing the incident ray, normal and reflected ray."
        key == "chemistry" || key == "beaker" -> "A beaker containing a solution with a visible liquid level and bubbles."
        key == "voltaic-cell" || key == "galvanic-cell" -> "A magnesium-copper voltaic cell with two half-cells, a salt bridge and electron flow from anode to cathode."
        key == "electrolysis" || key == "electrolytic-cell" -> "An electrolytic cell showing electrodes, electrolyte and gas bubbles."
        key == "refraction" -> "A ray bends towards the normal as it enters a more optically dense medium."
        key == "wave-interference" || key == "constructive-interference" -> "Two in-phase waves combine to produce a resultant wave with greater amplitude."
        key == "destructive-interference" || key == "wave-cancellation" -> "Destructive interference: two equal waves in antiphase combine to produce zero resultant displacement."
        key == "computing" || key == "logic-gate" -> "A simple AND logic gate with two inputs and one output."
        key == "plant-cell" -> "A simplified plant cell showing its cell wall, membrane, large vacuole and chloroplasts."
        key == "titration" -> "A simplified titration setup with a burette above a conical flask."
        key == "series-circuit" -> "A series circuit with two lamps in one continuous path."
        key == "parallel-circuit" -> "A complete parallel circuit with two lamps on separate branches connected across a cell."
        key == "convex-lens" || key == "converging-lens" -> "A converging lens with principal axis, focal points, object and refracted rays."
        key == "projectile-motion" -> "An idealised projectile launched and landing at the same height, with initial velocity resolved into horizontal and vertical components and constant downward gravitational acceleration." 
        key == "polarization" || key == "polarisation" -> "A simplified schematic showing a polarizer selecting one plane of transverse oscillation."
        key == "algorithm-trace" -> "A simple input, process and output sequence for tracing an algorithm."
        else -> "A simple process flowchart from start through a process to end."
    }

    return NativeVectorScene(100f, 100f, description, elements)
}
