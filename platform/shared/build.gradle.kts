plugins { id("org.jetbrains.kotlin.multiplatform") }
kotlin {
    jvmToolchain(17)
    jvm()
    sourceSets {
        commonMain.dependencies { }
        commonTest.dependencies { implementation(kotlin("test")) }
    }
}
