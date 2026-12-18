package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class ShadecodeSpeechPronunciationCatalogTest {
    private fun entry(
        id: String = "shona-mwana",
        review: String = "APPROVED_FOR_RELEASE",
        reviewers: JSONArray = JSONArray().put("reviewer-a").put("reviewer-b"),
    ) = JSONObject()
        .put("entryId", id)
        .put("writtenForm", "mwana")
        .put("engineForm", "mwaana")
        .put("language", "SHONA")
        .put("regionTags", JSONArray())
        .put("register", "UNKNOWN")
        .put("review", review)
        .put(
            "provenance",
            JSONObject()
                .put("sourceReference", "fixture-reviewed-text")
                .put("consentBasis", "TEXT_ONLY")
                .put("rightsReview", "CLEARED")
                .put("nativeSpeakerReviewerIds", reviewers),
        )

    private fun envelope(
        payload: String,
        schemaVersion: Int = 1,
        digest: String = ShadecodeSpeechPronunciationCatalogLoader.sha256Hex(payload),
    ) = JSONObject()
        .put("schemaVersion", schemaVersion)
        .put("catalogueVersion", "1.0.0")
        .put("payloadSha256", digest)
        .put("payload", payload)
        .toString()

    @Test
    fun loadsVersionedPayloadAndExposesOnlyReleaseEligibleEntries() {
        val payload = JSONArray()
            .put(entry())
            .put(entry(id = "draft-word", review = "UNREVIEWED", reviewers = JSONArray()))
            .toString()

        val catalogue = ShadecodeSpeechPronunciationCatalogLoader.load(envelope(payload))

        assertEquals("1.0.0", catalogue.version)
        assertEquals(2, catalogue.entries.size)
        assertEquals(listOf("shona-mwana"), catalogue.releaseEntries.map { it.entryId })
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsPayloadDigestMismatch() {
        val payload = JSONArray().put(entry()).toString()
        ShadecodeSpeechPronunciationCatalogLoader.load(
            envelope(payload, digest = "0".repeat(64)),
        )
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsUnsupportedSchemaVersion() {
        val payload = JSONArray().put(entry()).toString()
        ShadecodeSpeechPronunciationCatalogLoader.load(
            envelope(payload, schemaVersion = 2),
        )
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsReleaseApprovedEntryWithoutTwoDistinctReviewers() {
        val payload = JSONArray()
            .put(entry(reviewers = JSONArray().put("same").put("SAME")))
            .toString()
        ShadecodeSpeechPronunciationCatalogLoader.load(envelope(payload))
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsDuplicateEntryIds() {
        val payload = JSONArray()
            .put(entry())
            .put(entry())
            .toString()
        ShadecodeSpeechPronunciationCatalogLoader.load(envelope(payload))
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsUnknownFieldsInsteadOfSilentlyIgnoringThem() {
        val malformed = entry().put("unreviewedShortcut", true)
        val payload = JSONArray().put(malformed).toString()
        ShadecodeSpeechPronunciationCatalogLoader.load(envelope(payload))
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsMultiwordWrittenForm() {
        val malformed = entry().put("writtenForm", "mwana wangu")
        val payload = JSONArray().put(malformed).toString()
        ShadecodeSpeechPronunciationCatalogLoader.load(envelope(payload))
    }

    @Test
    fun validatesStandardSemanticVersionAndKnownSha256Vector() {
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            ShadecodeSpeechPronunciationCatalogLoader.sha256Hex("abc"),
        )
        val payload = JSONArray().put(entry()).toString()
        val catalogue = ShadecodeSpeechPronunciationCatalogLoader.load(envelope(payload))
        assertEquals("1.0.0", catalogue.version)
    }
}
