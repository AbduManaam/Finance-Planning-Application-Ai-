import io.gitlab.arturbosch.detekt.Detekt
import io.gitlab.arturbosch.detekt.extensions.DetektExtension
import org.jlleitschuh.gradle.ktlint.KtlintExtension

plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.room) apply false
    alias(libs.plugins.hilt) apply false
    alias(libs.plugins.detekt) apply false
    alias(libs.plugins.ktlint) apply false
}

val detektKotlinVersion =
    libs.versions.detekt.kotlin
        .get()

subprojects {
    // Lock every resolved dependency version in <module>/gradle.lockfile so
    // builds are reproducible and OSV-Scanner can check Android libraries
    // (ADR-0002 T-13). Update with: ./gradlew resolveAndLockAll --write-locks
    // Only the classpaths that ship or run our tests are locked; AGP-internal
    // and tooling configurations change with every plugin update.
    val lockedClasspaths = Regex("(debug|release)(UnitTest)?(Compile|Runtime)Classpath")
    configurations.matching { lockedClasspaths.matches(it.name) }.configureEach {
        resolutionStrategy.activateDependencyLocking()
    }
    tasks.register("resolveAndLockAll") {
        description = "Resolves the locked classpaths so --write-locks records them."
        notCompatibleWithConfigurationCache("Resolves configurations at execution time")
        doFirst {
            require(gradle.startParameter.isWriteDependencyLocks) { "Run with --write-locks" }
        }
        doLast {
            // Resolve the dependency graph only: locking records module
            // versions, and selecting artifacts would hit AGP's internal
            // configurations that have no single artifact variant.
            configurations
                .filter { it.isCanBeResolved && lockedClasspaths.matches(it.name) }
                .forEach { it.incoming.resolutionResult.root }
        }
    }

    apply(plugin = "io.gitlab.arturbosch.detekt")
    apply(plugin = "org.jlleitschuh.gradle.ktlint")

    extensions.configure<DetektExtension> {
        buildUponDefaultConfig = true
        config.setFrom(rootProject.file("config/detekt/detekt.yml"))
    }
    tasks.withType<Detekt>().configureEach {
        exclude("**/theme/Tokens.kt") // generated from design/tokens.json
    }
    configurations.matching { it.name == "detekt" }.configureEach {
        resolutionStrategy.eachDependency {
            if (requested.group == "org.jetbrains.kotlin") useVersion(detektKotlinVersion)
        }
    }

    extensions.configure<KtlintExtension> {
        version.set("1.5.0")
        android.set(true)
        filter { exclude { it.file.path.contains("theme/Tokens.kt") } }
    }
}
