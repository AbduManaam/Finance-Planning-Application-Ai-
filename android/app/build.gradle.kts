plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

android {
    namespace = "app.payplan.app"
    // Compose 1.13 (BOM 2026.11.01) needs Android API 37.1 (a minor SDK level).
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }

    defaultConfig {
        fun publicSetting(name: String): String {
            val value =
                providers
                    .gradleProperty(name)
                    .orElse(providers.environmentVariable(name))
                    .orElse("")
                    .get()
            return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""
        }
        buildConfigField("String", "PAYPLAN_API_URL", publicSetting("PAYPLAN_API_URL"))
        buildConfigField("String", "PAYPLAN_GOOGLE_CLIENT_ID", publicSetting("PAYPLAN_GOOGLE_CLIENT_ID"))
        // Set only in gradle.properties (D-1).
        applicationId = providers.gradleProperty("payplan.applicationId").get()
        minSdk = 26
        targetSdk = 36
        versionCode = providers.gradleProperty("payplan.versionCode").get().toInt()
        versionName = providers.gradleProperty("payplan.versionName").get()
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    androidResources {
        // Builds the per-app language list (Android 13+) from values-* folders.
        generateLocaleConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
        // For trying the app on a phone at real speed: release optimisations (R8, not
        // debuggable), signed with the debug key and using the real login service (src/preview).
        // A debug build is far slower and misleads about smoothness. Never distributed:
        // the debug key cannot publish to Play.
        create("preview") {
            initWith(getByName("release"))
            signingConfig = signingConfigs.getByName("debug")
            matchingFallbacks += listOf("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        // Public API URL and Google web-client ID; credentials are never embedded.
        buildConfig = true
    }
    lint {
        abortOnError = true
        checkReleaseBuilds = true
        disable += setOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable", "OldTargetApi")
    }
}

dependencies {
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)
    implementation(project(":core-ui"))
    implementation(project(":core-data"))
    implementation(project(":engine-bridge"))
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.process)
    implementation(libs.androidx.biometric)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.hilt.navigation.compose)
    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)
    implementation(libs.kotlinx.coroutines.android)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui.graphics)
    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)

    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.ext.junit)
    debugImplementation(libs.compose.ui.test.manifest)
}
