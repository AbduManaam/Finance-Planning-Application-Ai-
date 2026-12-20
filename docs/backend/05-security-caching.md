# B01.5 — Redis Caching, Security & Final Architecture Review

- **Status:** Final Phase-1 Design & Security Review
- **Scope:** Design & audit only (Phase 2 — Backend Foundation)
- **Inputs Reviewed:**
  - [docs/backend/01-audit.md](./01-audit.md)
  - [docs/backend/02-architecture.md](./02-architecture.md)
  - [docs/backend/03-database.md](./03-database.md)
  - [docs/backend/04-api-authentication.md](./04-api-authentication.md)
  - [docs/backend/openapi.v1.yaml](./openapi.v1.yaml)
  - [docs/srs.md](../srs.md), [ADR-0001](../adr/0001-architecture.md), [ADR-0002](../adr/0002-threat-model.md), [privacy-policy.md](../legal/privacy-policy.md), [terms-and-conditions.md](../legal/terms-and-conditions.md), [docs/legal/README.md](../legal/README.md), [docker-compose.yml](../../docker-compose.yml), [.env.example](../../.env.example), and [website/src/pages/delete-account.html](../../website/src/pages/delete-account.html)

---

## 1. Redis Caching & Temporary Security-State Strategy

### Core Invariants
- **PostgreSQL Is Authoritative:** All durable account, credential, OAuth, session (`user_sessions`), refresh token (`refresh_tokens`), email action token, deletion, and audit records reside in PostgreSQL 16.
- **Zero Sensitive/Financial Payloads in Redis:** Never store raw passwords, Argon2id hashes, refresh tokens (raw or hashed), email verification/reset tokens, encryption keys, Tink keysets, raw client IPs, or personal financial data in Redis.
- **Strict Memory Discipline (`maxmemory-policy noeviction`):** Security revocation keys must never be silently evicted under memory pressure.

### 1.1 Cache-Aside Use Cases, Keys & TTLs

| Key Pattern | Value Shape | TTL | Owner / Purpose | Never Cached |
| :--- | :--- | :--- | :--- | :--- |
| `auth:sess_state:{session_id}` | `active:{user_id}:{verified}` | **`60s`** | Positive cache-aside gate written **only after** Postgres confirms `u.status='active'`, `u.email_verified=TRUE`, `s.revoked_at IS NULL`, and `s.expires_at > now()` | Refresh tokens, JWTs, emails |
| `auth:session_revoked:{session_id}` | `"1"` | **`900s`** (15m) | Negative marker set immediately on `/logout` and `DELETE /v1/auth/sessions/{id}` | — |
| `auth:jti_ban:{jti}` | `"1"` | **`<= 900s`** (remaining `exp`) | Bans the caller's exact current access JWT on `/logout` | — |
| `auth:revoked_before:{user_id}` | Unix seconds (`int64`) | **`900s`** (15m) | Global user cutoff written on `/logout-all`, `/reset-password`, `reuse_detected`, `DELETE /v1/account`, admin block/force-logout | — |
| `jwks:google:v3` | JSON JWKS public keys + ETag | Per `Cache-Control` (default `3600s`, max `21600s`) | Cache-aside Google OIDC public keys (`https://www.googleapis.com/oauth2/v3/certs`); singleflight refresh on unknown `kid` | Private keys |
| `abuse:email_cooldown:{purpose}:{hmac_email}` | `"1"` | **`60s`** | Per-address resend cooldown preventing email bombing on `/register`, `/resend-verification`, `/forgot-password` | Raw email |
| `ratelimit:{bucket}:{key_hash}` | Sliding-window / counter integer | `60s` – `86400s` | Per-IP-subnet, per-`HMAC(email)`, per-session, and per-user throttles (§1.3) | Raw IP / raw email |
| `cfg:latest:{kind}` *(future)* | Signed config JSON | **`300s`** | Read-through cache for future `configdist` manifests | User-specific data |

> **Why no profile cache in V1:** `GET /v1/account/profile` and `PATCH /v1/account/profile` are low-QPS actions; serving them directly from PostgreSQL avoids stale locale/link state and eliminates redundant invalidation logic.

