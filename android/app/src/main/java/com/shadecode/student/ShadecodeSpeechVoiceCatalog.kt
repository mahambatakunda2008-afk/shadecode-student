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
        require(nativeSpeakerReviewerCount >= 0)
    }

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

    fun createInstalledOfflinePlayer(
        packId: String,
        modelRoot: File,
    ): NativeOfflineSpeechPlayer? =
        createInstalledVitsEngine(packId, modelRoot)?.let(::NativeOfflineSpeechPlayer)

    fun createInstalledVitsEngine(
        packId: String,
        modelRoot: File,
    ): ShadecodeSherpaVitsSpeechEngine? {
        val pack = approvedPacks.singleOrNull { it.packId == packId && it.releaseEligible } ?: return null
        val root = modelRoot.canonicalFile
        val directory = File(root, pack.packId).canonicalFile
        if (directory.parentFile != root || !directory.isDirectory) return null
        val model = File(directory, pack.modelFileName)
        val tokens = File(directory, pack.tokensFileName)
        val lexicon = File(directory, pack.lexiconFileName)
        if (!model.isFile || model.length() <= 0L ||
            !tokens.isFile || tokens.length() <= 0L ||
            !lexicon.isFile || lexicon.length() <= 0L
        ) return null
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
