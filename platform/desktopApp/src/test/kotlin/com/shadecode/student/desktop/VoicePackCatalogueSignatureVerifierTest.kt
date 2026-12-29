package com.shadecode.student.desktop

import java.security.KeyPairGenerator
import java.security.Signature
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertNull
import kotlin.test.assertNotNull
import kotlin.test.assertFailsWith

internal class VoicePackCatalogueSignatureVerifierTest {
    @Test
    fun acceptsExactPayloadSignedByTrustedEd25519Key() {
        val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val payload = """{"schema":1,"releases":[]}""".toByteArray()
        val envelope = signed("release-key-2026", payload, pair.private.encoded.let { pair.private })

        val verified = VoicePackCatalogueSignatureVerifier(
            listOf(TrustedVoiceCatalogueKey("release-key-2026", pair.public)),
        ).verify(envelope)

        assertNotNull(verified)
        assertContentEquals(payload, verified)
    }

    @Test
    fun rejectsModifiedPayloadAndUnknownKey() {
        val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val payload = """{"schema":1,"releases":[]}""".toByteArray()
        val envelope = signed("release-key", payload, pair.private)
        val verifier = VoicePackCatalogueSignatureVerifier(
            listOf(TrustedVoiceCatalogueKey("different-key", pair.public)),
        )

        assertNull(verifier.verify(envelope))
        assertNull(
            VoicePackCatalogueSignatureVerifier(listOf(TrustedVoiceCatalogueKey("release-key", pair.public)))
                .verify(SignedVoicePackCatalogueEnvelope("release-key", payload + 0x20, envelope.signature)),
        )
    }

    @Test
    fun rejectsRevokedKeyAndDuplicateTrustIdentity() {
        val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val payload = "catalogue".toByteArray()
        val envelope = signed("revoked", payload, pair.private)

        assertNull(
            VoicePackCatalogueSignatureVerifier(
                listOf(TrustedVoiceCatalogueKey("revoked", pair.public, revoked = true)),
            ).verify(envelope),
        )
        assertFailsWith<IllegalArgumentException> {
            VoicePackCatalogueSignatureVerifier(
                listOf(
                    TrustedVoiceCatalogueKey("same", pair.public),
                    TrustedVoiceCatalogueKey("same", pair.public),
                ),
            )
        }
    }

    @Test
    fun malformedTransportEnvelopeFailsClosed() {
        assertNull(VoicePackCatalogueSignatureVerifier.decodeEnvelope("bad key", "%%%", "%%"))
        assertFailsWith<IllegalArgumentException> {
            SignedVoicePackCatalogueEnvelope("valid", byteArrayOf(1), byteArrayOf(2))
        }
    }

    private fun signed(
        keyId: String,
        payload: ByteArray,
        privateKey: java.security.PrivateKey,
    ): SignedVoicePackCatalogueEnvelope {
        val signature = Signature.getInstance("Ed25519").run {
            initSign(privateKey)
            update(payload)
            sign()
        }
        return SignedVoicePackCatalogueEnvelope(keyId, payload, signature)
    }
}
