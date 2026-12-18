package com.shadecode.student

import java.io.File

/**
 * Installs only voice packs already approved by the in-app release catalog.
 *
 * The archive manifest supplies transport integrity and extraction bounds. It cannot
 * grant language approval, commercial rights, speaker consent, or evaluation status.
 * Those decisions remain in ShadecodeSpeechVoiceCatalog.
 */
internal class ShadecodeSpeechVoicePackInstaller(
    private val voiceRoot: File,
) {
    private val installer = ShadecodeSpeechModelPackInstaller(voiceRoot)

    suspend fun install(
        pack: ShadecodeSpeechVoicePack,
        archive: ShadecodeSpeechModelPackManifest,
        onProgress: (downloadedBytes: Long, totalBytes: Long) -> Unit = { _, _ -> },
    ): ShadecodeSpeechModelInstallResult {
        require(ShadecodeSpeechVoiceCatalog.isApproved(pack)) {
            "This voice pack has not passed Shadecode's release review."
        }
        require(pack.releaseEligible) {
            "This voice pack has not passed rights, consent and native-speaker review."
        }
        require(pack.matchesApprovedArchive(archive)) {
            "The voice archive does not match the pinned, reviewed artifact."
        }
        return installer.install(archive, onProgress)
    }
}
