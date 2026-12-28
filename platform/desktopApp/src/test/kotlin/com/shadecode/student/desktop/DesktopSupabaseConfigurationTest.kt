package com.shadecode.student.desktop

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DesktopSupabaseConfigurationTest {
    @Test
    fun packagedPublicConfigurationIsUsedWhenRuntimeEnvironmentIsEmpty() {
        val config = DesktopSupabaseConfiguration.load(
            environment = emptyMap(),
            packaged = mapOf(
                "supabase.url" to "https://project.supabase.co",
                "supabase.anonKey" to "public-anon-key",
            ),
        )

        assertEquals("https://project.supabase.co", config.url)
        assertEquals("public-anon-key", config.anonKey)
    }

    @Test
    fun runtimePublicConfigurationOverridesPackagedValues() {
        val config = DesktopSupabaseConfiguration.load(
            environment = mapOf(
                "NEXT_PUBLIC_SUPABASE_URL" to "https://dev-project.supabase.co",
                "NEXT_PUBLIC_SUPABASE_ANON_KEY" to "dev-public-key",
            ),
            packaged = mapOf(
                "supabase.url" to "https://release-project.supabase.co",
                "supabase.anonKey" to "release-public-key",
            ),
        )

        assertEquals("https://dev-project.supabase.co", config.url)
        assertEquals("dev-public-key", config.anonKey)
    }

    @Test
    fun blankRuntimeValuesDoNotMaskPackagedConfiguration() {
        val config = DesktopSupabaseConfiguration.load(
            environment = mapOf(
                "NEXT_PUBLIC_SUPABASE_URL" to " ",
                "NEXT_PUBLIC_SUPABASE_ANON_KEY" to "",
            ),
            packaged = mapOf(
                "supabase.url" to "https://project.supabase.co",
                "supabase.anonKey" to "public-anon-key",
            ),
        )

        assertEquals("https://project.supabase.co", config.url)
        assertEquals("public-anon-key", config.anonKey)
    }

    @Test
    fun serviceRoleKeyIsNotReadAsClientConfiguration() {
        val config = DesktopSupabaseConfiguration.load(
            environment = mapOf("SUPABASE_SERVICE_ROLE_KEY" to "must-never-be-used"),
            packaged = emptyMap(),
        )

        assertTrue(config.url.isEmpty())
        assertTrue(config.anonKey.isEmpty())
    }
}
