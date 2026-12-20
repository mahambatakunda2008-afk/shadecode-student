plugins {
    id("org.jetbrains.kotlin.jvm")
    id("org.jetbrains.compose")
    id("org.jetbrains.kotlin.plugin.compose")
}
kotlin { jvmToolchain(17) }
dependencies {
    implementation(project(":shared"))
    implementation(compose.desktop.currentOs)
    implementation(compose.material3)
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
    implementation("net.java.dev.jna:jna-platform:5.16.0")
    implementation("org.json:json:20240303")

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
