# PayPlan — Codex Development Handover
**Snapshot:** 20 December 2026 | **Current stage:** Phase 1, backend foundation | **Next task:** B04.1 (Redis connectivity)

## 1. Read this first
This handover summarizes the developer's Antigravity reports through B03.3 and current product decisions. It is not an independent audit of the latest local working tree. The Windows project is `C:\Dev\PayPlan`; GitHub remote: `https://github.com/AbduManaam/Finance-Planning-Application-Ai-.git`. Use the current local work, including uncommitted/untracked source, as the implementation baseline; do not reset it to GitHub. Last reported branch: `feat/task-10-refine-home-navigation`; B01.1 compared HEAD `2ee0871` with then-current origin/main `d03f474` in backend/auth/admin scope. These refs can be stale. Verify actual HEAD/status and relevant differences with origin/main before starting; if remote access fails, report it, don't invent a comparison.

Read repository instructions (AGENTS.md if present, CLAUDE.md), then the following local design documents as needed. They were authored during B01 and should be checked against this handover and actual code:
- `docs/backend/01-audit.md`: initial backend inventory
- `docs/backend/02-architecture.md`: modular monolith design
- `docs/backend/03-database.md`: database schema
- `docs/backend/04-api-authentication.md` and `openapi.v1.yaml` in the same directory: API/auth contracts
- `docs/backend/05-security-caching.md`: cache/security design (see correction below)
- `docs/backend/06-implementation-checklist.md`: dependency-ordered implementation plan
- Relevant `docs/srs.md`, ADRs 0001/0002, privacy policy and journal only when affected.

Precedence: latest explicit owner decisions > verified current source and updated design > older SRS/handbook/marketing materials. Record discrepancies; do not blindly implement stale requirements. The original project handbook, overview and project plan predate most of the current work; their progress figures and phone-OTP design are obsolete. Mobile bug fixes and redesign are handled separately; protect those changes.

## 2. Product scope and non-negotiable constraints
PayPlan is an offline-first Android personal finance planner, India/Kerala first, English and Malayalam (Hindi later). It plans income before spending: income minus fixed costs, allocation rules, daily safe-to-spend, goals and ledger, salary variations, SMS/voice/manual spend entry, re-planning, month-end review, assistant, insights and forecasting.
- No account required for everyday local planning. Account needed for server-backed services such as cloud backup/restore and paid plans.
- Money engine and personal financial records stay on device; Go engine builds into an Android AAR. Encrypted local Room/SQLCipher; app lock with PIN/biometric. Never send raw SMS or plaintext money records to the server. Administrators cannot read individual financial data. Future server backups contain only end-to-end encrypted payloads and minimal metadata.
- No holding or moving money; Scan & Pay hands off to the user's UPI/bank app. Never bypass bank authorization or count cancelled/unconfirmed transactions as paid. No investment/tax/legal advice; Invest is a bucket label. User approves plan changes; no silent reallocation.
- Preserve existing golden/property/regression tests and actual source business rules; do not infer current calculations from dated examples in product PDFs. Preserve integer-paise arithmetic and on-device operation.
- No customer phone number authentication, SMS OTP, MSG91, phone HMAC or auto-OTP. Bank transaction SMS parsing is distinct and must remain. Admin TOTP is separate and can remain in future admin security scope.
- Real email/password and Google Sign-In are required; no mock credentials or preview-only flows in production.

## 3. Latest reported implementation status (not independently rerun)

### Mobile stabilization (Tasks 00–12A)
Earlier tasks addressed budget transparency, goal progress/allocation/ledger, available-money persistence, current-cycle calculations, cross-feature consistency, bucket tracking, dashboard/navigation and APK validation. Task 12 fixed API-26 compatibility in ScanPayments.kt, regenerated design tokens (Windows CRLF drift), added Room V18→V19 and V1→V19 migration coverage, cleaned old OneDrive build caches and rebuilt Go AAR + preview APK. Last full Task 12 report: 404/404 Jest tests, 118/118 Android unit tests, Go vet/unit/fuzz, core-data lint and preview lint passed; standard formatting had CRLF-only failures. Task 12A later reported engine/backend race tests passing in Linux Docker. The physical Xiaomi phone had preview package `in.payplan.app.preview`, versionName 0.5.0 / versionCode 4, database V16; latest preview V19 with matching signing certificate. V16→V19 test was added and compiled. Device installation was blocked by Xiaomi Install via USB restriction; no final on-device migration/upgrade PASS received in this chat. CSV export is NOT a restorable encrypted database backup; forward migration may prevent rollback. Do not uninstall, clear data, or assume Task 12 fully closed.
Last reported APK: `mobile/android/app/build/outputs/apk/preview/app-preview.apk` (built 18 Dec 2026); verify freshness before reuse. Do not build another APK for backend-only work. Scan & Pay bank handoff rejection, improved Malayalam/English/Manglish voice recognition, colour theory/accessibility redesign and other mobile features are separate workstreams; actual status must be verified, not presumed fixed.

