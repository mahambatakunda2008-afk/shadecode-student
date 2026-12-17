package com.shadecode.student

import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechWavTest {
    @Test
    fun writesCanonicalMono16KhzPcm16Header() {
        val pcm = byteArrayOf(1, 0, 2, 0, 3, 0, 4, 0)
        val wav = shadecodePcm16ToWav(pcm)
        val view = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN)

        assertEquals(52, wav.size)
        assertEquals("RIFF", String(wav.copyOfRange(0, 4), Charsets.US_ASCII))
        assertEquals(44, view.getInt(4))
        assertEquals("WAVE", String(wav.copyOfRange(8, 12), Charsets.US_ASCII))
        assertEquals(1, view.getShort(20).toInt())
        assertEquals(1, view.getShort(22).toInt())
        assertEquals(16_000, view.getInt(24))
        assertEquals(32_000, view.getInt(28))
        assertEquals(2, view.getShort(32).toInt())
        assertEquals(16, view.getShort(34).toInt())
        assertEquals("data", String(wav.copyOfRange(36, 40), Charsets.US_ASCII))
        assertEquals(pcm.size, view.getInt(40))
        assertTrue(wav.copyOfRange(44, wav.size).contentEquals(pcm))
    }

    @Test
    fun rejectsEmptyOrIncompletePcmSamples() {
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            shadecodePcm16ToWav(byteArrayOf())
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            shadecodePcm16ToWav(byteArrayOf(1))
        }
    }
}
