package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.Locale

internal data class ShadecodeSpeechPronunciationCatalog(
    val version: String,
    val entries: List<ShadecodeSpeechPronunciationEntry>,
) {
    val releaseEntries: List<ShadecodeSpeechPronunciationEntry>
        get() = entries.filter { it.releaseEligible }
}

/**
 * Strict loader for a signed-off, versioned pronunciation payload.
 *
 * The SHA-256 binds the exact UTF-8 payload bytes to the envelope. It detects
 * truncation and accidental substitution, but is not a publisher signature:
 * callers must obtain the envelope through a trusted distribution channel.
 */
internal object ShadecodeSpeechPronunciationCatalogLoader {
    const val SCHEMA_VERSION = 1
    const val MAX_ENVELOPE_BYTES = 1_500_000
    const val MAX_PAYLOAD_BYTES = 1_200_000
    const val MAX_ENTRIES = 5_000

    fun sha256Hex(value: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(Locale.ROOT, it.toInt() and 0xff) }

    fun load(envelopeText: String): ShadecodeSpeechPronunciationCatalog {
        require(envelopeText.toByteArray(Charsets.UTF_8).size in 1..MAX_ENVELOPE_BYTES) {
            "Pronunciation catalogue envelope size is invalid."
        }
        val envelope = JSONObject(envelopeText)
        requireKeys(envelope, setOf("schemaVersion", "catalogueVersion", "payloadSha256", "payload"))
        require(envelope.getInt("schemaVersion") == SCHEMA_VERSION) {
            "Unsupported pronunciation catalogue schema."
        }

        val version = envelope.getString("catalogueVersion")
        require(version.matches(Regex("[0-9]{1,4}\\.[0-9]{1,3}\\.[0-9]{1,3}"))) {
            "Catalogue version must use numeric major.minor.patch notation."
        }
        val expectedDigest = envelope.getString("payloadSha256")
        require(expectedDigest.matches(Regex("[a-f0-9]{64}"))) {
            "Catalogue payload digest is malformed."
        }
        val payload = envelope.getString("payload")
        require(payload.toByteArray(Charsets.UTF_8).size in 2..MAX_PAYLOAD_BYTES) {
            "Pronunciation catalogue payload size is invalid."
        }
        val actualDigest = sha256Hex(payload)
        require(MessageDigest.isEqual(
            expectedDigest.toByteArray(Charsets.US_ASCII),
            actualDigest.toByteArray(Charsets.US_ASCII),
        )) { "Pronunciation catalogue payload digest mismatch." }

        val array = JSONArray(payload)
        require(array.length() <= MAX_ENTRIES) { "Pronunciation catalogue has too many entries." }
        val entries = (0 until array.length()).map { index -> parseEntry(array.getJSONObject(index)) }
        require(entries.map { it.entryId }.distinct().size == entries.size) {
            "Pronunciation catalogue contains duplicate entry IDs."
        }
        require(entries.none {
            it.review == ShadecodeSpeechKnowledgeReview.APPROVED_FOR_RELEASE && !it.releaseEligible
        }) { "Release-approved entries require cleared rights and two distinct native-speaker reviewers." }

        return ShadecodeSpeechPronunciationCatalog(version, entries)
    }

    private fun parseEntry(json: JSONObject): ShadecodeSpeechPronunciationEntry {
        requireKeys(
            json,
            setOf("entryId", "writtenForm", "engineForm", "language", "regionTags", "register", "review", "provenance"),
        )
        val provenanceJson = json.optJSONObject("provenance")
        val provenance = provenanceJson?.let {
            requireKeys(it, setOf("sourceReference", "consentBasis", "rightsReview", "nativeSpeakerReviewerIds"))
            ShadecodeSpeechAnnotationProvenance(
                sourceReference = it.getString("sourceReference"),
                consentBasis = enumValue<ShadecodeSpeechConsentBasis>(it.getString("consentBasis")),
                rightsReview = enumValue<ShadecodeSpeechRightsReview>(it.getString("rightsReview")),
                nativeSpeakerReviewerIds = stringSet(it.getJSONArray("nativeSpeakerReviewerIds"), 20, 64),
            )
        }
        val writtenForm = json.getString("writtenForm")
        require(Regex("[\\\\p{L}\\\\p{M}\\\\p{N}]+").matches(writtenForm)) {
            "Pronunciation writtenForm must be exactly one Unicode word token."
        }
        return ShadecodeSpeechPronunciationEntry(
            entryId = json.getString("entryId"),
            writtenForm = writtenForm,
            engineForm = json.getString("engineForm"),
            language = enumValue(json.getString("language")),
            regionTags = stringSet(json.getJSONArray("regionTags"), 12, 48),
            register = enumValue(json.getString("register")),
            review = enumValue(json.getString("review")),
            provenance = provenance,
        )
    }

    private inline fun <reified T : Enum<T>> enumValue(value: String): T =
        try {
            enumValueOf<T>(value)
        } catch (error: IllegalArgumentException) {
            throw IllegalArgumentException("Unsupported catalogue enum value: $value", error)
        }

    private fun stringSet(array: JSONArray, maxItems: Int, maxLength: Int): Set<String> {
        require(array.length() <= maxItems) { "Catalogue list exceeds its item limit." }
        val values = (0 until array.length()).map { array.getString(it) }
        require(values.all { it.isNotBlank() && it.length <= maxLength }) {
            "Catalogue list contains an invalid string."
        }
        require(values.distinct().size == values.size) { "Catalogue list contains duplicate values." }
        return values.toSet()
    }

    private fun requireKeys(json: JSONObject, allowed: Set<String>) {
        val keys = json.keys().asSequence().toSet()
        require(keys == allowed) {
            "Catalogue object fields do not match the supported schema."
        }
    }
}
