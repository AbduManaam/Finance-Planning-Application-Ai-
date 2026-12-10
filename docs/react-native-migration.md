# React Native migration plan

Decision: [ADR-0007](adr/0007-react-native-app.md) (2026-12-09). Community CLI, New Architecture, Hermes, TypeScript. Target: reach the Kotlin app's feature level, then continue v1 milestones in `mobile/`.

Estimated launch with this plan: about April 2027 (was 25 Feb 2027). Re-estimate at the end of phase 2.

## What carries over unchanged

Go engine and its golden files, gomobile AAR build (`make engine-aar`), Go backend (OTP, Google sign-in, sessions), admin web, design tokens (a `tokens.ts` output is added in phase 3), docs, SRS and ADR-0003 rounding rules.

## Phases

| Phase | Scope | Acceptance | Estimate |
|---|---|---|---|
| 1. Shell + engine (this PR) | Community CLI app in `mobile/`, `PayPlanEngine` TurboModule over the AAR, envelope decoder, contract check, golden decode tests, CI job | `npm test`, `tsc`, ESLint, Prettier green; CI builds debug and release (R8) APKs; app shows "Money engine ready" on a phone | 1 to 2 days |
| 2. Secure storage (done 2026-12-09) | `android/core-data` reused unchanged as `mobile/android/core-data` (Room + SQLCipher + Keystore key, migrations 1 to 5); `PayPlanStore` TurboModule (profile, incomes, fixed costs, goals, plan versions) with change events; TypeScript `src/store` API | 12 JVM tests for the store bridge, 8 Jest store tests, core-data unit tests, and the core-data device tests (encrypted file, key loss, migrations, repositories) in the new "Mobile device tests" CI job. The engine replay through the TurboModule on a device moves to phase 3 with the first screens. | 1 day |
| 3. App frame (done 2026-12-10) | Folder structure and import rules (ADR-0008); app lock native module and hook (BiometricPrompt + policy port); theme from `design/tokens.json`, typed English + Malayalam string files (`src/i18n`, no i18next) and the language screen (MVP screens work); React Navigation 7 native stack with the plan screens in a nested stack; lock screen over the whole app | Screens render in both languages; lock policy tests ported; app tests cover resume and the lock | 1 week |
| 4. Onboarding + plan screens (in progress: screens from the MVP work, Settings done 2026-12-10; parity in `docs/rn-test-parity.md`) | About you, income, fixed costs, goals, rules + custom editor, home, settings; ViewModel logic ported to tested TypeScript hooks/stores; SMS-capture native design note | Every Kotlin ViewModel test has a Jest equivalent; Arjun fixtures visible end to end | 2 to 3 weeks |
| 5. Auth + parity switch | OTP + Google sign-in against the existing backend, session tokens in Keystore-backed storage; remove `android/`, move CI fully to `mobile/` | Login works against a local backend; Kotlin app deleted in one PR | 3 to 4 days |
| 6. Continue v1 | M5 onward (home widget, SMS parser as Kotlin native module, goals, rollover, backup, billing) in `mobile/` | Per milestone, as in the SRS | as planned |

## Rules for the migration

- No money number changes. Engine changes still need founder approval of expected results first.
- JavaScript never computes money; it formats engine output only.
- Every screen string lives in the strings resources from phase 3 on.
- Each phase is its own branch and PR, with a journal and CHANGELOG entry.

## How to run (Windows, local)

1. Install Node 22+, JDK 17, Android Studio (SDK 36/37, NDK 27), and Go + gomobile.
2. Build the engine AAR once: `make engine-aar` (or `engine/scripts/build-android-aar.sh` in Git Bash). It installs into `android/.engine-repo`, which `mobile/android` reads.
3. `cd mobile && npm install`
4. Start an emulator, then `npm run android` (Metro starts automatically).
5. Checks: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`.
