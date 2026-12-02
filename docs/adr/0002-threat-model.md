# ADR-0002: Threat model (v1)

- Status: Accepted (2026-11-30); review before M6 (SMS), M10 (backend, backup, admin) and v2 (cloud AI)
- Method: STRIDE per asset and trust boundary. Standards: OWASP MASVS/MASTG, OWASP API Security Top 10, DPDP Act 2023.

## 1. Assets

| Asset | Where | Sensitivity |
|---|---|---|
| Money data (incomes, costs, goals, transactions, plan) | Phone (SQLCipher); backup blob (encrypted) | High |
| SMS content | Phone memory only, during parsing | High (never stored or sent) |
| Phone number | Server as HMAC-SHA256; MSG91 at send time | High (PII) |
| Session tokens | Phone (EncryptedSharedPreferences / Keystore); server stores hashes | High |
| Backup data key | Phone Keystore; recovery path (ADR-0001 §5) | Critical |
| Parser rules, presets, prompts, flags | Server config, signed delivery | Medium (integrity matters) |
| Admin accounts and audit log | Server | High |

## 2. Trust boundaries

```
[SMS inbox] → (B1) → [PayPlan app] → (B2 TLS) → [Go API] → (B3) → [Postgres / S3 / Redis]
                         ↑ (B4) device holder                ↑ (B5) admin web (2FA, IP allow-list)
                                                             → (B6) MSG91, FCM, LLM (v2)
```

## 3. Threats and mitigations

| # | STRIDE | Threat | Mitigation | Milestone |
|---|---|---|---|---|
| T-1 | Spoofing | Fake "credited" SMS from an unknown sender adds fake income | Sender allow-list; credits never enter the plan without the user's choice (FR-28, FR-30) | M6 |
| T-2 | Info disclosure | SMS text leaks via logs, crash reports, analytics, backup | Parser works on in-memory text; only amount/merchant/date/last4/hash persisted; log scrubbing; lint rule bans logging transaction fields; no SMS-format sharing (Q-C) | M6 |
| T-3 | Info disclosure | Lost or unlocked phone exposes finances | SQLCipher with Keystore-wrapped key; optional app lock (biometric or the phone's PIN/pattern/password, M2.3c; relocks after 1 minute in the background); `FLAG_SECURE` on every screen while the app lock is on (hidden in recent apps, no screenshots); onboarding suggests the lock (M3); `allowBackup=false` / data-extraction rules exclude DB | M2 |
| T-4 | Spoofing | OTP brute force or SMS pumping (toll fraud) | 5 wrong tries → 15 min lock per number; Redis rate limits per number, IP and device; OTP 6 digits, 5 min TTL, single use; Play Integrity on `/auth/otp`. The app mirrors the lock in its encrypted database for an immediate answer (M2.3b); only the server's lock is a security boundary, because the phone's clock can be changed | M2, M10 |
| T-5 | Spoofing | Stolen refresh token reused | 15-min access JWT; rotating refresh with family revocation on reuse; tokens bound to device ID; force logout from admin | M10 |
| T-6 | Info disclosure | Server breach reveals money data | Server holds none; backup is E2E-encrypted (Tink AEAD); phone numbers are HMAC with a key in AWS Secrets Manager | M10 |
| T-7 | Tampering | Malicious parser-rule update (admin compromise or MITM) | Rules versioned, signed server-side, verified in the app; TLS + pinning; Content role only; audit log; staged rollout via flags | M10 |
| T-8 | Elevation | Admin reads a user's money data | No such endpoint exists (contract test asserts it); role check on every route; 2FA, IP allow-list, 30-min sessions | M10 |
| T-9 | Repudiation | Admin action denied | Append-only audit log (who, what, when, IP), no UPDATE/DELETE grants on the table | M10 |
| T-10 | Tampering | Clock changed on the phone to game cycles | Use server time when online; flag records with odd dates (spec §6A) | M7 |
| T-11 | Info disclosure | Prompt injection / data leak via cloud AI | Phone sends totals only; tools are read-only except proposals that need a user tap; outputs validated against the engine; no merchant history in prompts | v2 |
| T-12 | DoS / cost | AI cost blow-up | Daily per-user limit (3 free), monthly budget hard limit, cache, fall back to templates (NFR-20) | v2 |
| T-13 | Tampering | Supply-chain compromise (deps, CI actions) | Dependabot, govulncheck, npm audit, OSV-Scanner, Grype, gitleaks; scanner binaries pinned and checksum-verified; every GitHub Action pinned to a commit SHA (version in a comment for Dependabot); least-privilege `GITHUB_TOKEN`; Gradle dependency locking (`gradle.lockfile`) so builds are reproducible and OSV-Scanner covers Android libraries | M0 |
| T-14 | Info disclosure | Overlay/accessibility abuse reading screens (v2 bubble) | Bubble off by default; no money detail rendered in the overlay beyond the answer | v2 |
| T-15 | Info disclosure | Data kept after deletion | Delete wipes phone DB, server account, backup blob; audit keeps no money data; 30-day SLA (NFR-13) | M9/M10 |

## 4. Residual risks

- A rooted device defeats Keystore protections; we detect with Play Integrity on the server side but do not block local use.
- If the user loses both recovery paths (ADR-0001 §5), the backup is unrecoverable by design.
- Bank SMS formats change without notice; unknown formats go to Unsorted (NFR-6).
