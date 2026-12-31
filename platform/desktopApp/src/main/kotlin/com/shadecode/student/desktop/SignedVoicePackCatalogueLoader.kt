package com.shadecode.student.desktop

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.util.Base64

/** Parses a signed transport envelope, authenticates its exact payload, then validates catalogue JSON. */
internal class SignedVoicePackCatalogueLoader(
    private val signatureVerifier: VoicePackCatalogueSignatureVerifier,
) {
    fun load(envelopeBytes: ByteArray): DesktopNarrationVoicePackCatalogue {
        require(envelopeBytes.isNotEmpty() && envelopeBytes.size <= MAX_ENVELOPE_BYTES) {
            "Voice catalogue envelope is empty or exceeds the size limit."
        }
        val envelopeJson = parseJsonObject(decodeUtf8(envelopeBytes), "envelope")
        requireExactKeys(envelopeJson, setOf("keyId", "payloadBase64", "signatureBase64"), "envelope")
        val envelope = VoicePackCatalogueSignatureVerifier.decodeEnvelope(
            keyId = envelopeJson.getString("keyId"),
            payloadBase64 = envelopeJson.getString("payloadBase64"),
            signatureBase64 = envelopeJson.getString("signatureBase64"),
        ) ?: throw IllegalArgumentException("Voice catalogue signature envelope is malformed.")
        val authenticatedPayload = signatureVerifier.verify(envelope)
            ?: throw SecurityException("Voice catalogue signature is invalid or its key is not trusted.")
        val payload = parseJsonObject(decodeUtf8(authenticatedPayload), "signed catalogue")
        requireExactKeys(payload, setOf("schemaVersion", "releases"), "signed catalogue")
        require(payload.getInt("schemaVersion") == SCHEMA_VERSION) {
            "Unsupported voice catalogue schema version."
        }
        val releasesJson = payload.getJSONArray("releases")
        require(releasesJson.length() <= MAX_RELEASES) { "Voice catalogue contains too many releases." }
        val releases = (0 until releasesJson.length()).map { index ->
            parseRelease(releasesJson.getJSONObject(index))
        }
        return DesktopNarrationVoicePackCatalogue(releases)
    }

    private fun parseRelease(json: JSONObject): DesktopNarrationVoicePackRelease {
        requireExactKeys(
            json,
            setOf(
                "id", "version", "languageTag", "modelFormat", "modelSha256", "tokensSha256",
                "lexiconSha256", "modelUrl", "modelSizeBytes", "tokensUrl", "tokensSizeBytes", "lexiconUrl", "lexiconSizeBytes", "licenceName", "licenceUrl", "licenceSummary", "datasetName",
                "datasetProvenanceUrl", "datasetLicenceName", "datasetLicenceUrl", "attributionText",
                "redistributionAllowed", "commercialUseAllowed", "approvedForProduction", "runtimeProfile",
            ),
            "release record",
        )
        return DesktopNarrationVoicePackRelease(
            id = json.getString("id"),
            version = json.getString("version"),
            languageTag = json.getString("languageTag"),
            modelFormat = json.getString("modelFormat"),
            modelSha256 = json.getString("modelSha256"),
            tokensSha256 = json.getString("tokensSha256"),
            lexiconSha256 = json.getString("lexiconSha256"),
            modelUrl = json.getString("modelUrl"),
            modelSizeBytes = json.getLong("modelSizeBytes"),
            tokensUrl = json.getString("tokensUrl"),
            tokensSizeBytes = json.getLong("tokensSizeBytes"),
            lexiconUrl = json.getString("lexiconUrl"),
            lexiconSizeBytes = json.getLong("lexiconSizeBytes"),
            licenceName = json.getString("licenceName"),
            licenceUrl = json.getString("licenceUrl"),
            licenceSummary = json.getString("licenceSummary"),
            datasetName = json.getString("datasetName"),
            datasetProvenanceUrl = json.getString("datasetProvenanceUrl"),
            datasetLicenceName = json.getString("datasetLicenceName"),
            datasetLicenceUrl = json.getString("datasetLicenceUrl"),
            attributionText = if (json.isNull("attributionText")) null else json.getString("attributionText"),
            redistributionAllowed = json.getBoolean("redistributionAllowed"),
            commercialUseAllowed = json.getBoolean("commercialUseAllowed"),
            approvedForProduction = json.getBoolean("approvedForProduction"),
            runtimeProfile = parseRuntimeProfile(json.getJSONObject("runtimeProfile")),
        )
    }

    private fun parseRuntimeProfile(json: JSONObject): DesktopNarrationVoicePackRuntimeProfile {
        requireExactKeys(json, setOf("modelFileName", "tokensFileName", "lexiconFileName", "sampleRateHz", "speakerId"), "runtime profile")
        return DesktopNarrationVoicePackRuntimeProfile(
            modelFileName = json.getString("modelFileName"),
            tokensFileName = json.getString("tokensFileName"),
            lexiconFileName = json.getString("lexiconFileName"),
            sampleRateHz = json.getInt("sampleRateHz"),
            speakerId = json.getInt("speakerId"),
        )
    }

    private fun parseJsonObject(source: String, label: String): JSONObject {
        val tokener = JSONTokener(source)
        val value = tokener.nextValue()
        require(value is JSONObject && tokener.nextClean() == '\u0000') {
            "Voice catalogue $label must contain exactly one JSON object."
        }
        return value
    }

    private fun requireExactKeys(json: JSONObject, expected: Set<String>, label: String) {
        val actual = json.keys().asSequence().toSet()
        require(actual == expected) {
            "Voice catalogue $label has missing or unsupported fields."
        }
    }

    private fun decodeUtf8(bytes: ByteArray): String =
        StandardCharsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(bytes)).toString()

    private companion object {
        const val SCHEMA_VERSION = 2
        const val MAX_ENVELOPE_BYTES = 3 * 1024 * 1024
        const val MAX_RELEASES = 200
    }
}