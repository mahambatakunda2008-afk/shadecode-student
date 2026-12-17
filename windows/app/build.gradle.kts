plugins {
    id("org.jetbrains.kotlin.multiplatform")
    id("org.jetbrains.compose")
    id("org.jetbrains.kotlin.plugin.compose")
}
kotlin {
    jvmToolchain(17)
    jvm()
    sourceSets {
        jvmMain.dependencies {
            implementation(project(":shared"))
            implementation(compose.desktop.currentOs)
            implementation(compose.material3)
            implementation(compose.materialIconsExtended)
            implementation("org.xerial:sqlite-jdbc:3.50.3.0")
            implementation("org.json:json:20250517")
            implementation("net.java.dev.jna:jna-platform:5.17.0")
        }
        jvmTest.dependencies { implementation(kotlin("test")) }
    }
}
compose.desktop {
    application {
        mainClass = "com.shadecode.student.desktop.MainKt"
        nativeDistributions {
            targetFormats(
                org.jetbrains.compose.desktop.application.dsl.TargetFormat.Msi,
                org.jetbrains.compose.desktop.application.dsl.TargetFormat.Exe,
            )
            packageName = "Shadecode Student"
            packageVersion = "0.1.0"
            description = "Shadecode Student, your personal academic operating system"
            vendor = "Shadecode"
            windows { menuGroup = "Shadecode"; shortcut = true; dirChooser = true }
        }
    }
}
