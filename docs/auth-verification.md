# Authentication delivery verification — 2026-12-09

Implemented on `feat/FR-1-google-otp-auth`. No commit, push, deployment, provider
provisioning, normal-database migration or paid SMS send was performed.

## Verified

- Backend `go vet ./...`: passed.
- Backend `go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.15.0 run --config ../.golangci.yml ./...`: 0 issues.
- `python scripts/test_auth.py --postgres-bin 'C:\Program Files\PostgreSQL\18\bin'`: passed. Runs `go test -count=1 ./...` against a new, password-protected temporary cluster and removes it after stopping it. No existing database is used.
- Tests cover OTP expiry/single-use/locks/resend, device binding, nonce replay/expiry,
  signed Google tokens and wrong signatures/audiences/issuers, MSG91 request
  parameters and error redaction, provider identity separation, refresh rotation,
  family revocation on reuse, concurrent rotation, expiry, logout, and HTTP flows.
- Backend `go run golang.org/x/vuln/cmd/govulncheck@latest ./...`: no vulnerabilities found.
- Android dependency graph resolution succeeded; `android/app/gradle.lockfile`
  records Credential Manager and Google ID libraries. The engine POM was copied
  exactly from the existing build script into the ignored local Maven directory
  for **metadata resolution only**; no placeholder AAR was created or used.
- English and Malayalam string XML parsed successfully.
- `git diff --check`: passed.

## Android static checks

The installed JDK is 23, while detekt 1.23.8 supports JVM targets only through 22.
A local ignored Gradle init script set detekt's JVM target to the project's Java
17 target. Use JDK 17 in normal development/CI. A direct `ktlintCheck` found and
prompted correction of release-source formatting that a cached format task missed.
Final outcomes: `:app:ktlintCheck`, `:core-data:ktlintCheck`, `:app:detekt` and
`:core-data:detekt` passed. The last core-data rerun completed with `BUILD
SUCCESSFUL`; app checks passed in the preceding run and no app source changed
afterward. These are formatting/static checks, not APK compilation or device tests.

The direct check also caught an indentation error introduced during the session
file recovery fix; it was corrected and the affected checks reran successfully.
Keep formatting and checking sequential to avoid Gradle running them concurrently.

## Not verified / environment failures

- Android unit tests, Android Lint, APK compilation, R8, emulator/device/UI tests:
  build attempt stopped with `SDK location not found`. The real engine AAR is also
  absent. Added Android tests are source-only until the SDK/NDK/AAR are available.
- Backend `go test -race ./...`: attempted but the installed MinGW compiler rejects
  `-pthread` and lacks required Windows symbols. Ordinary concurrent database tests
  passed; this does not substitute for the race detector.
- Live Google account picker/server exchange, MSG91 delivery, consent settings,
  release signing fingerprints and production networking: no provider setup yet.
- Google/phone account linking, admin authentication, backup implementation and
  billing implementation are not included. Signing in grants no paid entitlement.
- Play Integrity, operational abuse/retention/deletion controls and production
  certificate-pinning rollout remain release gates described in ADR-0006.

Earlier socket-based tests failed under the sandbox; the authorised disposable
suite reran successfully outside it. An earlier automatic approval-review usage
limit blocked a rerun; the final backend rerun succeeded after the user resumed.
The installed golangci-lint was too old for Go 1.27.4; the current tool built with
that toolchain passed. No successful live-provider or APK test is claimed.

## Changed files

- `.env.example`
- `CHANGELOG.md`
- `CLAUDE.md`
- `android/app/build.gradle.kts`
- `android/app/gradle.lockfile`
- `android/app/src/androidTest/kotlin/app/payplan/app/ui/login/LoginScreenTest.kt`
- `android/app/src/debug/kotlin/app/payplan/app/di/AuthModule.kt`
- `android/app/src/main/AndroidManifest.xml`
- `android/app/src/main/kotlin/app/payplan/app/AppViewModel.kt`
- `android/app/src/main/kotlin/app/payplan/app/di/AppModule.kt`
- `android/app/src/main/kotlin/app/payplan/app/ui/PayPlanApp.kt`
- `android/app/src/main/kotlin/app/payplan/app/ui/login/GoogleSignIn.kt`
- `android/app/src/main/kotlin/app/payplan/app/ui/login/LoginScreen.kt`
- `android/app/src/main/kotlin/app/payplan/app/ui/login/LoginViewModel.kt`
- `android/app/src/main/kotlin/app/payplan/app/ui/settings/SettingsScreen.kt`
- `android/app/src/main/res/values-ml/strings.xml`
- `android/app/src/main/res/values/strings.xml`
- `android/app/src/preview/kotlin/app/payplan/app/di/AuthModule.kt`
- `android/app/src/release/kotlin/app/payplan/app/di/AuthModule.kt`
- `android/app/src/test/kotlin/app/payplan/app/AppViewModelTest.kt`
- `android/app/src/test/kotlin/app/payplan/app/ui/login/LoginViewModelTest.kt`
- `android/core-data/src/androidTest/kotlin/app/payplan/core/data/SecureSessionStoreTest.kt`
- `android/core-data/src/main/kotlin/app/payplan/core/data/auth/AuthApi.kt`
- `android/core-data/src/main/kotlin/app/payplan/core/data/auth/AuthRepository.kt`
- `android/core-data/src/main/kotlin/app/payplan/core/data/auth/LocalAuthStores.kt`
- `android/core-data/src/main/kotlin/app/payplan/core/data/auth/Login.kt`
- `android/core-data/src/main/kotlin/app/payplan/core/data/auth/SecureSessionStore.kt`
- `android/core-data/src/test/kotlin/app/payplan/core/data/auth/LoginTest.kt`
- `android/gradle/libs.versions.toml`
- `backend/cmd/api/main.go`
- `backend/go.mod`
- `backend/go.sum`
- `backend/internal/auth/auth_test.go`
- `backend/internal/auth/ephemeral.go`
- `backend/internal/auth/handler.go`
- `backend/internal/auth/providers.go`
- `backend/internal/auth/providers_test.go`
- `backend/internal/auth/schema.sql`
- `backend/internal/auth/store.go`
- `backend/internal/auth/store_integration_test.go`
- `backend/internal/auth/tokens.go`
- `backend/internal/httpapi/router.go`
- `backend/scripts/test_auth.py`
- `docs/adr/0006-optional-google-auth.md`
- `docs/app-spec.md`
- `docs/auth-setup.md`
- `docs/auth-verification.md`
- `docs/journal.md`
- `docs/srs.md`
- `docs/traceability.md`
