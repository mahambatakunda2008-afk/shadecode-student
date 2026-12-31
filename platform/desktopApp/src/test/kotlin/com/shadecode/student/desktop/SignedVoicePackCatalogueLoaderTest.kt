package com.shadecode.student.desktop

import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyPairGenerator
import java.security.Signature
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

internal class SignedVoicePackCatalogueLoaderTest {
    @Test
    fun verifiesBeforeParsingAndReturnsOnlyEligibleReleases() {
        val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val eligible = releaseJson("english-zw", "en-ZW", true)
        val blocked = releaseJson("shona-zw", "sn-ZW", false)
        val payload = JSONObject()
            .put("schemaVersion", 2)
            .put("releases", JSONArray().put(eligible).put(blocked))
            .toString().toByteArray(Charsets.UTF_8)
        val loader = SignedVoicePackCatalogueLoader(
            VoicePackCatalogueSignatureVerifier(listOf(TrustedVoiceCatalogueKey("test-key", pair.public))),
        )

        val catalogue = loader.load(envelope(payload, pair.private))

        assertEquals(listOf("english-zw"), catalogue.availableReleases().map { it.id })
        val runtimeProfile = catalogue.availableReleases().single().toRuntimeVoicePack()
        assertEquals("model.onnx", runtimeProfile?.modelFileName)
        assertEquals(22_050, runtimeProfile?.sampleRateHz)
        assertEquals(0, runtimeProfile?.speakerId)
        assertEquals(listOf("shona-zw@1.0.0"), catalogue.blockedReleases().keys.toList())
    }

    @Test
    fun rejectsTamperingUnknownFieldsAndUnsupportedSchema() {
        val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val payload = JSONObject().put("schemaVersion", 2).put("releases", JSONArray()).toString().toByteArray()
        val loader = SignedVoicePackCatalogueLoader(
            VoicePackCatalogueSignatureVerifier(listOf(TrustedVoiceCatalogueKey("test-key", pair.public))),
        )
        val validEnvelope = envelope(payload, pair.private)
        val tampered = JSONObject(String(validEnvelope, Charsets.UTF_8))
            .put("payloadBase64", Base64.getEncoder().encodeToString(payload + 0x20))
            .toString().toByteArray()
        assertFailsWith<SecurityException> { loader.load(tampered) }

        val unsupported = JSONObject().put("schemaVersion", 99).put("releases", JSONArray()).toString().toByteArray()
        assertFailsWith<IllegalArgumentException> { loader.load(envelope(unsupported, pair.private)) }

        val extraField = JSONObject().put("schemaVersion", 2).put("releases", JSONArray()).put("extra", true)
            .toString().toByteArray()
        assertFailsWith<IllegalArgumentException> { loader.load(envelope(extraField, pair.private)) }
    }

    @Test
    fun rejectsMissingOrUnsafeRuntimeProfileMetadata() {
        val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val loader = SignedVoicePackCatalogueLoader(
            VoicePackCatalogueSignatureVerifier(listOf(TrustedVoiceCatalogueKey("test-key", pair.public))),
        )
        val missingProfile = releaseJson("english-zw", "en-ZW", true).apply {
            remove("runtimeProfile")
        }
        val missingPayload = JSONObject().put("schemaVersion", 2).put("releases", JSONArray().put(missingProfile))
            .toString().toByteArray()
        assertFailsWith<IllegalArgumentException> { loader.load(envelope(missingPayload, pair.private)) }

        val unsafeProfile = releaseJson("english-zw", "en-ZW", true).apply {
            getJSONObject("runtimeProfile").put("modelFileName", "../outside.onnx")
        }
        val unsafePayload = JSONObject().put("schemaVersion", 2).put("releases", JSONArray().put(unsafeProfile))
            .toString().toByteArray()
        assertFailsWith<IllegalArgumentException> { loader.load(envelope(unsafePayload, pair.private)) }
    }

    @Test
    fun rejectsMalformedUtf8AndOversizedEnvelope() {
        val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val loader = SignedVoicePackCatalogueLoader(
            VoicePackCatalogueSignatureVerifier(listOf(TrustedVoiceCatalogueKey("test-key", pair.public))),
        )
        assertFailsWith<Exception> { loader.load(byteArrayOf(0xC3.toByte(), 0x28)) }
        assertFailsWith<IllegalArgumentException> { loader.load(ByteArray(3 * 1024 * 1024 + 1)) }
    }

    private fun envelope(payload: ByteArray, privateKey: java.security.PrivateKey): ByteArray {
        val signature = Signature.getInstance("Ed25519").run {
            initSign(privateKey)
            update(payload)
            sign()
        }
        return JSONObject()
            .put("keyId", "test-key")
            .put("payloadBase64", Base64.getEncoder().encodeToString(payload))
            .put("signatureBase64", Base64.getEncoder().encodeToString(signature))
            .toString().toByteArray(Charsets.UTF_8)
    }

    private fun releaseJson(id: String, language: String, approved: Boolean) = JSONObject()
        .put("id", id)
        .put("version", "1.0.0")
        .put("languageTag", language)
        .put("modelFormat", "vits")
        .put("modelSha256", "a".repeat(64))
        .put("tokensSha256", "b".repeat(64))
        .put("lexiconSha256", "c".repeat(64))
        .put("modelUrl", "https://assets.example.org/model.onnx")
        .put("modelSizeBytes", 1234)
        .put("tokensUrl", "https://assets.example.org/tokens.txt")
        .put("tokensSizeBytes", 234)
        .put("lexiconUrl", "https://assets.example.org/lexicon.txt")
        .put("lexiconSizeBytes", 345)
        .put("licenceName", "Example model licence")
        .put("licenceUrl", "https://example.org/model-licence")
        .put("licenceSummary", "Commercial redistribution permitted.")
        .put("datasetName", "Example speech dataset")
        .put("datasetProvenanceUrl", "https://example.org/dataset")
        .put("datasetLicenceName", "Example dataset licence")
        .put("datasetLicenceUrl", "https://example.org/dataset-licence")
        .put("attributionText", "Example attribution")
        .put("redistributionAllowed", true)
        .put("commercialUseAllowed", true)
        .put("approvedForProduction", approved)
        .put("runtimeProfile", JSONObject()
            .put("modelFileName", "model.onnx")
            .put("tokensFileName", "tokens.txt")
            .put("lexiconFileName", "lexicon.txt")
            .put("sampleRateHz", 22050)
            .put("speakerId", 0))
}