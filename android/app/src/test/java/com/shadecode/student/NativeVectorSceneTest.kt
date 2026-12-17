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

    @Test fun rejectsOversizedOrEmptyScenesAndDropsInvalidCoordinates() {
        assertNull(parseNativeVectorScene("""{"width":99999,"height":10,"elements":[{"type":"circle","points":[{"x":1,"y":1}]}]}"""))
        assertNull(parseNativeVectorScene("""{"width":100,"height":100,"elements":[]}"""))
        val scene = parseNativeVectorScene(
            """{"width":100,"height":100,"elements":[
                {"type":"line","points":[{"x":-1,"y":2},{"x":20,"y":20}]},
                {"type":"line","points":[{"x":5,"y":5},{"x":90,"y":90}]}
            ]}""",
        )
        assertNotNull(scene)
        assertEquals(1, scene!!.elements.size)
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

    @Test fun namedCurriculumPresetsResolveToBoundedScenes() {
        val names = listOf("forces", "waves", "graphs", "circuits", "particles", "flowchart", "cells", "optics", "chemistry", "computing")
        names.forEach { name ->
            val scene = nativeVectorPreset(name)
                ?: throw AssertionError("Missing preset: $name")
            assertNotNull(scene)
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
        assertTrue(nativeVectorPreset("beaker")!!.elements.any { it.id == "liquid" })
        assertTrue(nativeVectorPreset("logic-gate")!!.elements.any { it.label == "AND" })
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

}
