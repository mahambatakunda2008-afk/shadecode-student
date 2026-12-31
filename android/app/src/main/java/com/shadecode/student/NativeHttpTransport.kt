package com.shadecode.student

import java.net.HttpURLConnection
import java.net.URL

internal data class NativeHttpResponse(
    val statusCode: Int,
    val body: String,
)

internal fun interface NativeHttpTransport {
    fun execute(
        url: String,
        method: String,
        headers: Map<String, String>,
        body: String?,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
    ): NativeHttpResponse
}

internal object UrlConnectionNativeHttpTransport : NativeHttpTransport {
    override fun execute(
        url: String,
        method: String,
        headers: Map<String, String>,
        body: String?,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
    ): NativeHttpResponse {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            headers.forEach { (name, value) -> setRequestProperty(name, value) }
        }
        try {
            if (body != null) {
                connection.doOutput = true
                connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val responseBody = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            return NativeHttpResponse(status, responseBody)
        } finally {
            connection.disconnect()
        }
    }
}
