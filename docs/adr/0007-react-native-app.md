# ADR-0007: Move the Android app to React Native (Community CLI)

- Status: Accepted (2026-12-09, founder decision)
- Supersedes: the Kotlin + Compose UI choice in ADR-0001 §2 for the phone app. ADR-0003, ADR-0004 and ADR-0005 still hold; this ADR says how they carry over.
- Plan and phases: [docs/react-native-migration.md](../react-native-migration.md)

## Context

The founder chose to rebuild the phone app in React Native before launch, knowing it costs about 4 to 6 weeks to reach today's Kotlin feature level and moves launch from 25 Feb 2027 to about April 2027 (assessment, 2026-12-09). PayPlan stays Android only (CLAUDE.md); iOS is possible later because the engine already builds for iOS with gomobile.

## Decision

- **Framework:** bare React Native with the Community CLI (no Expo), New Architecture (TurboModules, Fabric), Hermes, TypeScript strict. The app lives in `mobile/`. Lint, format and tests: ESLint (`@react-native`), Prettier, `tsc --noEmit`, Jest.
- **Identity:** application ID `in.payplan.app` from `mobile/android/gradle.properties`, so the React Native build replaces the Kotlin app on Google Play. Debug builds add the suffix `.rn` so both apps install side by side while the migration runs. Kotlin/Java packages use `app.payplan.mobile`.
- **Money engine:** unchanged Go engine and gomobile AAR (ADR-0004). A Kotlin TurboModule `PayPlanEngine` exposes `call(method, request): Promise<string>` and `contractVersion(): number`. `call` is async so a slow engine call never blocks the JS thread. `src/engine` decodes the envelope and checks the contract at startup, mirroring the Kotlin `engine-bridge`.
- **Money in JavaScript:** paise travel as JS numbers. Every integer up to `Number.MAX_SAFE_INTEGER` (about ₹90 lakh crore in paise) is exact, far above any personal amount. JavaScript never does arithmetic on money; all numbers come from the engine (CLAUDE.md). The decoder rejects any engine number that is not a safe integer, so a precision loss is an error, never a wrong amount.
- **Storage (phase 2):** `android/core-data` (Room on SQLCipher, Keystore-wrapped key, migrations 1 to 5, ADR-0005) is carried over unchanged as `mobile/android/core-data`. Same database file, key file and Keystore alias, so when the React Native build replaces the Kotlin app on Google Play it opens the existing data. A Kotlin TurboModule `PayPlanStore` exposes it to JavaScript with the engine's pattern: `call(method, json)` returns a JSON envelope (`key_unavailable`, `storage`, `bad_request`, `unknown_method`), plus an `onChanged` event per area (profile, inputs, plan) from Room's invalidation tracker, so writes by future native code (SMS receiver, workers) also reach the screens. Requests are decoded strictly: a fraction where paise are expected is rejected. Versions: Kotlin 2.2 (React Native's), KSP 2.2.0-2.0.2, Room 2.7.2, coroutines 1.10.2, SQLCipher 4.21.0. `android/core-data` is frozen from now on; changes go to the `mobile/` copy.
- **Native stays native:** work that must run with the app closed or needs Android security APIs is written in Kotlin as native modules: background bank-SMS capture (FR-27/FR-78), the Keystore-wrapped database key (ADR-0005), WorkManager jobs, and Play Billing verification hooks. JavaScript owns screens and state only.
- **Backups and network:** the manifest keeps Android backup and device transfer off and uses a strict network security config (system CAs only, no cleartext). Debug builds alone allow cleartext to `localhost` and `10.0.2.2` for the Metro bundler.
- **Coexistence:** the Kotlin app in `android/` stays buildable until the React Native app reaches parity (phase 5 in the plan); then `android/` is removed in one PR and CI moves fully to `mobile/`.

## Consequences

- Plus: one JavaScript UI layer with a large library ecosystem; a later iOS app reuses the screens and the engine.
- Minus: launch moves to about April 2027; native modules add a second language boundary; the Kotlin tests (44 files) are rebuilt as Jest and device tests; Room migration tests must be redone for the new storage layer (phase 2).
- Risk: background SMS capture writes to the database while the JS app may be closed, so the database must be opened by native code with one owner and shared safely with JavaScript (phase 4 design).