---

### 1.2 Cache Invalidation, Consistency & Revocation Safety

**Requirement Check:** *Revoked sessions must NEVER become valid due to a Redis cache miss, stale entry, Redis restart, key eviction, or failed invalidation.*

How the combined **Positive Cache-Aside Gate (`auth:sess_state:{sid}`, 60s) + Negative Markers (`900s`) + PostgreSQL Authority** guarantees this under every failure mode:

1. **Normal Revocation Path (`/logout`, `logout-all`, `sessions/{id}`, `/reset-password`, reuse detection, `DELETE /account`):**
   - **Step A:** Commit revocation in PostgreSQL **first** (`user_sessions.revoked_at = now()` or `users.status`).
   - **Step B:** Execute one atomic Redis pipeline:
     - Single session: `DEL auth:sess_state:{sid}` + `SET auth:session_revoked:{sid} "1" EX 900` + `SET auth:jti_ban:{jti} "1" EX <rem_ttl>`.
     - All user sessions: `SET auth:revoked_before:{user_id} <now_unix> EX 900` (+ `DEL auth:sess_state:{sid}` for active sessions if known).
2. **Redis Cache Miss (`auth:sess_state:{sid}` absent):**
   - Middleware **never** assumes a missing key means valid. It queries PostgreSQL:
     `SELECT u.status, u.email_verified, s.revoked_at, s.expires_at FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1 AND u.id = $2`.
   - Only if PostgreSQL confirms valid & active (`revoked_at IS NULL`, `expires_at > now()`, `status = 'active'`, `email_verified = TRUE`) does it populate `auth:sess_state:{sid}` (`EX min(60, remaining_session_ttl)`).
   - **Result:** A **cache miss**, **Redis restart**, or **eviction** always triggers authoritative PostgreSQL validation — an already-revoked session can never resurrect.
3. **Stale Entry Prevention:**
   - Every `[UserAuth]` check inspects **both** negative markers (`auth:jti_ban:{jti}`, `auth:session_revoked:{sid}`, `auth:revoked_before:{sub}`) AND `auth:sess_state:{sid}` in one pipelined `MGET`.
   - Negative markers always override `auth:sess_state:{sid}`; any `jwt.iat <= revoked_before` is immediately rejected with `401 TOKEN_REVOKED`.
4. **Failed Invalidation Handling (Redis write error after Postgres commit):**
   - If the Redis revocation pipeline returns an error, retry once (short `50ms` budget). If still failing:
     1. Emit high-severity metric/log (`revocation_cache_write_failed`).
     2. Flip an in-process circuit flag (`bypassSessionAllowCacheUntil = now + 65s`, exceeding the `60s` `auth:sess_state` TTL) so this backend instance queries PostgreSQL directly on `[UserAuth]` until expired stale entries drain naturally.
   - Additionally, **high-risk mutations** (`DELETE /v1/account`, `POST /v1/account/link-google`, `POST /v1/auth/logout-all`, `POST /v1/auth/refresh`, and future billing/backup endpoints) **always bypass `auth:sess_state` and verify PostgreSQL live state**, guaranteeing zero stale-cache window across multi-instance deployments even if another replica failed its Redis invalidation.

---

### 1.3 Login, API Rate Limiting & Email Abuse Prevention

All IP and email identifiers in Redis keys use keyed `HMAC-SHA256` with server-side secret keys (using `/24` IPv4 / `/56` IPv6 prefix hashing for subnet limits to mitigate NAT/carrier-grade CGNAT false positives in Indian mobile networks while blocking bot bursts).

