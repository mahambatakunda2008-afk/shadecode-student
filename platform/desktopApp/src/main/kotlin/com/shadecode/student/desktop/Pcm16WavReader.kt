package com.shadecode.student.desktop

import java.io.RandomAccessFile
import java.nio.charset.StandardCharsets
import java.nio.file.Path

/**
 * Strict reader for the WAV format produced by the pinned Sherpa CLI runtime.
 * Only mono, signed PCM16, little-endian audio is accepted.
 */
internal object Pcm16WavReader {
    private const val MAX_CHUNK_DURATION_SECONDS = 5
    private const val MAX_AUDIO_DURATION_SECONDS = 600
    private const val PCM_FORMAT_CODE = 1
    private const val PCM_BITS_PER_SAMPLE = 16
    private const val PCM_CHANNELS = 1

    fun chunks(
        file: Path,
        expectedSampleRateHz: Int,
    ): Sequence<DesktopNarrationPcmChunk> = sequence {
        val info = readInfo(file)
        require(info.sampleRateHz == expectedSampleRateHz) {
            "Narration WAV sample rate does not match its installed voice pack."
        }
        require(info.audioFormat == PCM_FORMAT_CODE) { "Narration WAV is not uncompressed PCM." }
        require(info.channels == PCM_CHANNELS) { "Narration WAV must be mono." }
        require(info.bitsPerSample == PCM_BITS_PER_SAMPLE) { "Narration WAV must use PCM16 samples." }
        require(info.blockAlign == 2) { "Narration WAV has an invalid PCM16 frame size." }
        require(info.byteRate == info.sampleRateHz.toLong() * 2L) {
            "Narration WAV has an invalid PCM16 byte rate."
        }
        require(info.dataSizeBytes > 0 && info.dataSizeBytes % 2L == 0L) {
            "Narration WAV has an empty or incomplete PCM16 data chunk."
        }
        val maximumDataBytes = info.sampleRateHz.toLong() * 2L * MAX_AUDIO_DURATION_SECONDS
        require(info.dataSizeBytes <= maximumDataBytes) {
            "Narration WAV exceeds the ten-minute safety limit."
        }
        requireNonSilent(file, info)

        RandomAccessFile(file.toFile(), "r").use { input ->
            input.seek(info.dataOffset)
            var remainingBytes = info.dataSizeBytes
            var sequenceNumber = 0
            val maximumChunkBytes = info.sampleRateHz * MAX_CHUNK_DURATION_SECONDS * 2

            while (remainingBytes > 0L) {
                val bytesToRead = minOf(maximumChunkBytes.toLong(), remainingBytes).toInt()
                require(bytesToRead % 2 == 0) { "Narration WAV ended in the middle of a PCM16 sample." }
                val bytes = ByteArray(bytesToRead)
                input.readFully(bytes)
                val samples = ShortArray(bytesToRead / 2)
                for (sampleIndex in samples.indices) {
                    val byteIndex = sampleIndex * 2
                    val low = bytes[byteIndex].toInt() and 0xff
                    val high = bytes[byteIndex + 1].toInt()
                    samples[sampleIndex] = (low or (high shl 8)).toShort()
                }
                remainingBytes -= bytesToRead
                yield(
                    DesktopNarrationPcmChunk(
                        sequenceNumber = sequenceNumber++,
                        sampleRateHz = info.sampleRateHz,
                        samples = samples,
                        lastChunk = remainingBytes == 0L,
                    ),
                )
            }
        }
    }

