pluginManagement {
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
        // The Go money engine, built by engine/scripts/build-android-aar.sh
        // (ADR-0004). Only app.payplan artifacts may come from here.
        maven {
            url = uri("$rootDir/.engine-repo")
            content { includeGroup("app.payplan") }
        }
    }
}

rootProject.name = "PayPlan"
include(":app", ":core-ui", ":core-data", ":engine-bridge")
