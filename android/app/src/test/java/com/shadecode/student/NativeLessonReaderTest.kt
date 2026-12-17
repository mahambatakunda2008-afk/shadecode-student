package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeLessonReaderTest {
    @Test fun parsesWorkedExamplesStepsFormulasAndPracticeAnswers() {
        val blocks = parseNativeLessonBlocks(
            """[
              {
                "type":"worked_example",
                "title":"Calculate acceleration",
                "content":"Use Newton's second law.",
                "formula":"F = ma",
                "steps":["Identify force and mass","Divide force by mass"],
                "example":{"question":"A 10 N force acts on a 5 kg object.","reasoning":"10 / 5 = 2","answer":"2 m/s²"},
                "options":["1 m/s²","2 m/s²"],
                "correctAnswer":"B"
              }
            ]""",
        )

        assertEquals(1, blocks.size)
        val block = blocks.single()
        assertEquals("worked_example", block.type)
        assertEquals("Calculate acceleration", block.title)
        assertEquals("F = ma", block.formula)
        assertEquals(2, block.steps.size)
        assertEquals("A 10 N force acts on a 5 kg object.", block.exampleQuestion)
        assertEquals("2 m/s²", block.exampleAnswer)
        assertEquals(listOf("1 m/s²", "2 m/s²"), block.options)
        assertEquals("B", block.answer)
    }

    @Test fun supportsLegacyFieldAliasesAndStringSteps() {
        val blocks = parseNativeLessonBlocks(
            """[
              {
                "kind":"concept",
                "heading":"Gradient",
                "body":"Gradient measures steepness.",
                "equation":"m = (y₂-y₁)/(x₂-x₁)",
                "step":"Choose two points\nSubtract y-values\nSubtract x-values",
                "answer":"Rise divided by run"
              }
            ]""",
        )

        val block = blocks.single()
        assertEquals("concept", block.type)
        assertEquals("Gradient", block.title)
        assertEquals("Gradient measures steepness.", block.content)
        assertEquals(3, block.steps.size)
        assertEquals("Rise divided by run", block.answer)
    }

    @Test fun malformedOrNonObjectBlocksDoNotCrashTheReader() {
        assertTrue(parseNativeLessonBlocks("not-json").isEmpty())
        assertTrue(parseNativeLessonBlocks("""[null, 7, "text"]""").isEmpty())
    }


    @Test fun readsTeacherAuthoredNativeVectorScenesWithoutLosingLessonText() {
        val custom = parseNativeLessonBlocks(
            """[
              {
                "type":"graph",
                "title":"A force vector",
                "content":"The arrow shows the direction of the applied force.",
                "visual":{
                  "width":100,
                  "height":60,
                  "description":"A force acting to the right",
                  "durationMs":0,
                  "elements":[
                    {"id":"object","type":"circle","points":[{"x":25,"y":30}],"radius":7,"palette":"primary"},
                    {"id":"force","type":"arrow","points":[{"x":35,"y":30},{"x":90,"y":30}],"label":"F","palette":"accent"}
                  ]
                }
              }
            ]""",
        ).single()

        assertEquals("graph", custom.type)
        assertEquals("A force vector", custom.title)
        assertEquals("The arrow shows the direction of the applied force.", custom.content)
        assertTrue(custom.visual != null)
        assertEquals(2, custom.visual?.elements?.size)
        assertEquals("force", custom.visual?.elements?.get(1)?.id)
        assertEquals("F", custom.visual?.elements?.get(1)?.label)
    }

    @Test fun resolvesTeacherAuthoredNamedPresetThroughTheBundledOfflineLibrary() {
        val block = parseNativeLessonBlocks(
            """[{"type":"graph","title":"Wave interference","content":"Two waves combine.","visual":{"preset":"destructive-interference"}}]""",
        ).single()

        assertTrue(block.visual != null)
        assertTrue(block.visual?.elements?.isNotEmpty() == true)
        assertTrue(block.visual?.description?.contains("Destructive", ignoreCase = true) == true)
    }

    @Test fun blankOptionalExampleFieldsAreNotRenderedAsEmptyValues() {
        val block = parseNativeLessonBlocks(
            """[{"content":"A complete explanation.","example":{"question":" ","answer":"Useful reasoning"}}]""",
        ).single()

        assertEquals(null, block.exampleQuestion)
        assertEquals("Useful reasoning", block.exampleAnswer)
    }
}
