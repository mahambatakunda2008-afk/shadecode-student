package com.shadecode.student

import java.io.File

/**
 * UI-facing state and operation boundary for reviewed offline voice packs.
 *
 * The manager never discovers models by scanning arbitrary directories. Its view is
 * derived exclusively from the trusted voice catalogue, and every mutating operation
 * refreshes the snapshot before returning.
 */
internal data class ShadecodeSpeechVoicePackSnapshot(
    val revision: Long,
    val availabilityByLanguage: Map<ShadecodeSpeechLanguage, ShadecodeSpeechVoiceAvailability>,
    val installedPackIds: Set<String>,
) {
    fun availabilityFor(language: ShadecodeSpeechLanguage): ShadecodeSpeechVoiceAvailability =
        availabilityByLanguage[language] ?: ShadecodeSpeechVoiceAvailability.NOT_APPROVED
}

internal class ShadecodeSpeechVoicePackManager(
    private val voiceRoot: File,
    private val lifecycle: ShadecodeSpeechVoicePackLifecycle =
        ShadecodeSpeechVoicePackLifecycle(voiceRoot),
) {
    private var revision = 0L

    @Volatile
    private var currentSnapshot = ShadecodeSpeechVoicePackSnapshot(
        revision = 0L,
        availabilityByLanguage = ShadecodeSpeechLanguage.values().associateWith {
            ShadecodeSpeechVoiceAvailability.NOT_APPROVED
        },
        installedPackIds = emptySet(),
    )

    @Synchronized
    fun refresh(): ShadecodeSpeechVoicePackSnapshot {
        val packs = ShadecodeSpeechVoiceCatalog.allApprovedPackIds()
            .mapNotNull(ShadecodeSpeechVoiceCatalog::approvedPack)
        val installed = packs.filter { shadecodeSpeechVoicePackIsInstalled(it, voiceRoot) }
            .mapTo(mutableSetOf()) { it.packId }
        val availability = ShadecodeSpeechLanguage.values().associateWith { language ->
            val pack = packs.firstOrNull { it.language == language }
            when {
                pack == null -> ShadecodeSpeechVoiceAvailability.NOT_APPROVED
                pack.packId in installed -> ShadecodeSpeechVoiceAvailability.INSTALLED
                else -> ShadecodeSpeechVoiceAvailability.APPROVED_NOT_INSTALLED
            }
        }
        currentSnapshot = ShadecodeSpeechVoicePackSnapshot(
            revision = ++revision,
            availabilityByLanguage = availability,
            installedPackIds = installed,
        )
        return currentSnapshot
    }

    fun snapshot(): ShadecodeSpeechVoicePackSnapshot = currentSnapshot

    suspend fun recoverAndRefresh(): ShadecodeSpeechVoicePackSnapshot {
        lifecycle.recoverInterruptedInstallations()
        return refresh()
    }

    suspend fun install(
        pack: ShadecodeSpeechVoicePack,
        archive: ShadecodeSpeechModelPackManifest,
        onProgress: (downloadedBytes: Long, totalBytes: Long) -> Unit = { _, _ -> },
    ): ShadecodeSpeechModelInstallResult {
        val result = lifecycle.install(pack, archive, onProgress)
        refresh()
        return result
    }

    suspend fun remove(packId: String): Boolean {
        val removed = lifecycle.remove(packId)
        refresh()
        return removed
    }
}
