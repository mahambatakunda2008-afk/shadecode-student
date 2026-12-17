package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Test

class ShadecodeSpeechPcm16Test {
    @Test
    fun convertsLittleEndianPcm16ToNormalizedFloatSamples() {
        val pcm = byteArrayOf(
            0x00, 0x80.toByte(), // -32768
            0x00, 0x00,          // 0
            0xff.toByte(), 0x7f, // 32767
        )

        val samples = shadecodePcm16LeToFloat(pcm)

        assertEquals(3, samples.size)
        assertEquals(-1.0f, samples[0], 0.00001f)
        assertEquals(0.0f, samples[1], 0.00001f)
        assertEquals(32767 / 32768.0f, samples[2], 0.00001f)
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsOddPcmByteCount() {
        shadecodePcm16LeToFloat(byteArrayOf(0x01))
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsEmptyPcm() {
        shadecodePcm16LeToFloat(byteArrayOf())
    }
}