| Endpoint / Scope | Limiter Keys | Limit & Window | Abuse Defense |
| :--- | :--- | :--- | :--- |
| `POST /v1/auth/login` | `ip_subnet`, `hmac(email)` | `15 / 5m` per IP; `8 / 15m` per email (progressive cooldown + `429 Retry-After`) | Stops credential stuffing & password brute force while tolerating Indian mobile CGNAT |
| `POST /v1/auth/register` | `ip_subnet`, `hmac(email)` | `5 / 1h` per IP; `3 / 24h` per email + `60s` cooldown | Uniform `202` + rate limit prevents mass account creation & inbox bombing |
| `POST /v1/auth/resend-verification` | `ip_subnet`, `hmac(email)` | `5 / 1h` per IP; `3 / 24h` per email + `60s` cooldown | Stops SMTP/SES quota exhaustion & user harassment |
| `POST /v1/auth/forgot-password` | `ip_subnet`, `hmac(email)` | `5 / 1h` per IP; `3 / 24h` per email + `60s` cooldown | Uniform `202` + cooldown prevents reset spam & enumeration |
| `POST /v1/auth/verify-email` / `reset-password` | `ip_subnet` | `10 / 15m` per IP | Stops token guessing against 256-bit CSPRNG hashes |
| `POST /v1/auth/google` | `ip_subnet`, `device_hash` | `20 / 5m` per IP; `10 / 5m` per device | Protects JWKS/DB verification endpoints |
| `POST /v1/auth/refresh` | `session_id`, `ip_subnet` | `30 / 5m` per session; `60 / 5m` per IP | Prevents refresh floods |
| Authenticated `/v1/auth/sessions*`, `/v1/account*` | `user_id` | `60 / 1m` per user | General API DoS shield |

**Additional Email Verification & Reset Protections:**
- Tokens are 32-byte CSPRNG (`256-bit` entropy), base64url encoded, delivered via `#token=` URL fragment (excluded from HTTP `Referer` / proxy logs), stored as `SHA-256` (`BYTEA(32)`), and single-use (`used_at`).
- Generating a new `email_verify` or `password_reset` token atomically sets `revoked_at = now()` on older unredeemed tokens for `(user_id, purpose)`.
- `POST /v1/auth/reset-password` immediately revokes all active `user_sessions` (`revoked_reason = 'password_reset'`) and writes `auth:revoked_before:{user_id}`.

---

### 1.4 Redis Timeout, Outage, Restart & Eviction Behaviour

- **Timeouts (`go-redis/v9`):** `DialTimeout: 1s`, `ReadTimeout: 250ms`, `WriteTimeout: 250ms`, `PoolTimeout: 300ms`, `MaxRetries: 1` (fast-fail rather than stalling worker goroutines).
- **Outage / Timeout Behaviour:**
  - `[UserAuth]` fails over cleanly to PostgreSQL `user_sessions JOIN users` PK lookup (logged + metered via `redis_fallback_total`).
  - Rate limiter fails over to a conservative **in-process token bucket** (e.g. `5 req/min` per IP/key per instance) and emits critical alerts—never exposing unauthenticated auth endpoints without throttling.
  - `/readyz` reports `checks.redis = "fail"` (or `503` if Redis is hard-down per ops readiness policy; note liveness `/healthz` remains `200`).
- **Restart Behaviour:** Empty Redis simply forces cache misses → Postgres verification for `[UserAuth]` (`auth:sess_state` miss) and re-fetches Google JWKS (`jwks:google:v3` miss).
- **Eviction Policy:** `redis.conf` / managed Redis parameter group enforces `maxmemory-policy noeviction` with bounded memory cap (e.g. `256 MiB` local / sized prod instance) and alert threshold at `75%` memory utilization.

---

### 1.5 Cache Monitoring & Resource Limits

- **Key Metrics (OpenTelemetry / Prometheus / structured `slog`):**
  - `payplan_redis_cmd_duration_seconds` (`p50`, `p95`, `p99`)
  - `payplan_redis_errors_total{op}` & `payplan_redis_fallback_total{reason}`
  - `payplan_auth_cache_hit_ratio` (`auth:sess_state` hits vs misses)
  - `payplan_ratelimit_rejected_total{endpoint}`
  - `payplan_revocation_sync_failures_total`
  - Redis server `used_memory / maxmemory`, `connected_clients`, `keyspace_hits/misses`, and `evicted_keys` (must always be `0`).

---

## 2. Critical Security & Lifecycle Edge-Case Reviews

