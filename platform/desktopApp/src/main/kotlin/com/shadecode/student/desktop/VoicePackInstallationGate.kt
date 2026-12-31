package com.shadecode.student.desktop

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.URI
import java.nio.file.Path

internal data class VoicePackInstallationEligibility(
    val allowed: Boolean,
    val release: DesktopNarrationVoicePackRelease? = null,
    val blockers: List<String> = emptyList(),
)

/**
 * The only intended application entry point for voice-pack installation.
 *
 * Every attempt fetches and verifies a fresh signed catalogue. It deliberately
 * does not fall back to cache for installation authorization. The low-level
 * installer is invoked only after catalogue membership, production policy and
 * exact-release local review status have all passed.
 */
internal class VoicePackInstallationGate(
    private val catalogueProvider: VoicePackCatalogueProvider,
    private val reviewStore: VoicePackLicenceReviewStore,
    private val installManager: VoicePackInstallManager,
) {
    fun checkEligibility(packId: String, packVersion: String): VoicePackInstallationEligibility {
        val catalogue = try {
            catalogueProvider.refresh()
        } catch (failure: Exception) {
            return VoicePackInstallationEligibility(
                allowed = false,
                blockers = listOf("A fresh signed voice catalogue could not be verified: ${failure.message ?: "unknown error"}"),
            )
        }
        val release = catalogue.availableReleases().singleOrNull {
            it.id == packId && it.version == packVersion
        } ?: return VoicePackInstallationEligibility(
            allowed = false,
            blockers = listOf("This exact release is absent from the fresh signed catalogue or is not production-eligible."),
        )
        val review = try {
            reviewStore.read(release)
        } catch (failure: Exception) {
            return VoicePackInstallationEligibility(
                allowed = false,
                blockers = listOf("The local licence-review record is invalid: ${failure.message ?: "unknown error"}"),
            )
        }
        if (review == null ||
            review.status != VoicePackLicenceReviewRecord.Status.ACKNOWLEDGED ||
            !review.modelLicenceAcknowledged ||
            !review.datasetLicenceAcknowledged
        ) {
            return VoicePackInstallationEligibility(
                allowed = false,
                release = release,
                blockers = listOf("Both model and dataset licence reviews must be acknowledged for this exact release."),
            )
        }
        return VoicePackInstallationEligibility(allowed = true, release = release)
    }

    suspend fun remove(packId: String, packVersion: String): Boolean = withContext(Dispatchers.IO) {
        // Removal is limited to an exact release in a fresh, authenticated
        // catalogue. A stale UI card or caller-provided release cannot authorize it.
        val catalogue = catalogueProvider.refresh()
        val release = catalogue.availableReleases().singleOrNull {
            it.id == packId && it.version == packVersion
        } ?: throw IllegalArgumentException(
            "This exact release is no longer present in the fresh signed catalogue.",
        )
        installManager.remove(release)
    }

    suspend fun install(packId: String, packVersion: String): Path = withContext(Dispatchers.IO) {
        // Re-fetch and re-check immediately before any asset request. No cached
        // catalogue or caller-supplied URL can authorize an installation.
        val eligibility = checkEligibility(packId, packVersion)
        require(eligibility.allowed) {
            eligibility.blockers.joinToString(" ")
        }
        val release = checkNotNull(eligibility.release)
        installManager.install(
            release = release,
            assetLocations = mapOf(
                VoicePackAsset.MODEL to URI(release.modelUrl),
                VoicePackAsset.TOKENS to URI(release.tokensUrl),
                VoicePackAsset.LEXICON to URI(release.lexiconUrl),
            ),
            licenceAccepted = true,
        )
    }
}
