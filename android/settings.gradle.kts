pluginManagement {
    plugins {
        id("org.jetbrains.kotlin.multiplatform") version "2.3.21"
    }
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        maven { url = uri("https://jitpack.io") }
    }
}

rootProject.name = "ShadecodeStudent"
include(":app", ":shared")
project(":shared").projectDir = file("../platform/shared")