1. **Concurrent Refresh Requests:** Client Kotlin `Mutex` single-flights 401 refreshes; server acquires `SELECT ... FROM user_sessions WHERE id = $sid FOR UPDATE`. Parallel refreshes serialize cleanly without false-positive double minting.
2. **Lost Refresh Responses (Strict RFC 9700 Trade-Off):** If network failure drops the response *after* the server committed `R_next` and marked `R_prev.rotated_at = now()`, the Android client still holds `R_prev`. Re-sending `R_prev` triggers `TOKEN_REUSE_DETECTED` (`401`), revoking the session family immediately and prompting clean re-login. **Verdict:** Acceptable and safer than adding a multi-second replay grace window (which weakens theft detection); on-device budgeting remains 100% functional offline (`FR-1`).
3. **Explicit Account Linking (`POST /v1/account/link-google`):** Eliminates both unverified email squatting pre-hijacking and silent email-match merging. If a squatted unverified row exists (`email_verified = FALSE`), the true inbox owner reclaims & verifies it via `forgot-password` → `reset-password` (atomically setting `email_verified = TRUE` upon inbox token proof), then links Google explicitly.
4. **JWT Key Rotation (`EdDSA` + `kid`):** Keyring holds 1 active signing key + retired public verification keys retained `>= 16m` (`900s` max access token TTL + `60s` clock-skew margin). Access JWT `exp` is always `min(iat + 900, session.expires_at)` so neither rotation nor refresh extends past the 15-day session ceiling.
5. **Account Deletion (`DELETE /v1/account`):** Requires re-auth proof (`current_password` or fresh `google_id_token`); wipes PII/credentials/tokens/sessions synchronously in one ACID transaction; sets Redis `auth:revoked_before:{user_id}`; queues 30-day DPDP SLA async cleanup (`deletion_requests`) while keeping future `play_purchases` detached (`ON DELETE SET NULL`) for Indian tax law compliance.
6. **Multi-Instance Scheduled Maintenance Jobs:**
   - Jobs (`audit_partition_ensure_and_drop`, `expired_tokens_and_sessions_cleanup`, `dpdp_deletion_worker`) run safely across multiple stateless API replicas using PostgreSQL transaction/session advisory locks (**`pg_try_advisory_lock(hashtext('payplan_job_<name>'))`**) — **not** Redis distributed locks (avoiding Redis restart split-brain).
   - If a replica already holds the lock, other replicas skip cleanly; all queries are idempotent (`CREATE TABLE IF NOT EXISTS`, `DROP TABLE IF EXISTS`, batched `DELETE ... LIMIT`).

---

## 3. Final Cross-Artifact Consistency Review

### 3.1 OpenAPI Draft Validation Result ([openapi.v1.yaml](./openapi.v1.yaml))
- Validated cleanly using Node `yaml` parser against schema/reference integrity:
  - **Version:** `3.1.0` | **Paths:** `17` | **Operations:** `18` (all `operationId`s unique)
  - **`$ref` Resolution:** `29` references checked, **`0` missing**, **`0` unused component schemas**
  - **Consistency:** Matches all endpoints, error codes, UUID/base64url regex formats, `15m`/`15d` bounds, and `additionalProperties: false` rules in [04-api-authentication.md](./04-api-authentication.md).

### 3.2 Outdated Phone / OTP / MSG91 References Requiring Revision
The codebase and earlier planning docs still reflect pre-V1 phone/SMS OTP design and must be updated cleanly in their respective phases:

