plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

val releaseKeystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
val releaseKeystorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
val releaseKeyAlias = System.getenv("ANDROID_KEY_ALIAS")
val releaseKeyPassword = System.getenv("ANDROID_KEY_PASSWORD")
val hasReleaseSigning = listOf(releaseKeystorePath, releaseKeystorePassword, releaseKeyAlias, releaseKeyPassword).all { !it.isNullOrBlank() }
val ciVersionCode = System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull() ?: 1
val ciVersionName = System.getenv("ANDROID_VERSION_NAME")?.takeIf { it.isNotBlank() } ?: "0.2.0"
val supabaseUrl = System.getenv("NEXT_PUBLIC_SUPABASE_URL") ?: ""
val supabaseAnonKey = System.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY") ?: ""
val firebaseApiKey = System.getenv("FIREBASE_API_KEY") ?: ""
val firebaseApplicationId = System.getenv("FIREBASE_APPLICATION_ID") ?: ""
val firebaseProjectId = System.getenv("FIREBASE_PROJECT_ID") ?: ""
val firebaseSenderId = System.getenv("FIREBASE_MESSAGING_SENDER_ID") ?: ""
fun buildConfigString(value: String) = "\"${value.replace("\\", "\\\\").replace("\"", "\\\"")}\""

tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>().configureEach {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

android {
    namespace = "com.shadecode.student"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.shadecode.student"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        minSdk = 26
        targetSdk = 36
        versionCode = ciVersionCode
        versionName = ciVersionName
        buildConfigField("String", "SUPABASE_URL", "\"${supabaseUrl.replace("\"", "\\\"")}\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", buildConfigString(supabaseAnonKey))
        buildConfigField("String", "FIREBASE_API_KEY", buildConfigString(firebaseApiKey))
        buildConfigField("String", "FIREBASE_APPLICATION_ID", buildConfigString(firebaseApplicationId))
        buildConfigField("String", "FIREBASE_PROJECT_ID", buildConfigString(firebaseProjectId))
        buildConfigField("String", "FIREBASE_MESSAGING_SENDER_ID", buildConfigString(firebaseSenderId))
        // Include 32-bit ARM for older but still supported Android devices such as itel A56.
        ndk { abiFilters += listOf("armeabi-v7a", "arm64-v8a", "x86_64") }
        externalNativeBuild {
            cmake {
                cppFlags += listOf("-std=c++17")
                arguments += listOf("-DCMAKE_BUILD_TYPE=Release")
            }
        }
    }

    // The sherpa-onnx AAR ships desktop runtime binaries as Java resources.
    // Android loads only the ABI-specific .so files under lib/<abi>, so keep
    // macOS and Windows runtimes out of Android APK/AAB packages.
    packaging {
        resources {
            excludes += "/sherpa-onnx/native/**"
        }
    }

    buildFeatures { compose = true; buildConfig = true }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }


    signingConfigs {
        if (hasReleaseSigning) {
            create("production") {
                storeFile = file(releaseKeystorePath!!)
                storePassword = releaseKeystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            // Debug receives push only when its separately registered Firebase app is configured.
            buildConfigField("String", "FIREBASE_API_KEY", buildConfigString(System.getenv("FIREBASE_DEBUG_API_KEY") ?: ""))
            buildConfigField("String", "FIREBASE_APPLICATION_ID", buildConfigString(System.getenv("FIREBASE_DEBUG_APPLICATION_ID") ?: ""))
            buildConfigField("String", "FIREBASE_PROJECT_ID", buildConfigString(System.getenv("FIREBASE_DEBUG_PROJECT_ID") ?: ""))
            buildConfigField("String", "FIREBASE_MESSAGING_SENDER_ID", buildConfigString(System.getenv("FIREBASE_DEBUG_MESSAGING_SENDER_ID") ?: ""))
        }
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (hasReleaseSigning) signingConfig = signingConfigs.getByName("production")
        }
        create("releaseApk") { initWith(getByName("release")); isMinifyEnabled = false; matchingFallbacks += listOf("release") }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation(platform("androidx.compose:compose-bom:2025.09.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3:1.4.0")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.navigation:navigation-compose:2.8.9")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.datastore:datastore-preferences:1.1.2")
    implementation("androidx.room:room-runtime:2.7.0")
    implementation("androidx.room:room-ktx:2.7.0")
    implementation("androidx.work:work-runtime-ktx:2.10.1")
    implementation("com.google.firebase:firebase-messaging:24.1.2")
    // Offline speech recognition runtime. Model weights are installed separately, never bundled in the APK.
    implementation("com.github.k2-fsa:sherpa-onnx:v2.0.1") {
        // The AAR already contains the JVM API classes; exclude the duplicate JAR.
        exclude(group = "com.github.k2-fsa.sherpa-onnx", module = "sherpa-onnx-jvm")
    }
    // BZip2/TAR reader for the official compressed Omnilingual ASR model pack.
    implementation("org.apache.commons:commons-compress:1.28.0")
    implementation("com.google.mlkit:genai-prompt:1.0.0-beta4")
    // Bundled Latin text-recognition model: image OCR runs on-device after installation.
    implementation("com.google.mlkit:text-recognition:16.0.1")
    ksp("androidx.room:room-compiler:2.7.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    androidTestImplementation("androidx.test:core:1.6.1")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation(platform("androidx.compose:compose-bom:2025.09.00"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
