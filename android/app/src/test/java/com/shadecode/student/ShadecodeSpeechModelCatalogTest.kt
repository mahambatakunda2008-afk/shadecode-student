package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ShadecodeSpeechModelCatalogTest {
    @Test
    fun pinsOfficialShonaCapableModelArchiveAndRequiredRuntimeFiles() {
        val manifest = ShadecodeSpeechModelCatalog.omnilingualShonaEnglish

        assertEquals("shadecode-omnilingual-en-shona", manifest.packId)
        assertEquals(ShadecodeSpeechArchiveFormat.TAR_BZ2, manifest.archiveFormat)
        assertEquals(292_571_207L, manifest.archiveBytes)
        assertEquals(
            "cdcd0559c7c73efed54209a926e321afc914d046c5fdbf3665f00dc78180e5ed",
            manifest.archiveSha256,
        )
        assertTrue(manifest.archiveUrl.startsWith("https://github.com/k2-fsa/sherpa-onnx/releases/"))
        assertEquals(
            setOf("model.int8.onnx", "tokens.txt", "LICENSE"),
            manifest.requiredFiles,
        )
    }
}
