package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeApiTransportTest {
    @Test
    fun signInUsesInjectedTransportAndPreservesSupabaseRequestContract() {
        var capturedUrl = ""
        var capturedMethod = ""
        var capturedHeaders = emptyMap<String, String>()
        var capturedBody: String? = null
        var capturedConnectTimeout = 0
        var capturedReadTimeout = 0

        val transport = NativeHttpTransport { url, method, headers, body, connectTimeout, readTimeout ->
            capturedUrl = url
            capturedMethod = method
            capturedHeaders = headers
            capturedBody = body
            capturedConnectTimeout = connectTimeout
            capturedReadTimeout = readTimeout
            NativeHttpResponse(
                200,
                """{"access_token":"access-1","refresh_token":"refresh-1","user":{"id":"learner-1","email":"student@example.test"}}""",
            )
        }

        val session = NativeApi(
            baseUrlOverride = "https://project.example.test/",
            anonKeyOverride = "public-anon-key",
            httpTransport = transport,
        ).signIn("student@example.test", "password-value")

        assertEquals("https://project.example.test/auth/v1/token?grant_type=password", capturedUrl)
        assertEquals("POST", capturedMethod)
        assertEquals("public-anon-key", capturedHeaders["apikey"])
        assertEquals("Bearer public-anon-key", capturedHeaders["Authorization"])
        assertTrue(capturedHeaders["Content-Type"]!!.contains("application/json"))
        assertTrue(capturedBody!!.contains("\"email\":\"student@example.test\""))
        assertTrue(capturedBody!!.contains("\"password\":\"password-value\""))
        assertEquals(10_000, capturedConnectTimeout)
        assertEquals(10_000, capturedReadTimeout)
        assertEquals("learner-1", session.userId)
        assertEquals("access-1", session.accessToken)
        assertEquals("refresh-1", session.refreshToken)
    }

    @Test
    fun nonSuccessResponsesKeepTheServerErrorMessage() {
        val transport = NativeHttpTransport { _, _, _, _, _, _ ->
            NativeHttpResponse(401, """{"message":"JWT expired"}""")
        }
        val api = NativeApi(
            baseUrlOverride = "https://project.example.test",
            anonKeyOverride = "public-anon-key",
            httpTransport = transport,
        )

        try {
            api.signIn("student@example.test", "wrong-password")
            throw AssertionError("Expected an HTTP authentication error.")
        } catch (error: IllegalStateException) {
            assertEquals("JWT expired", error.message)
        }
    }
}
