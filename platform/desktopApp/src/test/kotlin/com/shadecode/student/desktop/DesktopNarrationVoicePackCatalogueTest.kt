package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

internal class DesktopNarrationVoicePackCatalogueTest {
    @Test
    fun emptyCatalogueDoesNotAdvertiseUnverifiedLanguages() {
        val catalogue = DesktopNarrationVoicePackCatalogue()

        assertTrue(catalogue.availableReleases().isEmpty())
        assertTrue(catalogue.blockedReleases().isEmpty())
    }

    @Test
    fun onlyProductionEligibleReleasesAreSelectable() {
        val eligible = release("en-ZW", "english-zw")
        val blocked = release("sn-ZW", "shona-zw").copy(approvedForProduction = false)
        val catalogue = DesktopNarrationVoicePackCatalogue(listOf(blocked, eligible))

        assertEquals(listOf(eligible), catalogue.availableReleases())
        assertEquals(listOf("shona-zw@1.0.0"), catalogue.blockedReleases().keys.toList())
    }

    @Test
    fun duplicateReleaseIdentityIsRejected() {
        val first = release("en-ZW", "english-zw")
        val duplicate = first.copy(datasetName = "Different dataset")

        assertFailsWith<IllegalArgumentException> {
            DesktopNarrationVoicePackCatalogue(listOf(first, duplicate))
        }
    }

    private fun release(languageTag: String, id: String) = DesktopNarrationVoicePackRelease(
        id = id,
        version = "1.0.0",
        languageTag = languageTag,
        modelFormat = "vits",
        modelSha256 = "a".repeat(64),
        tokensSha256 = "b".repeat(64),
        lexiconSha256 = "c".repeat(64),
        licenceName = "Example model licence",
        licenceUrl = "https://example.org/model-licence",
        licenceSummary = "Commercial redistribution permitted.",
        datasetName = "Example dataset",
        datasetProvenanceUrl = "https://example.org/dataset",
        datasetLicenceName = "Example dataset licence",
        datasetLicenceUrl = "https://example.org/dataset-licence",
        attributionText = "Example attribution",
        redistributionAllowed = true,
        commercialUseAllowed = true,
        approvedForProduction = true,
    )
}