### Backend
| Task | Reported state | Evidence |
|---|---|---|
| B01.1–B01.5 | Done (design) | Audit, architecture, schema, API/OpenAPI, caching/security and checklist documents |
| B02.1 | Done | Chi, explicit dependency wiring, clock and identity module boundary, /v1 mount, healthz preserved; 9 tests passed |
| B02.2 | Done | Typed dev/test/prod config, env validation, secret redaction, .env.example; vet/test/build passed |
| B03.1 | Done as evidenced by later B03.3 live suite | pgx/v5 + pgxpool, verified TLS in production, liveness/readiness, graceful pool lifecycle |
| B03.2 | Implemented as evidenced by B03.3 | Embedded migrations, migrate up/status, readiness gate; separate full B03.2 report not supplied |
| B03.3 | Done, reported GO | Live PostgreSQL 16, all Go packages passed with no skips/failures, seven identity schema integration suites passed |
| B04 onward | Pending unless latest local code proves otherwise | Next: Redis connection and lifecycle |

Backend is not yet production ready, and authentication endpoints have not been implemented as of B03.3. Do not claim whole backend or whole app complete.

## 4. B03.3 exact handoff
- New `backend/migrations/0001_identity.sql`; checksum reported `dabec159d6545e4e4f6f078bdde00fd68db6e22acd6540ce6cc26da7979deb25`.
- New `backend/internal/platform/postgres/identity_schema_integration_test.go`; updated `backend/cmd/api/main_integration_test.go`. Live tests checked fresh/idempotent schema, uniqueness/constraints, OAuth-only credential isolation, multiple devices and immutable session lifetime, token lineage, account deletion/cascades, audit grants, rollback and concurrent writes.
- Local test PostgreSQL 16-alpine container `payplan_b03_test` reported at 127.0.0.1:15432. Native Windows PostgreSQL 18 previously occupied 5432; do not stop or modify it. Inspect actual Docker state and use isolated test ports/volumes. Credentials via environment only, never paste them into output.
- CLI `migrate up` and `migrate status` passed; /readyz 503 before migration and 200 after. /healthz remains a liveness endpoint.
- Nine tables: users, user_credentials, oauth_identities, email_action_tokens, devices, user_sessions, refresh_tokens, deletion_requests, security_audit_logs. Four initial audit partitions, Dec 2026–Mar 2027. Runtime `payplan_api_role` NOLOGIN, audit SELECT/INSERT only; separate migrator role. Production login-role membership and actual privileges still need provisioning/test. Audit partition maintenance before expiry remains pending.
- Normalized unique email; OAuth provider/sub unique; hashes only; session expiry immutable and no more than 15 days; refresh expiry bounded to session; parent tokens same session. Application checks remain to be developed (including device/user ownership and transactional revocation).
- Never edit an already-applied migration casually; use a new ordered migration for necessary corrections and verify history/checksums.
- Reported no commits or pushes during B03.3; verify current working tree.

## 5. Approved backend direction
Go modular monolith with Clean Architecture principles; existing chi/v5, JSON slog, manual injection in cmd/api, pgx/v5, PostgreSQL 16, Redis 7, Docker Compose, REST /v1. Keep architecture simple; future modules identity, entitlements, encrypted backup, configdist, admin. No premature microservices or empty scaffolding for unrelated future modules. Server /healthz, /readyz, timeouts, graceful shutdown, typed config, verified TLS in production, sanitized errors and least privilege. Existing Android Credential Manager native module and RN bridge should be reused; old simulated OTP gateway and discarded ID token/session must be replaced at Android integration stage.

