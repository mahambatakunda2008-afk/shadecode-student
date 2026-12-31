package com.shadecode.student.desktop

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.nio.file.Files
import java.security.KeyPairGenerator
import java.security.Signature
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

internal class VoicePackCatalogueSourceTest {
    @Test
    fun refreshAuthenticatesBeforeAtomicCacheAndCachedLoadReverifies() {
        val fixture = signedEmptyCatalogue()
        val cache = Files.createTempDirectory("voice-catalogue-cache").resolve("catalogue.json")
        val connection = FakeConnection(URL("https://catalogue.example.org/voices.json"), 200, fixture.envelope)
        val source = VoicePackCatalogueSource(
            URI("https://catalogue.example.org/voices.json"),
            fixture.loader,
            cache,
        ) { connection }

        assertTrue(source.refresh().availableReleases().isEmpty())
        assertTrue(Files.exists(cache))
        assertTrue(connection.disconnected)
        assertTrue(Files.list(cache.parent).use { stream -> stream.noneMatch { it.fileName.toString().endsWith(".tmp") } })
        assertNotNull(source.loadCached())

        Files.write(cache, fixture.envelope + 0x20)
        assertFailsWith<Exception> { source.loadCached() }
    }

    @Test
    fun invalidSignatureIsNeverCached() {
        val fixture = signedEmptyCatalogue()
        val tampered = JSONObject(String(fixture.envelope, Charsets.UTF_8))
            .put("signatureBase64", Base64.getEncoder().encodeToString(ByteArray(64)))
            .toString().toByteArray()
        val cache = Files.createTempDirectory("voice-catalogue-invalid").resolve("catalogue.json")
        val source = VoicePackCatalogueSource(
            URI("https://catalogue.example.org/voices.json"),
            fixture.loader,
            cache,
        ) { FakeConnection(it, 200, tampered) }

        assertFailsWith<SecurityException> { source.refresh() }
        assertFalse(Files.exists(cache))
    }

    @Test
    fun rejectsRedirectAndNonHttpsEndpoint() {
        val fixture = signedEmptyCatalogue()
        val cache = Files.createTempDirectory("voice-catalogue-redirect").resolve("catalogue.json")
        val source = VoicePackCatalogueSource(
            URI("https://catalogue.example.org/voices.json"),
            fixture.loader,
            cache,
        ) { FakeConnection(it, 302, fixture.envelope) }

        assertFailsWith<IllegalArgumentException> { source.refresh() }
        assertFalse(Files.exists(cache))
        assertFailsWith<IllegalArgumentException> {
            VoicePackCatalogueSource(URI("http://catalogue.example.org/voices.json"), fixture.loader, cache)
        }
        assertFailsWith<IllegalArgumentException> {
            VoicePackCatalogueSource(URI("https://user:pass@catalogue.example.org/voices.json"), fixture.loader, cache)
        }
    }

    @Test
    fun rejectsOversizedDeclaredAndStreamingResponses() {
        val fixture = signedEmptyCatalogue()
        val cache = Files.createTempDirectory("voice-catalogue-large").resolve("catalogue.json")
        val declaredLarge = FakeConnection(URL("https://catalogue.example.org/voices.json"), 200, fixture.envelope)
            .apply { contentLength = 3L * 1024 * 1024 + 1 }
        val source = VoicePackCatalogueSource(
            URI("https://catalogue.example.org/voices.json"),
            fixture.loader,
            cache,
        ) { declaredLarge }
        assertFailsWith<IllegalArgumentException> { source.refresh() }
        assertFalse(Files.exists(cache))

        val streamedLarge = ByteArray(3 * 1024 * 1024 + 1)
        val streamingSource = VoicePackCatalogueSource(
            URI("https://catalogue.example.org/voices.json"),
            fixture.loader,
            cache,
        ) { FakeConnection(it, 200, streamedLarge).apply { contentLength = -1L } }
        assertFailsWith<IllegalArgumentException> { streamingSource.refresh() }
        assertFalse(Files.exists(cache))
    }

    @Test
    fun missingEndpointFailsClosedAndSymlinkCacheIsRejected() {
        val fixture = signedEmptyCatalogue()
        val cacheDirectory = Files.createTempDirectory("voice-catalogue-link")
        val cache = cacheDirectory.resolve("catalogue.json")
        val noEndpoint = VoicePackCatalogueSource(null, fixture.loader, cache)
        assertFailsWith<IllegalStateException> { noEndpoint.refresh() }

        val outside = Files.createTempFile("voice-catalogue-outside", ".json")
        Files.createSymbolicLink(cache, outside)
        assertFailsWith<IllegalArgumentException> { noEndpoint.loadCached() }
        assertTrue(Files.exists(outside))
    }

    private data class Fixture(
        val loader: SignedVoicePackCatalogueLoader,
        val envelope: ByteArray,
    )

    private fun signedEmptyCatalogue(): Fixture {
        val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
        val payload = JSONObject()
            .put("schemaVersion", 1)
            .put("releases", JSONArray())
            .toString().toByteArray(Charsets.UTF_8)
        val signature = Signature.getInstance("Ed25519").run {
            initSign(pair.private)
            update(payload)
            sign()
        }
        val envelope = JSONObject()
            .put("keyId", "test-key")
            .put("payloadBase64", Base64.getEncoder().encodeToString(payload))
            .put("signatureBase64", Base64.getEncoder().encodeToString(signature))
            .toString().toByteArray(Charsets.UTF_8)
        return Fixture(
            SignedVoicePackCatalogueLoader(
                VoicePackCatalogueSignatureVerifier(listOf(TrustedVoiceCatalogueKey("test-key", pair.public))),
            ),
            envelope,
        )
    }

    private class FakeConnection(
        url: URL,
        private val status: Int,
        private val body: ByteArray,
    ) : HttpURLConnection(url) {
        var disconnected = false
        var contentLength: Long = body.size.toLong()

        override fun connect() = Unit
        override fun disconnect() { disconnected = true }
        override fun usingProxy(): Boolean = false
        override fun getResponseCode(): Int = status
        override fun getInputStream(): InputStream = ByteArrayInputStream(body)
        override fun getHeaderField(name: String?): String? =
            if (name.equals("Content-Length", ignoreCase = true)) contentLength.toString() else null
    }
}
