# ADR-0004: Engine bridge for Android (gomobile + JSON)

- Status: Accepted (2026-11-30)
- Covers: M1 "gomobile build"; NFR-4, NFR-5

## Context

The Go engine (`engine/`) must run on the phone (ADR-0001). gomobile can only export simple types (numbers, strings, bytes, a few struct shapes), not slices of structs or Go errors with data. Exposing each engine function directly would need many wrapper types and would break whenever a struct changes.

## Decision

- `engine/mobile` exports two functions: `Call(method, request string) string` and `Version() int`.
- Requests and responses are JSON. Money is integer paise, dates `YYYY-MM-DD`, months `YYYY-MM`.
- Every response is an envelope: `{"result": …}` or `{"error": {"code", "message", …}}`. Domain errors carry data (`shortfall`, `left`). `Call` never panics and never returns a Go error.
- Requests are decoded strictly (unknown fields fail) so a client/engine mismatch is loud.
- `ContractVersion` changes whenever a request or response shape changes; the app checks it at startup.
- Golden files in `engine/mobile/testdata/golden/` pin the contract. Go tests replay them now; the Android `engine-bridge` module will replay the same files against the AAR in M2.
- CI builds the AAR with gomobile (arm64, arm, x86_64; min SDK 26; NDK r27c; `-trimpath -s -w`) under a 20 MB budget, and uploads it as an artifact. gomobile/gobind versions are pinned through `tool` directives in `engine/go.mod`.

## Delivery to the Android build (M2.1)

- `engine/scripts/build-android-aar.sh` (or `make engine-aar`) builds the AAR and installs it as `app.payplan:payplan-engine:1.0.0` in the project-local Maven repository `android/.engine-repo/` (gitignored). A library module cannot depend on a raw `.aar` file, so a repository is the supported route; it is scoped to the `app.payplan` group only.
- The `engine-bridge` module wraps the binding: `PayPlanEngine.call(method, json)` returns `EngineResult.Ok` or `EngineResult.Err` (with `shortfall`/`left`), and `checkContract()` fails fast on a contract mismatch. Consumer R8 rules keep the JNI-called classes.
- CI builds the AAR with one composite action (`.github/actions/engine-aar`) before every Android job, and a new **Android device tests (emulator)** job replays all golden files against the real native engine on API 34 (x86_64).

## Consequences

- Plus: one stable entry point; contract tests shared by Go and Kotlin; engine structs can evolve behind the JSON shape.
- Minus: JSON encode/decode cost on each call (microseconds; far below NFR-2's 1 s) and stringly-typed method names (covered by golden tests and `unknown_method` errors).