### Identity/auth policies (owner-approved requirements + recommended design recorded during B01)
- Email/password registration, verified email before authenticated server session; email verification and password reset links, no customer OTP.
- Argon2id, unique salt, PHC format. Design baseline m=64 MiB, t=3, p=2, 16-byte salt, 32-byte hash; benchmark with bounded concurrency rather than blindly increasing cost.
- Google OIDC: verify actual Google ID token backend-side, issuer/audience/signature/expiry and nonce/replay protections as appropriate; use provider/sub, never email alone to silently link accounts. Explicit existing-account reauthentication/linking. Configure real preview and production credentials at B08/B11. No provider secrets inside APK.
- Access JWT EdDSA/Ed25519, kid/key rotation, 15 minutes max, exp capped at session expiration, no financial data/PII in token.
- Opaque random refresh tokens stored as hashes, rotate atomically with locked session row and reuse detection; maximum family/session lifetime 15 days from initial login, not renewed on rotation. Independent concurrent device sessions, per-device and all-device revocation; password reset revokes all. Mobile single-flight refresh; handle lost response without unsafe retry bypass; secure Android Keystore-backed token storage isolated from Room data.
- Email tokens single-use, hashed; design TTL verify 24h/reset 20m. Uniform unauthenticated responses where required to avoid account enumeration. /v1/auth/register, login, google, verify-email, resend-verification, forgot-password, reset-password, refresh, logout, logout-all, sessions; /v1/account/profile, link-google, delete account. Follow current OpenAPI contract; revise only deliberately.
- Redis is optional for cache performance, not authoritative identity state. **Important correction to B01.5:** do not use its proposed 60-second positive session cache as sole authority for access. Confirm current session/user state in PostgreSQL on protected requests; negative revocation hints may short-circuit rejection; if DB cannot confirm authorization, fail closed. Test failed invalidation, simultaneous instances, eviction, restart/outage, blocked/deleted users and expired/revoked sessions. No raw passwords/tokens, encryption keys, financial data or raw email/IP in Redis key names. Use bounded timeouts, namespaced TTL keys, rate limiting and privacy-safe logging. Production abuse controls must not silently fail open.

## 6. Remaining backend plan (one focused subtask per prompt)
B04 Redis:
- B04.1: go-redis/v9 client, config, TLS validation, Ping/lifecycle, /readyz integration, actual Redis 7 tests.
- B04.2: cache helper, TTL/key conventions, invalidation, error/fallback semantics; revise B01.5 positive cache safety; no authorization-positive cache. Cache only currently needed data, defer future module-specific caches.
- B04.3: atomic distributed rate limiter and abuse/cooldown primitives, concurrency/expiry/outage tests, production fail-closed policy and bounded fallback where explicitly designed.
B05: common middleware, trusted proxy handling, size/time limits, JSON validation, standardized errors, request IDs, sanitized logs/CORS as applicable.
B06: identity repository/service, Argon2id + registration/password verification, verified-email gate; test duplicate/racing signups, generic errors, input/resource limits. Do not claim usable login until B07/B09 integration.
B07: JWT Ed25519 + keys, refresh/session transactions, protected-route middleware, expiry/reuse/revocation and multi-device tests; wire safe audit maintenance by agreed stage.
B08: real Google ID token verification + ownership-proven linking; test valid/invalid/replayed tokens and actual provider credentials at integration.
B09: email verification/resend and password recovery, provider selection/configuration, delivery tests, hashed single-use tokens, reset revocation.
B10: session listing/revocation/logout-all, account/profile deletion, cleanup, audit privacy, verified ownership and service retention boundaries.
B11: Android API client and real email/password + Google UX; replace legacy OTP stubs, secure token lifecycle, preserve offline use and existing local data; verify preview vs production signing/config.
B12: backend security/integration/race/performance tests, simulated failure and concurrency, real PostgreSQL+Redis, contract checks and Android tests.
B13: Docker/CI/CD, role provisioning, TLS/secrets, monitoring, log redaction, backup/restore drills, documentation/legal alignment and environment configuration.
B14: authorized deployment, HTTPS, database migrations, email and Google live end-to-end sign-in, device upgrade smoke tests and operational runbook. No live deploy/push without approval.
Use detailed local checklist for actual dependencies; subtask numbers may be refined. Do not build all B04–B14 in one turn.