| Area | Files & Observed Outdated References | Required Update |
| :--- | :--- | :--- |
| **SRS** | [docs/srs.md](../srs.md) (lines 23, 154, 163, 192 `FR-1`, 407 `NFR-9`, 432 `OTPSender`/MSG91, 551 `D-4`) | Replace mobile number + SMS OTP + MSG91 (`FR-1`, `D-4`, `NFR-9`) with Email/Password + Google OIDC; update `FR-2` (OTP SMS auto-fill) as obsolete/retired |
| **ADRs** | [ADR-0001](../adr/0001-architecture.md) (lines 18, 27, 30 `OTPSender` / phone HMAC); [ADR-0002](../adr/0002-threat-model.md) (lines 12, 23, 33 `T-4`, 35 `T-6`) | Replace `OTPSender`/MSG91 & phone HMAC with `EmailSender`, canonical email + Google `sub`, credential stuffing rate limits, and email-link threats |
| **Legal & Website** | [privacy-policy.md](../legal/privacy-policy.md) (lines 34, 47, 78, 90, 100, 113, 133), [docs/legal/README.md](../legal/README.md) (lines 32, 57), [terms-and-conditions.md](../legal/terms-and-conditions.md) (line 30), [website/src/pages/delete-account.html](../../website/src/pages/delete-account.html) (lines 15, 17, 36), [website/src/pages/index.html](../../website/src/pages/index.html) (line 229) | Remove phone number & MSG91 data-sharing disclosures; add Email/Password + email verification/reset disclosure + clarify verified Google email storage |
| **Env & Planning Docs** | [.env.example](../../.env.example) (lines 13–15 `# PAYPLAN_OTP_PROVIDER`, `PAYPLAN_MSG91_AUTH_KEY`, `PAYPLAN_PHONE_HMAC_KEY`), [app-spec.md](../app-spec.md), [ENGINEERING_MASTER_PLAN.md](../ENGINEERING_MASTER_PLAN.md), [traceability.md](../traceability.md), walkthrough shot lists | Replace commented OTP/MSG91 vars with DB/Redis/JWT/Google/Email env vars (`PAYPLAN_EMAIL_PROVIDER`, `DATABASE_URL`, `REDIS_URL`, `PAYPLAN_JWT_*`, `PAYPLAN_GOOGLE_WEB_CLIENT_ID`) |
| **Mobile Auth Stubs (Phase 3)** | [gateway.ts](../../mobile/src/core/auth/gateway.ts), [index.ts](../../mobile/src/core/auth/index.ts), [useSignIn.ts](../../mobile/src/features/auth/hooks/useSignIn.ts), [SignInScreen.tsx](../../mobile/src/features/auth/screens/SignInScreen.tsx), `OtpScreen.tsx`, `useOtp.ts`, plus `mobile/android/core-data/.../auth/` (`AuthRepository.kt`, `LocalAuthStores.kt`, `Login.kt`, `PhoneNumber.kt`, `AuthEntities.kt`) | Retire `'123456'`/phone OTP UI and Room `phoneE164` entities; wire Email/Password + Google OIDC REST client + Keystore token wrapper |

*(Note: SMS bank-transaction parsing docs such as [ADR-0009](../adr/0009-sms-parsing-on-device.md) and [sms-permission-declaration.md](../play/sms-permission-declaration.md) correctly reference skipping bank OTP SMS on-device and remain valid.)*

### 3.3 Privacy & Legal Retention Assumptions Requiring Separate Verification
Before production launch (and before Phase 3/4 public rollout), founder + legal counsel review is required on:
1. **DPDP Act 2023 & Rules Alignment:** Verify exact consent wording, grievance officer timeline (`48h` ack / `30d` resolution in [privacy-policy.md](../legal/privacy-policy.md) §9), and verifiable deletion proof format for `deletion_requests`.
2. **1-Year Security Audit Log Retention vs. Regulatory Minimums:** [privacy-policy.md](../legal/privacy-policy.md) §6 commits to deleting security logs after **1 year** (DPDP Rules); verify whether Indian CERT-In (180-day minimum) or other applicable rules impose any conflicting minimum or shorter window, and confirm `ip_hash` anonymization satisfies log obligations.
3. **8-Year Purchase Record Retention (`play_purchases`):** [privacy-policy.md](../legal/privacy-policy.md) §6 specifies up to **8 years** for Indian tax/accounting compliance; confirm what minimum fields (`order_id`, `product_id`, `verified_at`, anonymized `user_id` = `NULL` post-deletion) must survive `DELETE /v1/account`.
4. **SMTP/Email Sub-Processor Residency:** Confirm selected production transactional email provider (e.g., AWS SES `ap-south-1` Mumbai) keeps verification/reset email metadata inside India consistent with `privacy-policy.md` §5.
