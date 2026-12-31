package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

internal class DesktopNarrationVoicePackReleaseTest {
    @Test
    fun productionApprovalRequiresBothRuntimeIndependentLicenceGates() {
        val release = validRelease(approvedForProduction = false, commercialUseAllowed = false)
        val blockers = release.productionBlockers()

        assertContains(blockers.joinToString(" "), "Commercial-use permission")
        assertContains(blockers.joinToString(" "), "not been approved for production")
        assertFailsWith<IllegalArgumentException> { release.requireProductionEligible() }
    }

    @Test
    fun completeAuditableReleasePassesPolicyValidation() {
        val release = validRelease()
        assertEquals(emptyList(), release.productionBlockers())
        release.requireProductionEligible()
    }

    @Test
    fun rejectsNonHttpsProvenanceAndMalformedChecksums() {
        val release = validRelease().copy(
            modelSha256 = "not-a-hash",
            lexiconSha256 = "bad-lexicon-hash",
            datasetProvenanceUrl = "http://example.org/dataset",
        )
        val blockers = release.productionBlockers().joinToString(" ")
        assertContains(blockers, "Model SHA-256")
        assertContains(blockers, "Lexicon SHA-256")
        assertContains(blockers, "must use HTTPS")
    }

    private fun validRelease(
        approvedForProduction: Boolean = true,
        commercialUseAllowed: Boolean = true,
    ) = DesktopNarrationVoicePackRelease(
        id = "example-en",
        version = "1.0.0",
        languageTag = "en-ZW",
        modelFormat = "vits",
        modelSha256 = "a".repeat(64),
        tokensSha256 = "b".repeat(64),
        lexiconSha256 = "c".repeat(64),
        modelUrl = "https://assets.example.org/model.onnx",
        modelSizeBytes = 1024,
        tokensUrl = "https://assets.example.org/tokens.txt",
        tokensSizeBytes = 128,
        lexiconUrl = "https://assets.example.org/lexicon.txt",
        lexiconSizeBytes = 256,
        licenceName = "Example model licence",
        licenceUrl = "https://example.org/model-licence",
        licenceSummary = "Explicitly permits commercial redistribution.",
        datasetName = "Example speech corpus",
        datasetProvenanceUrl = "https://example.org/dataset",
        datasetLicenceName = "Example dataset licence",
        datasetLicenceUrl = "https://example.org/dataset-licence",
        attributionText = "Example attribution",
        redistributionAllowed = true,
        commercialUseAllowed = commercialUseAllowed,
        approvedForProduction = approvedForProduction,
    )
}
