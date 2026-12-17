package com.shadecode.student

/** Pinned public model artifacts. Hashes are from the upstream release metadata. */
internal object ShadecodeSpeechModelCatalog {
    val omnilingualShonaEnglish = ShadecodeSpeechModelPackManifest(
        packId = "shadecode-omnilingual-en-shona",
        version = "2025-11-12",
        archiveUrl = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12.tar.bz2",
        archiveSha256 = "cdcd0559c7c73efed54209a926e321afc914d046c5fdbf3665f00dc78180e5ed",
        archiveBytes = 292_571_207L,
        archivePrefix = "sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12/",
        fileSha256 = emptyMap(),
        requiredFiles = setOf("model.int8.onnx", "tokens.txt", "LICENSE"),
        archiveFormat = ShadecodeSpeechArchiveFormat.TAR_BZ2,
    )
}
