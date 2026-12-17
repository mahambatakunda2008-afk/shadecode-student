package com.shadecode.student

import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Wrap bounded 16 kHz mono PCM16 samples in a canonical 44-byte RIFF/WAVE header. */
internal fun shadecodePcm16ToWav(pcm16Mono: ByteArray): ByteArray {
    require(pcm16Mono.isNotEmpty() && pcm16Mono.size <= 5 * 1024 * 1024 - 44 && pcm16Mono.size % 2 == 0) {
        "Speech audio must contain up to 5 MB of complete PCM16 samples."
    }
    return ByteBuffer.allocate(44 + pcm16Mono.size).order(ByteOrder.LITTLE_ENDIAN).apply {
        put("RIFF".toByteArray(Charsets.US_ASCII))
        putInt(36 + pcm16Mono.size)
        put("WAVE".toByteArray(Charsets.US_ASCII))
        put("fmt ".toByteArray(Charsets.US_ASCII))
        putInt(16)
        putShort(1)
        putShort(1)
        putInt(16_000)
        putInt(32_000)
        putShort(2)
        putShort(16)
        put("data".toByteArray(Charsets.US_ASCII))
        putInt(pcm16Mono.size)
        put(pcm16Mono)
    }.array()
}
