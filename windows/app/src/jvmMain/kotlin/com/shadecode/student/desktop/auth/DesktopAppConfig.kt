package com.shadecode.student.desktop.auth

import java.nio.file.Files
import java.nio.file.Path
import java.util.Properties

/**
 * Public client configuration for the native desktop app.
 *
 * Environment variables take precedence. The optional properties file contains
 * only the Supabase URL and public anon key, never a service-role credential.
 */
data class DesktopAppConfig(val supabaseUrl: String, val supabaseAnonKey: String) {
    val isConfigured: Boolean
        get() = supabaseUrl.startsWith("https://") && supabaseAnonKey.isNotBlank()

    fun save(path: Path) {
        require(supabaseUrl.startsWith("https://")) { "Enter a valid HTTPS Supabase project URL." }
        require(supabaseAnonKey.isNotBlank()) { "Enter the Supabase public anon key." }
        Files.createDirectories(path.parent)
        val properties = Properties().apply {
            setProperty("supabase.url", supabaseUrl.trim().trimEnd('/'))
            setProperty("supabase.anonKey", supabaseAnonKey.trim())
        }
        Files.newOutputStream(path).use { properties.store(it, "Shadecode Student public client configuration") }
    }

    companion object {
        fun load(path: Path): DesktopAppConfig {
            val properties = Properties()
            if (Files.isRegularFile(path)) Files.newInputStream(path).use(properties::load)
            return DesktopAppConfig(
                supabaseUrl = System.getenv("NEXT_PUBLIC_SUPABASE_URL")
                    ?.takeIf { it.isNotBlank() } ?: properties.getProperty("supabase.url", ""),
                supabaseAnonKey = System.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
                    ?.takeIf { it.isNotBlank() } ?: properties.getProperty("supabase.anonKey", ""),
            )
        }
    }
}
