package com.shadecode.student

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSherpaVitsSpeechEngineTest {
    @Test
    fun floatPcmIsClampedAndConvertedToSignedPcm16() {
        val actual = shadecodeFloatPcmToShort(
            floatArrayOf(-2f, -1f, -0.5f, 0f, 0.5f, 1f, 2f, Float.NaN, Float.POSITIVE_INFINITY),
        )

        assertEquals(
            listOf(Short.MIN_VALUE.toInt(), Short.MIN_VALUE.toInt(), -16383, 0, 16383,
                Short.MAX_VALUE.toInt(), Short.MAX_VALUE.toInt(), 0, 0),
            actual.map { it.toInt() },
        )
    }

    @Test
    fun emptyPcmRemainsEmpty() {
        assertEquals(0, shadecodeFloatPcmToShort(floatArrayOf()).size)
    }

    @Test
    fun vitsLexiconMustBeAFileNameInsideTheApprovedPack() {
        val traversal = runCatching {
            ShadecodeSherpaVitsSpeechEngine(
                modelDirectory = File("unused"),
                modelFileName = "voice.onnx",
                lexiconFileName = "../lexicon.txt",
                engineId = "test-vits",
                declaredLanguageTag = "en",
            )
        }
        val nestedPath = runCatching {
            ShadecodeSherpaVitsSpeechEngine(
                modelDirectory = File("unused"),
                modelFileName = "voice.onnx",
                lexiconFileName = "subdir/lexicon.txt",
                engineId = "test-vits",
                declaredLanguageTag = "en",
            )
        }
        assertTrue(traversal.isFailure)
        assertTrue(nestedPath.isFailure)
    }
}
