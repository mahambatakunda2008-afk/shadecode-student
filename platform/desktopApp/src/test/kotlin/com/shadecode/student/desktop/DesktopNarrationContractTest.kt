package com.shadecode.student.desktop

import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class DesktopNarrationContractTest {
    @Test
    fun requestRequiresTextAndExplicitLanguageAndBoundsInput() {
        assertFailsWith<IllegalArgumentException> { DesktopNarrationRequest(" ", "en-ZW") }
        assertFailsWith<IllegalArgumentException> { DesktopNarrationRequest("Lesson", "") }
        assertFailsWith<IllegalArgumentException> { DesktopNarrationRequest("Lesson", "en-ZW", "../voice") }
        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationRequest("x".repeat(12_001), "en-ZW")
        }
        assertEquals("sn-ZW", DesktopNarrationRequest("Mhoro", "sn-ZW").languageTag)
    }

    @Test
    fun capabilitiesRequireInstalledExplicitOrDeclaredDefaultVoicePack() {
        val capabilities = DesktopNarrationCapabilities(
            runtimeId = "sherpa-onnx",
            offline = true,
            supportedLanguageTags = setOf("en-ZW", "sn-ZW"),
            installedVoicePackIds = setOf("en-zw-baseline", "sn-zw-reviewed-1"),
            defaultVoicePackIdsByLanguage = mapOf("en-ZW" to "en-zw-baseline"),
        )

        assertTrue(capabilities.supports(DesktopNarrationRequest("Read this", "sn-ZW", "sn-zw-reviewed-1")))
        assertTrue(capabilities.supports(DesktopNarrationRequest("Read this", "en-ZW")))
        assertFalse(capabilities.supports(DesktopNarrationRequest("Read this", "sn-ZW")))
        assertFalse(capabilities.supports(DesktopNarrationRequest("Read this", "sn-ZW", "not-installed")))
        assertFalse(capabilities.supports(DesktopNarrationRequest("Read this", "nd-ZW")))
        assertFailsWith<IllegalArgumentException> {
            capabilities.copy(defaultVoicePackIdsByLanguage = mapOf("nd-ZW" to "en-zw-baseline"))
        }
        assertFailsWith<IllegalArgumentException> {
            capabilities.copy(defaultVoicePackIdsByLanguage = mapOf("en-ZW" to "not-installed"))
        }
        assertTrue(capabilities.offline)
    }

    @Test
    fun pcmChunksAreBoundedAndUseSupportedSampleRates() {
        DesktopNarrationPcmChunk(0, 8_000, ShortArray(40_000), lastChunk = true)
        DesktopNarrationPcmChunk(1, 16_000, ShortArray(80_000), lastChunk = true)
        DesktopNarrationPcmChunk(2, 48_000, ShortArray(240_000), lastChunk = true)

        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationPcmChunk(-1, 16_000, shortArrayOf(1), lastChunk = true)
        }
        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationPcmChunk(0, 7_999, shortArrayOf(1), lastChunk = true)
        }
        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationPcmChunk(0, 8_000, ShortArray(40_001), lastChunk = true)
        }
        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationPcmChunk(0, 16_000, ShortArray(80_001), lastChunk = true)
        }
        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationPcmChunk(0, 16_000, ShortArray(240_001), lastChunk = true)
        }
        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(), lastChunk = true)
        }
    }

    @Test
    fun flowIsTheCancellableSessionBoundaryAndPreservesChunkOrder() = runBlocking {
        val engine = object : DesktopNarrationEngine {
            override fun capabilities() = DesktopNarrationCapabilities(
                runtimeId = "test-runtime",
                offline = true,
                supportedLanguageTags = setOf("en-ZW"),
                installedVoicePackIds = emptySet(),
            )

            override suspend fun synthesize(request: DesktopNarrationRequest) = flow {
                emit(DesktopNarrationPcmChunk(0, 16_000, shortArrayOf(1, 2), lastChunk = false))
                emit(DesktopNarrationPcmChunk(1, 16_000, shortArrayOf(3), lastChunk = true))
            }
        }

        val chunks = engine.synthesize(DesktopNarrationRequest("Read this", "en-ZW")).toList()
        assertEquals(listOf(0, 1), chunks.map { it.sequenceNumber })
        assertEquals(listOf(false, true), chunks.map { it.lastChunk })
    }
}
