package com.shadecode.student.desktop

import java.net.URI

/**
 * Auditable provenance record for one downloadable offline narration voice pack.
 *
 * Runtime permission and voice/model permission are deliberately independent.
 * A release may enter the learner-facing catalogue only when every provenance,
 * checksum, redistribution and production-approval gate is satisfied.
 */
internal data class DesktopNarrationVoicePackRelease(
    val id: String,
    val version: String,
    val languageTag: String,
    val modelFormat: String,
    val modelSha256: String,
    val tokensSha256: String,
    val lexiconSha256: String,
    val licenceName: String,
    val licenceUrl: String,
    val licenceSummary: String,
    val datasetName: String,
    val datasetProvenanceUrl: String,
    val datasetLicenceName: String,
    val datasetLicenceUrl: String,
    val attributionText: String?,
    val redistributionAllowed: Boolean,
    val commercialUseAllowed: Boolean,
    val approvedForProduction: Boolean,
) {
    /** Human-readable blockers; an empty list means the record passes policy validation. */
    fun productionBlockers(): List<String> = buildList {
        if (!id.matches(VOICE_PACK_ID)) add("Voice-pack ID is invalid.")
        if (!version.matches(VERSION)) add("Voice-pack version is invalid.")
        if (!languageTag.matches(LANGUAGE_TAG)) add("Language tag must be an explicit BCP-47-style tag.")
        if (modelFormat !in SUPPORTED_MODEL_FORMATS) add("Model format is not supported.")
        if (!modelSha256.matches(SHA256)) add("Model SHA-256 is missing or malformed.")
        if (!tokensSha256.matches(SHA256)) add("Tokens SHA-256 is missing or malformed.")
        if (!lexiconSha256.matches(SHA256)) add("Lexicon SHA-256 is missing or malformed.")
        if (licenceName.isBlank()) add("Model licence name is missing.")
        if (!isHttpsUrl(licenceUrl)) add("Model licence URL must use HTTPS.")
        if (licenceSummary.isBlank()) add("Model licence summary is missing.")
        if (datasetName.isBlank()) add("Dataset provenance is missing.")
        if (!isHttpsUrl(datasetProvenanceUrl)) add("Dataset provenance URL must use HTTPS.")
        if (datasetLicenceName.isBlank()) add("Dataset licence name is missing.")
        if (!isHttpsUrl(datasetLicenceUrl)) add("Dataset licence URL must use HTTPS.")
        if (attributionText.isNullOrBlank()) add("Required attribution text is missing.")
        if (!redistributionAllowed) add("The model or its assets are not approved for redistribution.")
        if (!commercialUseAllowed) add("Commercial-use permission has not been established.")
        if (!approvedForProduction) add("This voice pack has not been approved for production.")
    }

    fun requireProductionEligible() {
        val blockers = productionBlockers()
        require(blockers.isEmpty()) {
            "Voice pack '$id' is not eligible for production: ${blockers.joinToString(" ")}"
        }
    }

    private fun isHttpsUrl(value: String): Boolean = runCatching {
        val uri = URI(value)
        uri.scheme.equals("https", ignoreCase = true) &&
            !uri.host.isNullOrBlank() &&
            uri.userInfo == null
    }.getOrDefault(false)

    private companion object {
        val VOICE_PACK_ID = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")
        val VERSION = Regex("^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$")
        val LANGUAGE_TAG = Regex("^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
        val SHA256 = Regex("^[a-f0-9]{64}$")
        val SUPPORTED_MODEL_FORMATS = setOf("vits", "matcha", "kokoro")
    }
}
