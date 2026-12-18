package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeVectorSceneTest {
    @Test fun parsesBoundedVectorPrimitivesAndAccessibleDescription() {
        val scene = parseNativeVectorScene(
            """{"width":100,"height":60,"description":"A force arrow","durationMs":1200,"elements":[
                {"id":"force","type":"arrow","points":[{"x":10,"y":30},{"x":90,"y":30}],"label":"Force","palette":"accent"},
                {"id":"body","type":"circle","points":[{"x":50,"y":30}],"radius":8}
            ]}""",
        )
        assertNotNull(scene)
        assertEquals("A force arrow", scene!!.description)
        assertEquals(2, scene.elements.size)
        assertEquals(1200L, scene.durationMillis)
        assertEquals("arrow", scene.elements.first().type)
    }

    @Test fun rejectsOversizedOrEmptyScenesAndInvalidCoordinates() {
        assertNull(parseNativeVectorScene("""{"width":99999,"height":10,"elements":[{"type":"circle","points":[{"x":1,"y":1}]}]}"""))
        assertNull(parseNativeVectorScene("""{"width":100,"height":100,"elements":[]}"""))
        val scene = parseNativeVectorScene(
            """{"width":100,"height":100,"elements":[
                {"type":"line","points":[{"x":-1,"y":2},{"x":20,"y":20}]},
                {"type":"line","points":[{"x":5,"y":5},{"x":90,"y":90}]}
            ]}""",
        )
        assertNull(scene)
        val diagnostics = validateNativeVectorScene(
            """{"width":100,"height":100,"elements":[{"type":"line","points":[{"x":-1,"y":2},{"x":20,"y":20}]}]}""",
        )
        assertFalse(diagnostics.isValid)
        assertTrue(diagnostics.errors.any { it.contains("outside the scene") })
    }

    @Test fun primitiveLabelsHaveStableAnchorsAndAppearInAsciiFallback() {
        val elements = listOf(
            NativeVectorElement("force", "arrow", listOf(NativeVectorPoint(10f, 20f), NativeVectorPoint(80f, 20f)), label = "Force"),
            NativeVectorElement("axis", "line", listOf(NativeVectorPoint(10f, 60f), NativeVectorPoint(90f, 60f)), label = "Axis"),
            NativeVectorElement("wave", "polyline", listOf(NativeVectorPoint(10f, 40f), NativeVectorPoint(50f, 10f), NativeVectorPoint(90f, 40f)), label = "Wave"),
            NativeVectorElement("cell", "circle", listOf(NativeVectorPoint(50f, 50f)), label = "Cell", radius = 12f),
            NativeVectorElement("box", "rect", listOf(NativeVectorPoint(20f, 20f), NativeVectorPoint(80f, 80f)), label = "Box"),
        )
        assertEquals(NativeVectorPoint(80f, 20f), nativeVectorLabelAnchor(elements[0]))
        assertEquals(NativeVectorPoint(50f, 60f), nativeVectorLabelAnchor(elements[1]))
        assertEquals(NativeVectorPoint(90f, 40f), nativeVectorLabelAnchor(elements[2]))
        assertEquals(NativeVectorPoint(62f, 50f), nativeVectorLabelAnchor(elements[3]))
        assertEquals(NativeVectorPoint(20f, 20f), nativeVectorLabelAnchor(elements[4]))
        val scene = NativeVectorScene(100f, 100f, "Labeled diagram", elements)
        val ascii = renderNativeVectorAscii(scene, columns = 40, rows = 16)
        listOf("Force", "Axis", "Wave", "Cell", "Box").forEach { label ->
            assertTrue("ASCII fallback should include $label", ascii.contains(label))
        }
        assertEquals(null, nativeVectorLabelAnchor(elements[0].copy(label = "")))
    }

    @Test fun accessibilitySummaryIncludesDistinctDiagramLabels() {
        val scene = NativeVectorScene(
            width = 100f,
            height = 100f,
            description = "A force diagram",
            elements = listOf(
                NativeVectorElement("force", "arrow", listOf(NativeVectorPoint(1f, 1f), NativeVectorPoint(90f, 1f)), label = "Force"),
                NativeVectorElement("weight", "arrow", listOf(NativeVectorPoint(1f, 1f), NativeVectorPoint(1f, 90f)), label = "Weight"),
                NativeVectorElement("duplicate", "text", listOf(NativeVectorPoint(4f, 4f)), label = "Force"),
            ),
        )
        assertEquals(
            "A force diagram. Diagram labels: Force, Weight.",
            nativeVectorAccessibilityDescription(scene),
        )
    }

    @Test fun animationClockIsBoundedAndHonoursReducedMotion() {
        assertEquals(0f, nativeVectorAnimationProgress(0, 1000, false))
        assertEquals(0.5f, nativeVectorAnimationProgress(500, 1000, false))
        assertEquals(1f, nativeVectorAnimationProgress(1500, 1000, false))
        assertEquals(1f, nativeVectorAnimationProgress(100, 1000, true))
        assertEquals(1f, nativeVectorAnimationProgress(0, 0, false))
        assertEquals(500L, nativeVectorRemainingDurationMillis(1000L, 0.5f))
        assertEquals(0L, nativeVectorRemainingDurationMillis(1000L, 1f))
        assertEquals(0L, nativeVectorRemainingDurationMillis(0L, 0.25f))
        assertEquals(1000L, nativeVectorRemainingDurationMillis(1000L, -1f))
        assertEquals(0L, nativeVectorRemainingDurationMillis(1000L, 2f))
    }

    @Test fun asciiFallbackRendersLinesShapesAndLabelsWithinBounds() {
        val scene = parseNativeVectorScene(
            """{"width":100,"height":100,"description":"triangle","elements":[
                {"type":"polyline","points":[{"x":10,"y":90},{"x":50,"y":10},{"x":90,"y":90},{"x":10,"y":90}]},
                {"type":"text","points":[{"x":40,"y":50}],"label":"ABC"}
            ]}""",
        )!!
        val output = renderNativeVectorAscii(scene, 32, 12)
        assertTrue(output.contains("A"))
        assertTrue(output.contains("*"))
        assertFalse(output.lines().any { it.length > 32 })
        assertTrue(renderNativeVectorAscii(scene, 1, 1).lines().size <= 32)
    }

    @Test fun asciiLineRenderingMatchesStableGoldenGrid() {
        val scene = parseNativeVectorScene(
            """{"width":100,"height":100,"elements":[
                {"id":"diagonal","type":"line","points":[{"x":0,"y":0},{"x":100,"y":100}]}
            ]}""",
        )!!
        val expected = listOf(
            "**          ",
            "  **        ",
            "    **      ",
            "      **    ",
            "        **  ",
            "          **",
        )
        val first = renderNativeVectorAscii(scene, columns = 12, rows = 6)
        assertEquals(expected, first.lines())
        assertEquals(first, renderNativeVectorAscii(scene, columns = 12, rows = 6))
    }

    @Test fun asciiCircleUsesIndependentHorizontalAndVerticalScale() {
        val scene = NativeVectorScene(
            width = 400f,
            height = 100f,
            description = "Wide scene circle",
            elements = listOf(
                NativeVectorElement(
                    "circle",
                    "circle",
                    listOf(NativeVectorPoint(200f, 50f)),
                    radius = 20f,
                ),
            ),
        )
        val grid = renderNativeVectorAscii(scene, columns = 40, rows = 20).lines()
        val marked = grid.flatMapIndexed { y, line ->
            line.mapIndexedNotNull { x, char -> if (char == 'o') x to y else null }
        }
        assertTrue("Circle should have visible raster points", marked.isNotEmpty())
        val horizontalSpan = marked.maxOf { it.first } - marked.minOf { it.first }
        val verticalSpan = marked.maxOf { it.second } - marked.minOf { it.second }
        assertEquals(4, horizontalSpan)
        assertEquals(8, verticalSpan)
    }

    @Test fun asciiArrowsPreserveTheirDirection() {
        val directions = listOf(
            Triple(NativeVectorPoint(10f, 50f), NativeVectorPoint(90f, 50f), '>'),
            Triple(NativeVectorPoint(90f, 50f), NativeVectorPoint(10f, 50f), '<'),
            Triple(NativeVectorPoint(50f, 90f), NativeVectorPoint(50f, 10f), '^'),
            Triple(NativeVectorPoint(50f, 10f), NativeVectorPoint(50f, 90f), 'v'),
        )
        directions.forEach { (start, end, glyph) ->
            val scene = NativeVectorScene(
                width = 100f,
                height = 100f,
                description = "Directional arrow",
                elements = listOf(NativeVectorElement("arrow", "arrow", listOf(start, end))),
            )
            assertTrue(
                "Missing arrowhead $glyph",
                renderNativeVectorAscii(scene, columns = 20, rows = 10).contains(glyph),
            )
        }
    }

    @Test fun namedCurriculumPresetsResolveToBoundedScenes() {
        val names = listOf("forces", "waves", "longitudinal-wave", "graphs", "linear-graph", "quadratic-graph", "electrolysis", "refraction", "wave-interference", "destructive-interference", "superposition-interference", "thermodynamic-pv-cycle", "circuits", "particles", "flowchart", "cells", "optics", "chemistry", "computing", "plant-cell", "titration", "series-circuit", "parallel-circuit", "convex-lens", "projectile-motion", "algorithm-trace", "total-internal-reflection", "tir", "optical-fibre", "optical-fiber")
        names.forEach { name ->
            val scene = nativeVectorPreset(name)
                ?: throw AssertionError("Missing preset: $name")
            assertNotNull(scene)
            val validation = validateNativeVectorScene("""{"preset":"$name"}""")
            assertTrue("Preset validation failed for $name: ${validation.errors}", validation.isValid)
            assertTrue(scene.elements.isNotEmpty())
            assertTrue(scene.elements.size <= 128)
            val ascii = renderNativeVectorAscii(scene, 40, 16)
            assertTrue("ASCII fallback empty for $name", ascii.isNotBlank())
            assertTrue("ASCII width exceeded for $name", ascii.lines().all { it.length <= 40 })
            scene.elements.forEach { element ->
                assertTrue(element.points.isNotEmpty())
                assertTrue(element.points.all { it.x in 0f..scene.width && it.y in 0f..scene.height })
            }
        }
        assertEquals("A simplified animal cell showing its membrane, nucleus and selected organelles.", nativeVectorPreset("animal-cell")!!.description)
        assertTrue(nativeVectorPreset("reflection")!!.elements.any { it.id == "incident-ray" })
        val forces = nativeVectorPreset("forces")!!
        assertTrue(forces.elements.any { it.id == "surface" })
        assertEquals(NativeVectorPoint(34f, 44f), forces.elements.first { it.id == "normal" }.points.first())
        assertEquals(NativeVectorPoint(34f, 35f), forces.elements.first { it.id == "weight" }.points.first())
        val refraction = nativeVectorPreset("refraction")!!
        val incident = refraction.elements.first { it.id == "incident-ray" }.points
        val refracted = refraction.elements.first { it.id == "refracted-ray" }.points
        assertEquals(incident.last(), refracted.first())
        val incidentSlopeFromNormal = kotlin.math.abs(incident.last().x - incident.first().x) / kotlin.math.abs(incident.last().y - incident.first().y)
        val refractedSlopeFromNormal = kotlin.math.abs(refracted.last().x - refracted.first().x) / kotlin.math.abs(refracted.last().y - refracted.first().y)
        assertTrue("Ray should bend towards the normal in the denser medium", refractedSlopeFromNormal < incidentSlopeFromNormal)
        assertTrue(nativeVectorPreset("beaker")!!.elements.any { it.id == "liquid" })
        assertTrue(nativeVectorPreset("logic-gate")!!.elements.any { it.label == "AND" })
        val simpleCircuit = nativeVectorPreset("simple-circuit")!!
        assertTrue(simpleCircuit.elements.any { it.id == "positive-terminal-label" && it.label == "+" })
        assertTrue(simpleCircuit.elements.any { it.id == "negative-terminal-label" && it.label == "-" })
        val seriesCircuit = nativeVectorPreset("series-circuit")!!
        assertTrue(seriesCircuit.elements.any { it.id == "positive-terminal-label" && it.label == "+" })
        assertTrue(seriesCircuit.elements.any { it.id == "negative-terminal-label" && it.label == "-" })
        val parallel = nativeVectorPreset("parallel-circuit")!!
        assertTrue(parallel.elements.any { it.id == "positive-terminal-label" && it.label == "+" })
        assertTrue(parallel.elements.any { it.id == "negative-terminal-label" && it.label == "-" })
        val parallelElements = parallel.elements.associateBy { it.id }
        assertEquals(NativeVectorPoint(41f, 38f), parallelElements.getValue("branch-1-left").points.last())
        assertEquals(NativeVectorPoint(41f, 62f), parallelElements.getValue("branch-2-left").points.last())
        assertEquals(NativeVectorPoint(55f, 38f), parallelElements.getValue("branch-1-right").points.first())
        assertEquals(NativeVectorPoint(55f, 62f), parallelElements.getValue("branch-2-right").points.first())
        assertTrue(parallelElements.containsKey("cell-long"))
        assertTrue(parallelElements.containsKey("cell-short"))
        assertTrue(parallel.description.contains("connected across a cell"))
        assertTrue(nativeVectorPreset("convex-lens")!!.elements.any { it.id == "refracted-ray" })
        val lens = nativeVectorPreset("convex-lens")!!
        val lensElements = lens.elements.associateBy { it.id }
        val parallelRay = lensElements.getValue("parallel-ray").points
        val refractedRay = lensElements.getValue("refracted-ray").points
        val centreRay = lensElements.getValue("centre-ray").points
        val imageArrow = lensElements.getValue("image").points
        assertEquals(NativeVectorPoint(60f, 25f), refractedRay.first())
        assertEquals(NativeVectorPoint(94f, 67f), refractedRay.last())
        val rightFocus = lensElements.getValue("focus-right").points.single()
        val focusRatio = (rightFocus.x - refractedRay.first().x) / (refractedRay.last().x - refractedRay.first().x)
        val focusY = refractedRay.first().y + focusRatio * (refractedRay.last().y - refractedRay.first().y)
        assertEquals(rightFocus.y, focusY, 0.5f)
        val centreRatio = (60f - centreRay.first().x) / (centreRay.last().x - centreRay.first().x)
        assertEquals(50f, centreRay.first().y + centreRatio * (centreRay.last().y - centreRay.first().y), 0.01f)
        assertEquals(50f, imageArrow.first().y)
        assertTrue("Real image should be inverted", imageArrow.last().y > imageArrow.first().y)
        assertTrue(parallelRay.last().y == refractedRay.first().y)
        val projectile = nativeVectorPreset("projectile-motion")!!
        assertTrue(projectile.elements.any { it.id == "trajectory" })
        val projectileElements = projectile.elements.associateBy { it.id }
        val launch = NativeVectorPoint(10f, 72f)
        val horizontalComponent = projectileElements.getValue("horizontal-component").points
        val verticalComponent = projectileElements.getValue("vertical-component").points
        assertEquals(launch, horizontalComponent.first())
        assertEquals(launch, verticalComponent.first())
        assertEquals(horizontalComponent.first().y, horizontalComponent.last().y)
        assertEquals(verticalComponent.first().x, verticalComponent.last().x)
        assertTrue(projectile.description.contains("same height"))
        val linear = nativeVectorPreset("linear-function")!!
        assertTrue(linear.elements.any { it.id == "linear-function" })
        assertEquals(setOf("-1", "1"), linear.elements.filter {
            it.id.endsWith("-value")
        }.map { it.label }.toSet())
        assertTrue(linear.elements.any { it.id == "origin-label" && it.label == "O" })
        val parabola = nativeVectorPreset("parabola")!!
        assertTrue(parabola.elements.any { it.id == "parabola" })
        assertEquals("minimum (0,0)", parabola.elements.first { it.id == "vertex-label" }.label)
        assertEquals(setOf("-2", "2"), parabola.elements.filter {
            it.id.endsWith("-x-value")
        }.map { it.label }.toSet())
        assertEquals(setOf("2", "4"), parabola.elements.filter {
            it.id.startsWith("y-") && it.id.endsWith("-value")
        }.map { it.label }.toSet())
        assertTrue(parabola.description.contains("y = x squared"))
        assertTrue(nativeVectorPreset("electrolytic-cell")!!.elements.any { it.id == "anode-label" })
        assertTrue(nativeVectorPreset("electrolysis")!!.elements.any { it.id == "cathode-label" })
        assertTrue(nativeVectorPreset("voltaic-cell")!!.elements.any { it.id == "salt-bridge" })
        val electrolysis = nativeVectorPreset("electrolysis")!!
        val batteryRightLead = electrolysis.elements.first { it.id == "battery-right-lead" }
        assertEquals(listOf(NativeVectorPoint(57f, 9f), NativeVectorPoint(60f, 9f)), batteryRightLead.points)
        assertTrue(electrolysis.elements.any { it.id == "right-wire" && it.points.last() == NativeVectorPoint(60f, 9f) })
        assertTrue(electrolysis.elements.any { it.id == "battery-short" && it.points.any { point -> point.x == 57f } })
        assertTrue(nativeVectorPreset("refraction")!!.elements.any { it.id == "incident-ray" })
        assertTrue(nativeVectorPreset("refraction")!!.elements.any { it.id == "refracted-ray" })
        val interference = nativeVectorPreset("constructive-interference")!!
        val waveOne = interference.elements.first { it.id == "wave-one" }
        val waveTwo = interference.elements.first { it.id == "wave-two" }
        val resultant = interference.elements.first { it.id == "resultant" }
        assertEquals(waveOne.points, waveTwo.points)
        assertEquals(36f, waveOne.points[2].y)
        assertEquals(20f, resultant.points[2].y)
        assertEquals(68f, waveOne.points[6].y)
        assertEquals(84f, resultant.points[6].y)
        val cancellation = nativeVectorPreset("wave-cancellation")!!
        val cancellationResult = cancellation.elements.first { it.id == "resultant" }
        assertTrue(cancellationResult.points.all { it.y == 52f })
        val inverseWave = cancellation.elements.first { it.id == "wave-two" }
        assertEquals(68f, inverseWave.points[2].y)
        assertEquals(36f, inverseWave.points[6].y)
        assertTrue(nativeVectorPreset("electrolysis")!!.elements.any { it.id == "electrolyte" })
        assertNull(nativeVectorPreset("invented-diagram"))
    }

    @Test fun lessonBlocksCanUseNamedPresetWithoutBreakingLegacyBlocks() {
        val blocks = parseNativeLessonBlocks(
            """[{"type":"concept","title":"Forces","content":"A force changes motion.","visual":{
                "width":100,"height":60,"description":"Force acting on a body",
                "elements":[{"type":"arrow","points":[{"x":10,"y":30},{"x":90,"y":30}],"label":"F"}]
            }}]""",
        )
        assertEquals(1, blocks.size)
        assertNotNull(blocks.single().visual)
        assertEquals("Force acting on a body", blocks.single().visual!!.description)
        val preset = parseNativeLessonBlocks(
            """[{"type":"concept","title":"Wave motion","visual":{"preset":"transverse-wave"}}]""",
        )
        assertNotNull(preset.single().visual)
        assertTrue(preset.single().visual!!.description.contains("transverse wave"))
        val unknownPreset = parseNativeLessonBlocks(
            """[{"type":"concept","content":"Text survives","visual":{"preset":"not-a-real-preset"}}]""",
        )
        assertEquals(null, unknownPreset.single().visual)
        val legacy = parseNativeLessonBlocks(
            """[{"type":"concept","content":"A force changes motion."}]""",
        )
        assertEquals(null, legacy.single().visual)
    }


    @Test fun legacyCurriculumBlocksReceiveOnlyPreciselyMatchedNativeVisuals() {
        val vectors = parseNativeLessonBlocks(
            """[
              {"type":"text","content":"A vector is a quantity with both magnitude and direction. It can be represented graphically by an arrow in a coordinate system, with the length of the arrow representing the magnitude and the direction of the arrow representing the direction."},
              {"type":"example","content":"Find the resultant vector of two vectors by resolving each into x and y components."}
            ]""",
        )
        assertNotNull(vectors[0].visual)
        assertTrue(vectors[0].visual!!.elements.any { it.id == "vector-a" })
        assertEquals(null, vectors[1].visual)

        val electricity = parseNativeLessonBlocks(
            """[
              {"type":"example","content":"A simple circuit consists of a battery, a wire, and a light bulb. When connected, the bulb turns on."},
              {"type":"text","content":"Electricity powers homes and electronic devices."}
            ]""",
        )
        assertNotNull(electricity[0].visual)
        assertTrue(electricity[0].visual!!.description.contains("circuit"))
        assertEquals(null, electricity[1].visual)

        val plantCell = parseNativeLessonBlocks(
            """[{"type":"text","content":"Plant cells additionally possess chloroplasts for photosynthesis, a large central vacuole for turgor and storage, and a rigid cell wall for structural support, made primarily of cellulose."}]""",
        )
        assertNotNull(plantCell.single().visual)
        assertTrue(plantCell.single().visual!!.elements.any { it.id == "chloroplast-1" })
        assertTrue(plantCell.single().visual!!.elements.any { it.id == "central-vacuole" })
        assertTrue(plantCell.single().visual!!.elements.any { it.id == "cell-wall" })

        val voltaicCell = parseNativeLessonBlocks(
            """[{"type":"text","content":"Voltaic cells, such as standard batteries, consist of two half-cells, each containing an electrode immersed in an electrolyte. These half-cells are connected by an external circuit for electron flow and a salt bridge to maintain electrical neutrality. Oxidation always occurs at the anode (the negative terminal in a voltaic cell), and reduction always occurs at the cathode (the positive terminal). Electrons flow spontaneously from the anode to the cathode through the external circuit, creating an electric current."}]""",
        )
        assertNotNull(voltaicCell.single().visual)
        assertTrue(voltaicCell.single().visual!!.elements.any { it.id == "salt-bridge" })
        assertTrue(voltaicCell.single().visual!!.elements.any { it.id == "electron-flow" })
        assertTrue(voltaicCell.single().visual!!.elements.any { it.id == "anode-label" })
        assertTrue(voltaicCell.single().visual!!.elements.any { it.id == "cathode-label" })
        assertNull(nativeVectorPreset("voltaic-cell")?.takeIf { it.elements.size < 10 })

        val polarization = parseNativeLessonBlocks(
            """[{"type":"text","content":"Polarization is a phenomenon exclusive to transverse waves, where the oscillations occur in a single plane. Unpolarized light consists of waves oscillating in all possible planes perpendicular to the direction of propagation. A polarizing filter (polaroid) selectively transmits only those oscillations parallel to its transmission axis, blocking or absorbing others. This results in linearly polarized light."}]""",
        )
        assertNotNull(polarization.single().visual)
        assertTrue(polarization.single().visual!!.description.contains("polarizer"))
        assertTrue(polarization.single().visual!!.elements.any { it.id == "filter-axis" })
        assertTrue(polarization.single().visual!!.elements.any { it.id == "outgoing-1" })
        val unrelatedPolarizationText = parseNativeLessonBlocks(
            """[{"type":"text","content":"Light travels through a vacuum at a constant speed."}]""",
        )
        assertNull(unrelatedPolarizationText.single().visual)

        val totalInternalReflection = parseNativeLessonBlocks(
            """[{"type":"mechanism","content":"Optics phenomena include total internal reflection, which occurs when light travels from a medium with a higher refractive index to one with a lower refractive index. As the angle of incidence increases beyond a specific threshold called the critical angle, the refracted ray disappears entirely, and all light energy reflects back into the denser medium. The critical angle theta_c is derived from Snell's Law by setting the angle of refraction to 90 degrees, resulting in the formula sin(theta_c) = n2 / n1, where n1 is greater than n2. This principle underpins fiber optics and optical communications, allowing light signals to travel long distances through glass cores without leaking out."}]""",
        )
        assertNotNull(totalInternalReflection.single().visual)
        assertTrue(totalInternalReflection.single().visual!!.elements.any { it.id == "upper-boundary" })
        assertTrue(totalInternalReflection.single().visual!!.elements.any { it.id == "reflected-ray-2" })
        assertTrue(totalInternalReflection.single().visual!!.description.contains("critical angle"))
        val tirScene = nativeVectorPreset("total-internal-reflection")!!
        val tirElements = tirScene.elements.associateBy { it.id }
        val rayIds = listOf("incident-ray", "reflected-ray-1", "reflected-ray-2", "reflected-ray-3")
        val raySegments = rayIds.map { tirElements.getValue(it).points }
        assertEquals(NativeVectorPoint(28f, 30f), raySegments[0].last())
        assertEquals(raySegments[0].last(), raySegments[1].first())
        assertEquals(raySegments[1].last(), raySegments[2].first())
        assertEquals(raySegments[2].last(), raySegments[3].first())
        raySegments.zipWithNext().forEach { (incoming, outgoing) ->
            assertEquals(kotlin.math.abs(incoming.last().x - incoming.first().x),
                kotlin.math.abs(outgoing.last().x - outgoing.first().x))
            assertEquals(kotlin.math.abs(incoming.last().y - incoming.first().y),
                kotlin.math.abs(outgoing.last().y - outgoing.first().y))
        }
        assertEquals(4, tirElements.values.count { it.id.contains("normal") })
        assertTrue(tirScene.description.contains("above the critical angle"))
        val unrelatedTir = parseNativeLessonBlocks(
            """[{"type":"mechanism","content":"Reflection occurs when light bounces off a surface."}]""",
        )
        assertNull(unrelatedTir.single().visual)

        val convexLens = parseNativeLessonBlocks(
            """[{"type":"structure","content":"Optics systems frequently use thin lenses to converge or diverge light rays. A convex (converging) lens is thicker at the center and bends parallel incoming rays inward to a focal point at a distance f, known as the focal length. A concave (diverging) lens is thinner at the center and spreads parallel rays outward as if they originated from a virtual focal point. Geometrical optics analyses these setups using three principal rays: a ray parallel to the axis that passes through (or diverges from) the focal point, a ray passing through the optical center undeflected, and a ray passing through the focal point that emerges parallel to the principal axis."}]""",
        )
        assertNotNull(convexLens.single().visual)
        assertTrue(convexLens.single().visual!!.elements.any { it.id == "parallel-ray" })
        assertTrue(convexLens.single().visual!!.elements.any { it.id == "centre-ray" })
        assertTrue(convexLens.single().visual!!.elements.any { it.id == "image" })
        val unrelatedLens = parseNativeLessonBlocks(
            """[{"type":"structure","content":"Lenses are transparent optical devices."}]""",
        )
        assertNull(unrelatedLens.single().visual)

        val electrolyticCell = parseNativeLessonBlocks(
            """[{"type":"text","content":"In contrast to voltaic cells, electrolytic cells require an external power source to drive non-spontaneous redox reactions. This process, known as electrolysis, is crucial for applications such as electroplating, refining metals like aluminium, and the industrial production of chemicals like chlorine and sodium hydroxide. In an electrolytic cell, oxidation still occurs at the anode, and reduction at the cathode. However, the anode is connected to the positive terminal of the power supply, and the cathode to the negative terminal, meaning their polarities are opposite to those in a voltaic cell."}]""",
        )
        assertNotNull(electrolyticCell.single().visual)
        assertTrue(electrolyticCell.single().visual!!.elements.any { it.id == "anode-label" && it.label == "anode (+)" })
        assertTrue(electrolyticCell.single().visual!!.elements.any { it.id == "cathode-label" && it.label == "cathode (-)" })
        val genericElectrolysis = parseNativeLessonBlocks(
            """[{"type":"text","content":"Electrolysis is used in industrial chemistry."}]""",
        )
        assertNull(genericElectrolysis.single().visual)

        val snellsLawExample = parseNativeLessonBlocks(
            """[{"type":"example","content":"Given: A ray of light travels from air (refractive index n1 = 1.00) into a block of crown glass (refractive index n2 = 1.52) at an angle of incidence theta_1 = 30.0 degrees. Method: Apply Snell's Law to find the angle of refraction theta_2. Step 1: Rearrange Snell's Law for sin(theta_2): sin(theta_2) = (n1 * sin(theta_1)) / n2. Step 2: Substitute known values: sin(theta_2) = (1.00 * sin(30.0 degrees)) / 1.52. Step 3: Evaluate the expression: sin(theta_2) = (1.00 * 0.500) / 1.52 = 0.3289. Step 4: Take the inverse sine: theta_2 = arcsin(0.3289) = 19.2 degrees. Answer: The angle of refraction inside the glass is 19.2 degrees relative to the normal."}]""",
        )
        assertNotNull(snellsLawExample.single().visual)
        assertTrue(snellsLawExample.single().visual!!.elements.any { it.id == "incident-ray" })
        assertTrue(snellsLawExample.single().visual!!.elements.any { it.id == "refracted-ray" })
        val genericRefraction = parseNativeLessonBlocks(
            """[{"type":"example","content":"A ray of light enters a transparent material."}]""",
        )
        assertNull(genericRefraction.single().visual)

        val unrelatedCellText = parseNativeLessonBlocks(
            """[{"type":"text","content":"Cells are the fundamental structural and functional units of all known living organisms."}]""",
        )
        assertEquals(null, unrelatedCellText.single().visual)

        val explicit = parseNativeLessonBlocks(
            """[{"type":"text","content":"A vector is a quantity with both magnitude and direction and represented graphically by an arrow.","visual":{"preset":"transverse-wave"}}]""",
        )
        assertTrue(explicit.single().visual!!.description.contains("transverse wave"))
    }

    @Test fun strictAuthoringValidationRejectsMalformedScenesWithActionableErrors() {
        val valid = """{"width":100,"height":80,"description":"Valid diagram","elements":[
            {"id":"axis","type":"line","points":[{"x":0,"y":40},{"x":100,"y":40}],"palette":"primary"}
        ]}"""
        val result = validateNativeVectorScene(valid)
        assertTrue(result.isValid)
        assertNotNull(result.scene)
        assertTrue(result.errors.isEmpty())

        val invalid = """{"width":100,"height":80,"elements":[
            {"id":"axis","type":"line","points":[{"x":0,"y":40},{"x":120,"y":40}],"palette":"neon"},
            {"id":"axis","type":"circle","points":[{"x":50,"y":40}],"radius":0}
        ]}"""
        val rejected = validateNativeVectorScene(invalid)
        assertFalse(rejected.isValid)
        assertNull(rejected.scene)
        assertTrue(rejected.errors.any { it.contains("outside the scene") })
        assertTrue(rejected.errors.any { it.contains("palette") })
        assertTrue(rejected.errors.any { it.contains("duplicated") })
        assertTrue(rejected.errors.any { it.contains("radius") })
        assertNull(parseNativeVectorScene(invalid))
    }

    @Test fun strictAuthoringValidationAcceptsPresetsAndRejectsMalformedPresetNames() {
        assertTrue(validateNativeVectorScene("""{"preset":"waves"}""").isValid)
        val unknown = validateNativeVectorScene("""{"preset":"not-a-preset"}""")
        assertFalse(unknown.isValid)
        assertTrue(unknown.errors.single().contains("Unknown vector preset"))
    }

    @Test fun strictAuthoringValidationEnforcesSceneAndElementLimits() {
        val tooLongLabel = """{"elements":[{"type":"text","label":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx","points":[{"x":5,"y":5}]}]}"""
        assertTrue(validateNativeVectorScene(tooLongLabel).errors.any { it.contains("120 characters") })
        val tooLongId = "x".repeat(65)
        val oversizedIdScene = """{"elements":[{"id":"$tooLongId","type":"line","points":[{"x":1,"y":1},{"x":9,"y":9}]}]}"""
        assertTrue(validateNativeVectorScene(oversizedIdScene).errors.any { it.contains("64 characters") })
        val malformedLine = """{"elements":[{"type":"line","points":[{"x":1,"y":1},{"x":5,"y":5},{"x":9,"y":9}]}]}"""
        assertTrue(validateNativeVectorScene(malformedLine).errors.any { it.contains("exactly 2 points") })
        val tooManyPoints = (0..64).joinToString(",") { """{"x":1,"y":1}""" }
        val excessive = """{"elements":[{"type":"polyline","points":[$tooManyPoints]}]}"""
        assertTrue(validateNativeVectorScene(excessive).errors.any { it.contains("2 to 64 points") })
    }

    @Test fun longitudinalWavePresetShowsParticleDensityChangesAlongEnergyTransfer() {
        val scene = nativeVectorPreset("longitudinal-wave")!!
        val elements = scene.elements.associateBy { it.id }
        val leftCompression = listOf("particle-1", "particle-2", "particle-3")
            .map { elements.getValue(it).points.single().x }
        val rarefaction = listOf("particle-4", "particle-5", "particle-6")
            .map { elements.getValue(it).points.single().x }
        val rightCompression = listOf("particle-7", "particle-8", "particle-9")
            .map { elements.getValue(it).points.single().x }
        assertEquals(listOf(10f, 14f, 18f), leftCompression)
        assertEquals(listOf(38f, 48f, 58f), rarefaction)
        assertEquals(listOf(78f, 82f, 86f), rightCompression)
        val transfer = elements.getValue("energy-transfer").points
        assertTrue(transfer.last().x > transfer.first().x)
        assertEquals("compression", elements.getValue("compression-left").label)
        assertEquals("rarefaction", elements.getValue("rarefaction").label)
        assertTrue(scene.description.contains("direction of energy transfer"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).contains("rarefaction"))
    }

    @Test fun longitudinalWaveLegacyMappingRequiresTheCompleteWaveComparisonPassage() {
        val exact = "In a transverse wave, oscillations are perpendicular to the direction of energy transfer. In a longitudinal wave, oscillations are parallel to the direction of energy transfer, producing compressions and rarefactions. Sound in air is longitudinal; electromagnetic waves are transverse."
        val mapped = nativeCurriculumVisualForBlock("concept", exact)
        assertNotNull(mapped)
        assertTrue(mapped!!.elements.any { it.id == "energy-transfer" })
        assertTrue(mapped.elements.any { it.id == "rarefaction" })
        assertNull(nativeCurriculumVisualForBlock("text", exact))
        assertNull(nativeCurriculumVisualForBlock("concept", "A longitudinal wave is a wave."))
        assertNull(nativeCurriculumVisualForBlock("concept", exact.replace("compressions and rarefactions", "compressions")))
    }

    @Test fun coherentSourcesPresetShowsMatchedWavefrontsAndSourceConditions() {
        val scene = nativeVectorPreset("coherent-sources")!!
        val elements = scene.elements.associateBy { it.id }
        val sourceOne = elements.getValue("source-one").points.single()
        val sourceTwo = elements.getValue("source-two").points.single()
        assertEquals(28f, sourceOne.x)
        assertEquals(72f, sourceTwo.x)
        assertEquals(sourceOne.y, sourceTwo.y)
        assertEquals(14f, elements.getValue("source-one-front-near").radius)
        assertEquals(14f, elements.getValue("source-two-front-near").radius)
        assertEquals(27f, elements.getValue("source-one-front-far").radius)
        assertEquals(27f, elements.getValue("source-two-front-far").radius)
        assertEquals("same frequency", elements.getValue("frequency-label").label)
        assertEquals("constant phase difference", elements.getValue("phase-label").label)
        assertTrue(scene.description.contains("coherent point sources"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).isNotBlank())
    }

    @Test fun isobaricWorkPresetConnectsThePathToTheAreaUnderItsGraph() {
        val scene = nativeVectorPreset("isobaric-work")!!
        val elements = scene.elements.associateBy { it.id }
        val area = elements.getValue("area-under-path").points
        assertEquals(NativeVectorPoint(30f, 30f), area.first())
        assertEquals(NativeVectorPoint(80f, 80f), area.last())
        val path = elements.getValue("isobaric-expansion").points
        assertEquals(path.first().y, path.last().y)
        assertTrue(path.last().x > path.first().x)
        assertEquals("W = P delta V", elements.getValue("work-formula").label)
        assertEquals("W = 20 kJ", elements.getValue("work-answer").label)
        assertTrue(scene.description.contains("area under the path"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).isNotBlank())
    }

    @Test fun isobaricWorkMapsOnlyTheVerifiedNumericalWorkedExample() {
        val exact = "Given: An ideal gas is taken from an initial state (P_1 = 1.0 x 10^5 Pa, V_1 = 0.1 m^3) to a final state (P_2 = 1.0 x 10^5 Pa, V_2 = 0.3 m^3) via an isobaric expansion. Method: Calculate the work done by integrating W = integral P dV along the specific path. For a direct isobaric expansion, work is simply the area under the constant pressure line: W = P(V2 - V1). Step 1: The volume change is 0.2 m^3. Step 2: W = (1.0 x 10^5 Pa) x (0.2 m^3) = 20,000 J (20 kJ). Interpretation: Work is a path function, so a different sequence of states would yield a different value."
        val mapped = nativeCurriculumVisualForBlock("example", exact)
        assertNotNull(mapped)
        assertTrue(mapped!!.elements.any { it.id == "area-under-path" })
        assertTrue(mapped.elements.any { it.id == "work-answer" })
        assertNull(nativeCurriculumVisualForBlock("text", exact))
        assertNull(nativeCurriculumVisualForBlock("example", exact.replace("20,000 J (20 kJ)", "2,000 J")))
        assertNull(nativeCurriculumVisualForBlock("example", "An ideal gas expands at constant pressure."))
    }

    @Test fun thermodynamicCyclePresetShowsThreeDistinctProcessLegs() {
        val scene = nativeVectorPreset("thermodynamic-pv-cycle")!!
        val elements = scene.elements.associateBy { it.id }
        val expansion = elements.getValue("isothermal-expansion").points
        assertTrue(expansion.last().x > expansion.first().x)
        assertTrue(expansion.last().y > expansion.first().y)
        val compression = elements.getValue("isobaric-compression").points
        assertEquals(compression.first().y, compression.last().y)
        assertTrue(compression.last().x < compression.first().x)
        val heating = elements.getValue("isochoric-pressure-rise").points
        assertEquals(heating.first().x, heating.last().x)
        assertTrue(heating.last().y < heating.first().y)
        val guides = listOf("work-area-guide-1", "work-area-guide-2", "work-area-guide-3")
            .map { elements.getValue(it).points }
        guides.forEach { guide ->
            assertEquals(guide.first().x, guide.last().x)
            assertEquals(58f, guide.last().y)
            assertTrue(guide.first().y < guide.last().y)
        }
        assertEquals("net work = enclosed area", elements.getValue("cycle-note").label)
        assertTrue(scene.description.contains("pressure-volume cycle"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).isNotBlank())
    }

    @Test fun thermodynamicCycleMappingRequiresAllThreeNamedProcesses() {
        val exact = "Question: A closed thermodynamic system containing an ideal gas undergoes a three-step cycle: (1) isothermal expansion, (2) isobaric compression back to initial volume, and (3) isochoric pressure increase back to the starting state. Sketch this cycle on a P-V diagram and explain how to calculate the net work done. Approach: Draw axes with pressure (P) vertical and volume (V) horizontal. Recognize that net work in a cyclic process equals the enclosed area on a P-V diagram. Examiner looks for: Correct identification of path types, correct sign of work for each leg of the cycle, and explicit recognition that closed-loop net work equals the integral of P dV."
        val mapped = nativeCurriculumVisualForBlock("exam", exact)
        assertNotNull(mapped)
        assertTrue(mapped!!.elements.any { it.id == "isothermal-expansion" })
        assertTrue(mapped.elements.any { it.id == "isobaric-compression" })
        assertTrue(mapped.elements.any { it.id == "isochoric-pressure-rise" })
        assertNull(nativeCurriculumVisualForBlock("concept", exact))
        assertNull(nativeCurriculumVisualForBlock("exam", exact.replace("isochoric pressure increase", "constant-volume heating")))
    }

    @Test fun superpositionPresetShowsReinforcementAndCancellationTogether() {
        val scene = nativeVectorPreset("superposition-interference")!!
        val elements = scene.elements.associateBy { it.id }
        val first = elements.getValue("constructive-wave-one").points
        val second = elements.getValue("constructive-wave-two").points
        val reinforced = elements.getValue("constructive-resultant").points
        assertEquals(first, second)
        assertEquals(15f, first[2].y)
        assertEquals(3f, reinforced[2].y)
        val opposing = elements.getValue("destructive-wave-two").points
        val original = elements.getValue("destructive-wave-one").points
        assertEquals(75f, original[4].y)
        assertEquals(75f, opposing[4].y)
        assertEquals(NativeVectorPoint(10f, 75f), elements.getValue("destructive-resultant").points.first())
        assertEquals("zero resultant", elements.getValue("destructive-result-label").label)
        assertTrue(scene.description.contains("algebraic sum"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).isNotBlank())
    }

    @Test fun mixedSuperpositionConceptMapsOnlyWhenAllThreeIdeasArePresent() {
        val exact = "When waves overlap, the resultant displacement is the algebraic sum of their individual displacements. Constructive interference occurs when displacements reinforce; destructive interference occurs when they oppose. For sustained clear interference, the sources should be coherent, meaning they have the same frequency and a constant phase difference."
        val mapped = nativeCurriculumVisualForBlock("concept", exact)
        assertNotNull(mapped)
        assertTrue(mapped!!.elements.any { it.id == "constructive-resultant" })
        assertTrue(mapped.elements.any { it.id == "destructive-resultant" })
        assertNull(nativeCurriculumVisualForBlock("text", exact))
        assertNull(nativeCurriculumVisualForBlock("concept", exact.replace("destructive interference occurs when they oppose", "destructive interference is another wave effect")))
        assertNull(nativeCurriculumVisualForBlock("concept", exact.replace("same frequency and a constant phase difference", "same frequency")))
    }

    @Test fun coherentSourcesPresetRemainsAvailableForExplicitAuthoring() {
        val authored = parseNativeLessonBlocks(
            """[{"type":"graph","content":"Two coherent sources emit waves.","visual":{"preset":"coherent-sources"}}]""",
        ).single()
        assertNotNull(authored.visual)
        assertTrue(authored.visual!!.elements.any { it.id == "source-one-front-near" })
    }

    @Test fun diffractionPresetShowsIncomingPlaneFrontsAndSpreadingBeyondTheGap() {
        val scene = nativeVectorPreset("diffraction")!!
        val elements = scene.elements.associateBy { it.id }
        assertEquals(2, listOf("upper-barrier", "lower-barrier").count { elements.containsKey(it) })
        assertEquals(3, listOf("incoming-front-1", "incoming-front-2", "incoming-front-3").count { elements.containsKey(it) })
        val upper = elements.getValue("upper-spread-front").points
        val lower = elements.getValue("lower-spread-front").points
        assertEquals(51f, upper.first().x)
        assertEquals(91f, upper.last().x)
        assertTrue(upper.any { it.y < 30f })
        assertTrue(lower.any { it.y > 70f })
        assertEquals("gap", elements.getValue("gap-label").label)
        assertTrue(scene.description.contains("spread"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).isNotBlank())
    }

    @Test fun diffractionPresetIsNotAssignedToTheMixedWaveBehaviourParagraph() {
        val mixed = "Reflection is a wave changing direction at a boundary and returning into its original medium. Refraction occurs when wave speed changes on entering a different region; frequency remains fixed by the source, so wavelength changes. Diffraction is the spreading of waves around an obstacle or through a gap. It is most noticeable when the gap width is similar to the wavelength."
        assertNull(nativeCurriculumVisualForBlock("concept", mixed))
    }


    @Test fun pressureVolumePathComparisonShowsSharedEndpointsDifferentWorkAndSameInternalEnergyChange() {
        val scene = nativeVectorPreset("pv-path-comparison")!!
        val elements = scene.elements.associateBy { it.id }
        val pathA = elements.getValue("path-a").points
        val pathB = elements.getValue("path-b").points
        assertEquals(pathA.first(), pathB.first())
        assertEquals(pathA.last(), pathB.last())
        assertTrue(pathA.zip(pathB).drop(1).dropLast(1).any { (a, b) -> a != b })
        assertEquals("same delta U for same endpoints", elements.getValue("state-note").label)
        assertEquals("different areas: W_A != W_B", elements.getValue("work-note").label)
        assertTrue(scene.description.contains("internal-energy change is the same"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).isNotBlank())
    }

    @Test fun pressureVolumePathComparisonMapsOnlyTheCompleteStateAndPathFunctionExplanation() {
        val exact = "Two different paths connect the same initial and final states. Work is a path function, so the work done depends on the path followed. Internal energy is a state function, therefore the change in internal energy is the same for both paths because the initial and final states are identical."
        val mapped = nativeCurriculumVisualForBlock("concept", exact)
        assertNotNull(mapped)
        assertTrue(mapped!!.elements.any { it.id == "path-a" })
        assertTrue(mapped.elements.any { it.id == "path-b" })
        assertNull(nativeCurriculumVisualForBlock("text", exact))
        assertNull(nativeCurriculumVisualForBlock("concept", exact.replace("work is a path function", "work is a state function")))
        assertNull(nativeCurriculumVisualForBlock("concept", "Work is a path function and internal energy is a state function."))
    }

    @Test fun firstLawEnergyBalanceShowsHeatEnteringWorkLeavingAndInternalEnergyChange() {
        val scene = nativeVectorPreset("first-law-energy-balance")!!
        val elements = scene.elements.associateBy { it.id }
        assertEquals("delta U", elements.getValue("internal-energy-label").label)
        assertEquals("delta U = Q - W", elements.getValue("energy-equation").label)
        val heat = elements.getValue("heat-input").points
        val work = elements.getValue("work-output").points
        assertTrue(heat.last().x > heat.first().x)
        assertTrue(work.last().x > work.first().x)
        assertEquals("rect", elements.getValue("system-boundary").type)
        assertTrue(scene.description.contains("Positive Q is into the system"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).isNotBlank())
    }

    @Test fun firstLawMappingRequiresTheFullEnergyConservationStatement() {
        val exact = "The First Law states that the internal energy change of a thermodynamic system is equal to the heat added to the system minus the work done by the system. Expressed mathematically as: delta U = Q - W. This mechanism guarantees that energy cannot be created or destroyed; it merely changes form between thermal energy and mechanical work across system boundaries."
        val mapped = nativeCurriculumVisualForBlock("mechanism", exact)
        assertNotNull(mapped)
        assertTrue(mapped!!.elements.any { it.id == "heat-input" })
        assertTrue(mapped.elements.any { it.id == "work-output" })
        assertNull(nativeCurriculumVisualForBlock("concept", exact))
        assertNull(nativeCurriculumVisualForBlock("mechanism", exact.replace("delta U = Q - W", "delta U = Q + W")))
        assertNull(nativeCurriculumVisualForBlock("mechanism", "The First Law is about conservation of energy."))
    }

    @Test fun heatEnginePresetShowsHeatInputWorkOutputAndRejectedHeat() {
        val scene = nativeVectorPreset("heat-engine-energy-flow")!!
        val elements = scene.elements.associateBy { it.id }
        assertEquals("2500 J", elements.getValue("heat-input").label)
        assertEquals("1750 J", elements.getValue("waste-heat").label)
        assertEquals("750 J work", elements.getValue("useful-work").label)
        assertEquals("eta = W / Q in = 30%", elements.getValue("efficiency-formula").label)
        assertTrue(scene.description.contains("30 percent"))
        assertTrue(renderNativeVectorAscii(scene, 48, 18).isNotBlank())
    }

    @Test fun heatEngineMappingRequiresTheVerifiedNumericalEfficiencyExample() {
        val exact = "Given: A thermodynamic heat engine absorbs 2500 J of heat from a high-temperature boiler during one cycle and exhausts 1750 J of heat to a low-temperature river. Method: Use the efficiency formula. Step 1: Calculate net work done by the engine: W = 2500 J - 1750 J = 750 J. Step 2: Compute thermal efficiency: e = 750 J / 2500 J = 0.30, or 30%. Answer: The thermal efficiency of this engine is 30%."
        val mapped = nativeCurriculumVisualForBlock("example", exact)
        assertNotNull(mapped)
        assertTrue(mapped!!.elements.any { it.id == "hot-reservoir" })
        assertTrue(mapped.elements.any { it.id == "cold-reservoir" })
        assertNull(nativeCurriculumVisualForBlock("concept", exact))
        assertNull(nativeCurriculumVisualForBlock("example", exact.replace("1750 J", "1700 J")))
        assertNull(nativeCurriculumVisualForBlock("example", "A heat engine has some input heat and useful work."))
    }
}
