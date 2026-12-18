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
        require(archive.packId == pack.packId) {
            "The voice archive does not match the approved pack."
        }
        require(archive.requiredFiles == setOf(
            pack.modelFileName,
            pack.tokensFileName,
            pack.lexiconFileName,
            pack.licenseFileName,
        )) {
            "The voice archive does not contain the exact approved runtime files."
        }
        require(archive.fileSha256.keys.all { it in archive.requiredFiles }) {
            "The voice archive contains an invalid integrity manifest."
        }
        return installer.install(archive, onProgress)
    }
}
