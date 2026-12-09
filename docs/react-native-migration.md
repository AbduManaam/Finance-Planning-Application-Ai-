# React Native migration plan

Decision: [ADR-0007](adr/0007-react-native-app.md) (2026-12-09). Community CLI, New Architecture, Hermes, TypeScript. Target: reach the Kotlin app's feature level, then continue v1 milestones in `mobile/`.

Estimated launch with this plan: about April 2027 (was 25 Feb 2027). Re-estimate at the end of phase 2.

## What carries over unchanged

Go engine and its golden files, gomobile AAR build (`make engine-aar`), Go backend (OTP, Google sign-in, sessions), admin web, design tokens (a `tokens.ts` output is added in phase 3), docs, SRS and ADR-0003 rounding rules.

## Phases

| Phase | Scope | Acceptance | Estimate |
|---|---|---|---|
| 1. Shell + engine (this PR) | Community CLI app in `mobile/`, `PayPlanEngine` TurboModule over the AAR, envelope decoder, contract check, golden decode tests, CI job | `npm test`, `tsc`, ESLint, Prettier green; CI builds debug and release (R8) APKs; app shows "Money engine ready" on a phone | 1 to 2 days |
| 2. Secure storage | SQLCipher database (op-sqlite or a native module), Keystore-wrapped key ported from ADR-0005 (crash-safe key file, loud key loss), schema + migrations + migration tests, device golden replay through JS | Encrypted file has no SQLite header; key-loss test; migration tests; all 17 goldens replay on an emulator through the TurboModule | 1 to 1.5 weeks |
| 3. App frame | React Navigation, theme from `design/tokens.json`, i18next with English + Malayalam (all strings in resource files), language screen, app lock (BiometricPrompt module + policy port) | Screens render in both languages; lock policy tests ported | 1 week |
| 4. Onboarding + plan screens | About you, income, fixed costs, goals, rules + custom editor, home, settings; ViewModel logic ported to tested TypeScript hooks/stores; SMS-capture native design note | Every Kotlin ViewModel test has a Jest equivalent; Arjun fixtures visible end to end | 2 to 3 weeks |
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
