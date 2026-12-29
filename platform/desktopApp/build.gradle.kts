import java.util.Properties

plugins {
    id("org.jetbrains.kotlin.jvm")
    id("org.jetbrains.compose")
    id("org.jetbrains.kotlin.plugin.compose")
}

kotlin { jvmToolchain(17) }

val supabaseUrlProvider = providers.gradleProperty("supabaseUrl")
    .orElse(providers.environmentVariable("NEXT_PUBLIC_SUPABASE_URL"))
    .orElse("")
val supabaseAnonKeyProvider = providers.gradleProperty("supabaseAnonKey")
    .orElse(providers.environmentVariable("NEXT_PUBLIC_SUPABASE_ANON_KEY"))
    .orElse("")
val generatedSupabaseConfig = layout.buildDirectory.file(
    "generated/supabase-config/shadecode-supabase.properties",
)
val generateSupabaseConfig by tasks.registering {
    inputs.property("supabaseUrl", supabaseUrlProvider)
    inputs.property("supabaseAnonKey", supabaseAnonKeyProvider)
    outputs.file(generatedSupabaseConfig)
    doLast {
        val output = generatedSupabaseConfig.get().asFile
        output.parentFile.mkdirs()
        val properties = Properties().apply {
            setProperty("supabase.url", supabaseUrlProvider.get())
            setProperty("supabase.anonKey", supabaseAnonKeyProvider.get())
        }
        output.outputStream().use { properties.store(it, "Public Supabase client configuration") }
    }
}

sourceSets.main {
    resources.srcDir(layout.buildDirectory.dir("generated/supabase-config"))
}
tasks.processResources {
    dependsOn(generateSupabaseConfig)
}

dependencies {
    implementation(project(":shared"))
    implementation(compose.desktop.currentOs)
    implementation(compose.material3)
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
    implementation("net.java.dev.jna:jna-platform:5.16.0")
    implementation("org.json:json:20240303")
    implementation("org.apache.commons:commons-compress:1.27.1")
    implementation("commons-io:commons-io:2.18.0")

    testImplementation(kotlin("test-junit5"))
    testRuntimeOnly("org.junit.jupiter:junit-jupiter-engine:5.10.2")
}
tasks.test { useJUnitPlatform() }
compose.desktop {
    application {
        mainClass = "com.shadecode.student.desktop.MainKt"
        nativeDistributions {
            packageName = "Shadecode Student"
            packageVersion = "0.2.0"
            targetFormats(
                org.jetbrains.compose.desktop.application.dsl.TargetFormat.Msi,
                org.jetbrains.compose.desktop.application.dsl.TargetFormat.Exe,
            )
            windows {
                menuGroup = "Shadecode"
                upgradeUuid = "8d7f31e4-54f2-4d0e-a3b4-1b4c7f89d521"
            }
        }
    }
}
