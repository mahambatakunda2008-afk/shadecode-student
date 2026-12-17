package com.shadecode.student

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeFliteEngineTest {
    @Test
    fun embeddedVoiceSynthesizesNonSilentPcmWithoutSystemTts() {
        assertEquals(8_000, NativeFliteEngine.nativeSampleRate())

        val pcm = NativeFliteEngine.nativeSynthesize(
            "Shadecode Student. Mathematics. Two plus two equals four.",
        )

        assertNotNull("The embedded Flite voice must return PCM.", pcm)
        requireNotNull(pcm)
        assertTrue("Synthesized PCM must contain audible samples.", pcm.any { it.toInt() != 0 })
        assertTrue("PCM output must stay within the native safety bound.", pcm.size <= 800_000)
    }
}
