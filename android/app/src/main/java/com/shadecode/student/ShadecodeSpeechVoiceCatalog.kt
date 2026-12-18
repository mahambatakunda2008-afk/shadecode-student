package com.shadecode.student

import java.io.File

/**
 * Release gate for offline neural voice packs.
 *
 * A model's ability to load is not evidence that it speaks its declared language well.
 * Only entries explicitly placed in approvedPacks after rights and native-speaker review
 * can be resolved by the app. The list intentionally remains empty until that review exists.
 */
internal data class ShadecodeSpeechVoicePack(
    val packId: String,
    val language: ShadecodeSpeechLanguage,
    val languageTag: String,
    val engineId: String,
    val modelFileName: String,
    val tokensFileName: String,
    val lexiconFileName: String,
    val licenseFileName: String = "LICENSE",
    val archiveManifest: ShadecodeSpeechModelPackManifest,
    val licenseId: String,
    val commercialUseAllowed: Boolean,
    val sourceRightsCleared: Boolean,
    val speakerConsentVerified: Boolean,
    val nativeSpeakerReviewerCount: Int,
    val evaluationPassed: Boolean,
) {
    init {
        require(packId.matches(Regex("[a-z0-9][a-z0-9._-]{2,79}")))
        require(engineId.isNotBlank() && engineId.length <= 96)
        require(languageTag.matches(Regex("[a-z]{2,3}(-[A-Za-z0-9]{2,8})?")))
        require(licenseId.isNotBlank() && licenseId.length <= 120)
        require(modelFileName.isSafeVoicePackFileName())
        require(tokensFileName.isSafeVoicePackFileName())
        require(lexiconFileName.isSafeVoicePackFileName())
        require(licenseFileName.isSafeVoicePackFileName())
        require(archiveManifest.packId == packId)
        require(archiveManifest.requiredFiles == setOf(modelFileName, tokensFileName, lexiconFileName, licenseFileName))
        require(nativeSpeakerReviewerCount >= 0)
    }

    fun matchesApprovedArchive(candidate: ShadecodeSpeechModelPackManifest): Boolean =
        archiveManifest == candidate

    val releaseEligible: Boolean
        get() = commercialUseAllowed &&
            sourceRightsCleared &&
            speakerConsentVerified &&
            nativeSpeakerReviewerCount >= MIN_NATIVE_REVIEWERS &&
            evaluationPassed

    companion object {
        const val MIN_NATIVE_REVIEWERS = 2
    }
}

internal enum class ShadecodeSpeechVoiceAvailability {
    NOT_APPROVED,
    APPROVED_NOT_INSTALLED,
    INSTALLED,
}

internal fun String.isSafeVoicePackFileName(): Boolean =
    isNotBlank() && length <= 128 && this != "." && this != ".." &&
        !contains('/') && !contains('\\') && !contains("..")

internal fun shadecodeSpeechVoicePackIsInstalled(
    pack: ShadecodeSpeechVoicePack,
    modelRoot: File,
): Boolean {
    if (!pack.releaseEligible) return false
    val root = runCatching { modelRoot.canonicalFile }.getOrNull() ?: return false
    val directory = runCatching { File(root, pack.packId).canonicalFile }.getOrNull() ?: return false
    if (directory.parentFile != root || !directory.isDirectory) return false
    return listOf(pack.modelFileName, pack.tokensFileName, pack.lexiconFileName, pack.licenseFileName).all { name ->
        val file = runCatching { File(directory, name).canonicalFile }.getOrNull() ?: return@all false
        file.parentFile == directory && file.isFile && file.length() > 0L
    }
}

internal object ShadecodeSpeechVoiceCatalog {
    /**
     * Do not add a pack until its exact model artifact, licence, training-data rights,
     * consent basis and language-specific native-speaker evaluation have been reviewed.
     * In particular, ASR support or Bible read-speech data do not qualify as modern
     * conversational Shona or isiNdebele voice evidence.
     */
    private val approvedPacks: List<ShadecodeSpeechVoicePack> = emptyList()

    fun availableFor(language: ShadecodeSpeechLanguage): List<ShadecodeSpeechVoicePack> =
        approvedPacks.filter { it.language == language && it.releaseEligible }

    /** Identity check against the trusted in-app catalogue, not downloaded metadata. */
    fun isApproved(pack: ShadecodeSpeechVoicePack): Boolean =
        approvedPacks.any { it === pack && it.releaseEligible }

    fun approvedPack(packId: String): ShadecodeSpeechVoicePack? =
        approvedPacks.singleOrNull { it.packId == packId && it.releaseEligible }

    fun allApprovedPackIds(): Set<String> =
        approvedPacks.filter { it.releaseEligible }.mapTo(mutableSetOf()) { it.packId }

    fun availabilityFor(language: ShadecodeSpeechLanguage, modelRoot: File): ShadecodeSpeechVoiceAvailability {
        val pack = availableFor(language).firstOrNull()
            ?: return ShadecodeSpeechVoiceAvailability.NOT_APPROVED
        return if (shadecodeSpeechVoicePackIsInstalled(pack, modelRoot)) {
            ShadecodeSpeechVoiceAvailability.INSTALLED
        } else {
            ShadecodeSpeechVoiceAvailability.APPROVED_NOT_INSTALLED
        }
    }

    fun createInstalledOfflinePlayer(
        packId: String,
        modelRoot: File,
    ): NativeOfflineSpeechPlayer? =
        createInstalledVitsEngine(packId, modelRoot)?.let(::NativeOfflineSpeechPlayer)

    fun createInstalledVitsEngine(
        packId: String,
        modelRoot: File,
    ): ShadecodeSherpaVitsSpeechEngine? {
        val pack = approvedPack(packId) ?: return null
        if (!shadecodeSpeechVoicePackIsInstalled(pack, modelRoot)) return null
        val root = modelRoot.canonicalFile
        val directory = File(root, pack.packId).canonicalFile
        return ShadecodeSherpaVitsSpeechEngine(
            modelDirectory = directory,
            modelFileName = pack.modelFileName,
            tokensFileName = pack.tokensFileName,
            lexiconFileName = pack.lexiconFileName,
            engineId = pack.engineId,
            declaredLanguageTag = pack.languageTag,
        )
    }
}
