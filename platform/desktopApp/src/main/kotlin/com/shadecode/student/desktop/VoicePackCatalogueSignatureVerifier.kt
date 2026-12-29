package com.shadecode.student.desktop

import java.security.Signature
import java.security.PublicKey
import java.util.Base64

/**
 * A detached Ed25519 signature over the exact UTF-8 catalogue payload bytes.
 *
 * The payload is intentionally opaque here. Parsing and canonicalization belong
 * to the catalogue format layer; callers must verify these exact bytes before
 * parsing them. No JSON re-serialization is allowed between signing and verify.
 */
internal class SignedVoicePackCatalogueEnvelope(
    val keyId: String,
    payload: ByteArray,
    signature: ByteArray,
) {
    val payload: ByteArray = payload.copyOf()
    val signature: ByteArray = signature.copyOf()

    init {
        require(keyId.matches(KEY_ID)) { "Catalogue signing key ID is invalid." }
        require(this.payload.isNotEmpty() && this.payload.size <= MAX_PAYLOAD_BYTES) {
            "Signed voice catalogue payload is empty or exceeds the size limit."
        }
        require(this.signature.size == ED25519_SIGNATURE_BYTES) {
            "Ed25519 catalogue signature must be exactly 64 bytes."
        }
    }

    private companion object {
        val KEY_ID = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
        const val MAX_PAYLOAD_BYTES = 2 * 1024 * 1024
        const val ED25519_SIGNATURE_BYTES = 64
    }
}

/** A public key explicitly trusted by the application release configuration. */
internal data class TrustedVoiceCatalogueKey(
    val id: String,
    val publicKey: PublicKey,
    val revoked: Boolean = false,
) {
    init {
        require(id.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$"))) {
            "Trusted catalogue key ID is invalid."
        }
        require(publicKey.algorithm.equals("EdDSA", ignoreCase = true) ||
            publicKey.algorithm.equals("Ed25519", ignoreCase = true)) {
            "Voice catalogue trust keys must use Ed25519."
        }
    }
}

/**
 * Fail-closed signature verifier. The trust store is supplied by the app and
 * must contain public keys shipped through a separately reviewed release.
 * Private signing keys must never be included in this repository or client.
 */
internal class VoicePackCatalogueSignatureVerifier(
    trustedKeys: Collection<TrustedVoiceCatalogueKey>,
) {
    private val keys = trustedKeys.toList().also { entries ->
        require(entries.map { it.id }.distinct().size == entries.size) {
            "Voice catalogue trust store contains duplicate key IDs."
        }
    }.associateBy { it.id }

    /** Returns a defensive copy of the authenticated payload, or null on failure. */
    fun verify(envelope: SignedVoicePackCatalogueEnvelope): ByteArray? {
        val key = keys[envelope.keyId] ?: return null
        if (key.revoked) return null

        return runCatching {
            Signature.getInstance("Ed25519").run {
                initVerify(key.publicKey)
                update(envelope.payload)
                if (verify(envelope.signature)) envelope.payload.copyOf() else null
            }
        }.getOrNull()
    }

    /** Strict base64 decoder for transport envelopes. */
    companion object {
        fun decodeEnvelope(keyId: String, payloadBase64: String, signatureBase64: String) =
            runCatching {
                SignedVoicePackCatalogueEnvelope(
                    keyId = keyId,
                    payload = Base64.getDecoder().decode(payloadBase64),
                    signature = Base64.getDecoder().decode(signatureBase64),
                )
            }.getOrNull()
    }
}