## 7. Whole project roadmap beyond backend/auth
| Phase | Remaining scope / reported state |
|---|---|
| 1 Backend foundation | B01–B03 done by reports; B04–B05 and operational infrastructure pending |
| 2 Authentication/user management | B06–B11, security/E2E in B12–B14; customer OTP removed, Google retained |
| 3 Cloud storage | E2E-encrypted backup, restore to another phone, receipt/bill backup, automatic retry/recovery, explicit key recovery design; pending |
| 4 Remaining financial features | EMI end-date and freed-money allocation, fully correct no-income mode; verify any recent local changes first |
| 5 Subscription/monetisation | Free/Plus gates, 30-day trial, Google Play Billing, backend verification, renew/cancel/restore/expiry, billing tests; current trial entitlement was a stub |
| 6 Administration | Admin auth/RBAC/TOTP, account support, aggregate analytics, signed SMS parser/config distribution, feature controls, audit logs; static React shell previously reported |
| 7 Production release | UI/UX colour theory and accessibility, Malayalam, phone/upgrade QA, app performance, privacy/security review, Play policy/SMS permissions/account deletion, closed testing, production deploy and rollout |
| Separate workstream | Scan & Pay handoff, voice quality, UI redesign, existing feature bug fixes; retain separate branch/worktree if parallel development needs it |
| On hold | Money from abroad income, event/wedding packs, vendor advances/payments/contribution tracking, event reminders/receipts/PDF, pack purchases/extensions; cloud AI/Quick Ask and Hindi expansion are later scope unless owner reactivates |

Feature guide also lists widget, SMS support, bill/EMI reminders, streak, calendar, goals, emergency fund, assistant, monthly PDF/history, subscription detector, split bills, insights/forecasts and CSV/XLSX export. Audit remaining gaps selectively before their corresponding milestones; do not assume all are done. Original plan pack and pricing/scope documents have inconsistencies (e.g. Free Scan & Pay access vs scan limit); confirm gating and prices with owner at Phase 5, not now. Legal dates/retention and Play requirements must be verified before production; do not treat proposed legal policies as approved. Remove old phone-auth/MSG91 assumptions from SRS, ADRs, privacy/terms, website/deletion page, .env.example and mobile auth when appropriate. Do not remove bank SMS functionality.

## 8. Immediate implementation prompt: B04.1 ONLY
Read this file plus docs/backend/05-security-caching.md, 06-implementation-checklist.md, relevant config, main/router, postgres platform, go.mod and docker-compose. Confirm current branch/status, relevant remote changes and the B03.3 live test evidence; do not redo the entire B01 audit. If B03 is not actually ready, stop with exact blocker.

Implement Redis 7 connectivity using go-redis/v9 and existing REDIS_URL. Reuse typed config, explicit DI and graceful server shutdown. Add bounded connection/operation timeouts, pool settings and Ping; enforce verified TLS in production and sanitize all error/log paths. Extend readiness to report Redis availability without confusing liveness. Define dev/test no-Redis and configured-outage behavior consistently with existing design; production must not silently claim ready without required dependencies. No cache/rate limiting/auth logic yet.

Use Docker Desktop and an isolated Redis test container/port, inspect conflicts first; do not stop native PostgreSQL or alter existing DBs/volumes. Run gofmt, go vet ./..., go test -count=1 ./..., go build ./cmd/api, and real Redis integration tests (connect/Ping, failure/recovery, shutdown, /readyz healthy/degraded, secret redaction). Preserve PostgreSQL tests and existing local work. Do not modify unrelated mobile files or commit/push/merge. Report PASS/FAIL/BLOCKED including skips; no fake pass. Stop after B04.1 with readiness for B04.2.

## 9. Token-efficient operating rules for Codex
- Follow AGENTS.md and current project design; read only affected files and relevant sections. Use git diff/status and targeted searches instead of repeated repo-wide audits; don't load PDFs or old prompt ZIPs unless necessary.
- Before edits, identify scope and any overlapping parallel work. No destructive git commands, unapproved commits/pushes, production deployments, real payment operations, secrets in logs/chat or data wipes.
- Keep a short ongoing progress file under docs/backend (e.g. PROGRESS.md), including task, files, tests (including failures/skips), risks, next subtask and revision/status. Update the affected design only when decisions change; never append entire logs.
- Run targeted tests per subtask, full backend regression at milestone gates. Use actual service tests when relevant; mark unavailable environments BLOCKED. Keep completion report ~10–15 bullets maximum; no full code dump. Stop at gate and wait for next prompt.
- Check local code for already completed work before coding, do not duplicate. Report if latest GitHub or local code contradicts this snapshot. New reported outcomes supersede this file only after verification. Developer controls approvals.
