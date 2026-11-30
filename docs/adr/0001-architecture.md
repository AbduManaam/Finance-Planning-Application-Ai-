# ADR-0001: System architecture

- Status: Accepted (2026-11-30), except §5 key recovery (proposed, waiting on Q-F)
- Covers: NFR-7, NFR-8, NFR-9, NFR-12, NFR-19, NFR-21; decisions D-1…D-6, Q-B, T1–T4

## 1. Context

PayPlan must work offline, keep money data private (DPDP Act, SMS never leaves the phone), give identical numbers everywhere, and run v1 with zero paid AI. The founder's stack is Go, PostgreSQL, Redis, Docker, AWS.

## 2. Decision

```
┌──────────── Android phone (source of truth) ────────────┐        ┌──────── AWS ap-south-1 ─────────┐
│ Compose UI → ViewModel → UseCase → Repository            │  TLS   │ Go API (chi) /v1, /admin/v1      │
│ Room + SQLCipher (key wrapped by Android Keystore)       │◄──────►│ PostgreSQL 16: accounts, config, │
│ Go money engine (gomobile .aar)                          │        │   admin, audit (NO money data)   │
│ SMS parser (rules JSON from /v1/config)                  │        │ S3: E2E-encrypted backup blobs   │
│ WorkManager: backup, alerts, reminders                   │        │ Redis: rate limits, OTP, jobs    │
│ Backup: encrypt on phone (Tink AEAD) → PUT /v1/backup    │        │ v2: assistant = LLM + engine     │
└──────────────────────────────────────────────────────────┘        │     tools on phone-sent totals   │
                                                                    └──────────────────────────────────┘
```

1. **Phone is the source of truth.** All money data lives in Room + SQLCipher. All calculations (split, safe to spend, goal dates, previews, afford check) run in the engine on the phone.
2. **One engine.** `engine/` is a pure Go package (no I/O, no clock, no randomness; time passed in). It is compiled to an `.aar` with gomobile for Android and imported by the backend for the v2 assistant's tool calls. Golden fixtures are the contract.
3. **End-to-end encrypted backup, not row sync (Q-B).** The phone serialises its database, encrypts it with a random 256-bit data key (AES-256-GCM via Google Tink), and uploads one opaque blob. The server stores it in S3 with metadata only. v1 supports **one active device**; restoring on a new phone replaces the local data. Multi-device live sync is out of scope.
4. **Server holds no money data.** PostgreSQL holds users (phone as HMAC-SHA256 with a server key), devices, refresh tokens, backup metadata, config (parser rules, presets, flags), admin tables and the append-only audit log. Admin analytics come from privacy-safe events (rule chosen, screen reached), never amounts.
5. **Alerts are local.** Near-limit, salary-day, bill-due and weekly summaries are computed and scheduled on the phone (WorkManager). FCM is only for announcements and "config changed, refresh".
6. **Assistant layers.** L0 intent router + L1 engine templates on the phone (v1, free). L2 on-device model (v1.5). L3 cloud LLM via `POST /v1/assistant/ask` (v2): the phone sends a minimal totals snapshot per request; the server runs the same engine for tool calls; daily limit 3 free questions; gated by plan (D-2) through an `Entitlements` interface.
7. **Providers behind interfaces.** `OTPSender` (MSG91 in prod, fake in dev/test), `Answerer` (`TemplateAnswerer`, later `CloudLLMAnswerer`), `BlobStore` (S3, local filesystem in dev).
8. **No gRPC (T4).** One Go service with chi REST. Add gRPC only when a second internal service exists.

## 3. Platform constraints

- **TLS (T1):** TLS 1.3 everywhere the platform supports it (API 29+). On API 26–28 the platform has no TLS 1.3, so we allow TLS 1.2 with AEAD ciphers only (ECDHE + AES-GCM / ChaCha20-Poly1305) via OkHttp `ConnectionSpec.RESTRICTED_TLS`-style spec. Server: TLS 1.2 (AEAD only) + 1.3 at the load balancer. Certificate pinning on the API host with a backup pin.
- **App size (T2):** the gomobile `.aar` adds about 3–5 MB per ABI. Ship an Android App Bundle so Play delivers one ABI per device; budget checked in CI from M1 (NFR-4 < 30 MB).
- **Package name:** application ID `in.payplan.app` is set only in `android/gradle.properties`. Kotlin namespaces use `app.payplan.*` because `in` is a hard keyword in Kotlin and would force backticks in every `package` line. The namespace is never visible to users.

## 4. Consequences

- Plus: strongest privacy story (server breach exposes no money data); works fully offline; one engine = one set of numbers.
- Minus: no server-side preview endpoints; no multi-device sync in v1; admin totals depend on opt-in analytics events; restore depends on key recovery (§5).

## 5. Backup key recovery (proposed, open question Q-F)

The data key must survive phone loss without the server being able to read it.

| Option | How | Trade-off |
|---|---|---|
| A. Android Block Store | Store the wrapped data key in Block Store (Google Play services, end-to-end encrypted with the device screen lock on Android 9+ when cloud backup is on) | Seamless restore on the same Google account; not available everywhere |
| B. Recovery code | Show a 24-character code once; user saves it | Always works; users lose codes |
| C. Backup PIN | Argon2id-derived key from a user PIN | Short PINs can be brute-forced offline from the blob unless the server rate-limits key release (more complexity) |

**Proposal:** A as the default, B as the fallback shown when A is unavailable. If both are lost, the backup cannot be restored (stated in onboarding). Decide before M10.