    private fun readInfo(file: Path): WavInfo =
        RandomAccessFile(file.toFile(), "r").use { input ->
            require(input.length() >= MINIMUM_WAV_BYTES) { "Narration WAV is too small." }
            require(input.readFourCc() == "RIFF") { "Narration file is not a RIFF container." }
            val riffSize = input.readUInt32()
            require(input.readFourCc() == "WAVE") { "Narration RIFF container is not WAVE audio." }
            val riffEnd = riffSize + 8L
            require(riffEnd in 12L..input.length()) { "Narration WAV RIFF length is invalid." }

            var audioFormat: Int? = null
            var channels: Int? = null
            var sampleRateHz: Int? = null
            var byteRate: Long? = null
            var blockAlign: Int? = null
            var bitsPerSample: Int? = null
            var dataOffset: Long? = null
            var dataSizeBytes: Long? = null

            while (input.filePointer + 8L <= riffEnd) {
                val chunkId = input.readFourCc()
                val chunkSize = input.readUInt32()
                val chunkStart = input.filePointer
                require(chunkSize <= riffEnd - chunkStart) {
                    "Narration WAV contains a truncated or out-of-bounds $chunkId chunk."
                }

                when (chunkId) {
                    "fmt " -> {
                        require(chunkSize >= 16L) { "Narration WAV format chunk is incomplete." }
                        audioFormat = input.readUInt16()
                        channels = input.readUInt16()
                        val sampleRate = input.readUInt32()
                        require(sampleRate <= Int.MAX_VALUE.toLong()) {
                            "Narration WAV sample rate is too large."
                        }
                        sampleRateHz = sampleRate.toInt()
                        byteRate = input.readUInt32()
                        blockAlign = input.readUInt16()
                        bitsPerSample = input.readUInt16()
                    }
                    "data" -> {
                        dataOffset = chunkStart
                        dataSizeBytes = chunkSize
                    }
                }

                val nextChunk = chunkStart + chunkSize + (chunkSize % 2L)
                require(nextChunk <= riffEnd) { "Narration WAV chunk padding exceeds the RIFF boundary." }
                input.seek(nextChunk)
                if (audioFormat != null && dataOffset != null) break
            }

            WavInfo(
                audioFormat = audioFormat ?: error("Narration WAV has no format chunk."),
                channels = channels ?: error("Narration WAV has no channel metadata."),
                sampleRateHz = sampleRateHz ?: error("Narration WAV has no sample-rate metadata."),
                byteRate = byteRate ?: error("Narration WAV has no byte-rate metadata."),
                blockAlign = blockAlign ?: error("Narration WAV has no block-align metadata."),
                bitsPerSample = bitsPerSample ?: error("Narration WAV has no bit-depth metadata."),
                dataOffset = dataOffset ?: error("Narration WAV has no data chunk."),
                dataSizeBytes = dataSizeBytes ?: error("Narration WAV has no data size."),
            )
        }

    private fun requireNonSilent(file: Path, info: WavInfo) {
        RandomAccessFile(file.toFile(), "r").use { input ->
            input.seek(info.dataOffset)
            var remaining = info.dataSizeBytes
            val buffer = ByteArray(64 * 1024)
            var hasNonZeroSample = false
            while (remaining > 0L && !hasNonZeroSample) {
                val count = minOf(buffer.size.toLong(), remaining).toInt()
                input.readFully(buffer, 0, count)
                var index = 0
                while (index + 1 < count) {
                    if (buffer[index].toInt() != 0 || buffer[index + 1].toInt() != 0) {
                        hasNonZeroSample = true
                        break
                    }
                    index += 2
                }
                remaining -= count
            }
            require(hasNonZeroSample) { "Narration WAV contains only silent samples." }
        }
    }

    private fun RandomAccessFile.readFourCc(): String {
        val bytes = ByteArray(4)
        readFully(bytes)
        return String(bytes, StandardCharsets.US_ASCII)
    }

    private fun RandomAccessFile.readUInt16(): Int {
        val low = readUnsignedByte()
        val high = readUnsignedByte()
        return low or (high shl 8)
    }

    private fun RandomAccessFile.readUInt32(): Long {
        val b0 = readUnsignedByte().toLong()
        val b1 = readUnsignedByte().toLong()
        val b2 = readUnsignedByte().toLong()
        val b3 = readUnsignedByte().toLong()
        return b0 or (b1 shl 8) or (b2 shl 16) or (b3 shl 24)
    }

    private data class WavInfo(
        val audioFormat: Int,
        val channels: Int,
        val sampleRateHz: Int,
        val byteRate: Long,
        val blockAlign: Int,
        val bitsPerSample: Int,
        val dataOffset: Long,
        val dataSizeBytes: Long,
    )

    private const val MINIMUM_WAV_BYTES = 44L
}
