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
    @Test
    fun decodesNeuralSpeechWavForAppOwnedPlayback() {
        val pcm = byteArrayOf(1, 0, 2, 0, 3, 0, 4, 0)
        val wav = ByteBuffer.allocate(44 + pcm.size).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray(Charsets.US_ASCII))
            putInt(36 + pcm.size)
            put("WAVE".toByteArray(Charsets.US_ASCII))
            put("fmt ".toByteArray(Charsets.US_ASCII))
            putInt(16)
            putShort(1)
            putShort(1)
            putInt(24_000)
            putInt(48_000)
            putShort(2)
            putShort(16)
            put("data".toByteArray(Charsets.US_ASCII))
            putInt(pcm.size)
            put(pcm)
        }.array()

        val decoded = decodeShadecodeSpeechWav(wav)
        assertEquals(24_000, decoded.sampleRateHz)
        assertEquals(1, decoded.channels)
        assertEquals(4, decoded.samples.size)
        assertEquals(1, decoded.samples[0].toInt())
        assertEquals(4, decoded.samples[3].toInt())
    }

    @Test
    fun rejectsCompressedOrStereoSpeechAudio() {
        val pcm = byteArrayOf(1, 0, 2, 0)
        val wav = ByteBuffer.allocate(44 + pcm.size).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray(Charsets.US_ASCII))
            putInt(36 + pcm.size)
            put("WAVE".toByteArray(Charsets.US_ASCII))
            put("fmt ".toByteArray(Charsets.US_ASCII))
            putInt(16)
            putShort(3)
            putShort(2)
            putInt(24_000)
            putInt(96_000)
            putShort(4)
            putShort(16)
            put("data".toByteArray(Charsets.US_ASCII))
            putInt(pcm.size)
            put(pcm)
        }.array()
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            decodeShadecodeSpeechWav(wav)
        }
    }

}
