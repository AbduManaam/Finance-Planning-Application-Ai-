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

B04.2 provides the public cache helpers in §1.2. B04.3 provides the distributed limiter in §1.3. The enforcement notes below distinguish implemented policies from planned ones.

| Key Pattern | Value Shape | TTL | Owner / Purpose | Never Cached |
| :--- | :--- | :--- | :--- | :--- |
| `auth:session_revoked:{session_id}` | `"1"` | Up to 900s, capped at session expiry | Negative marker after committed refresh replay, logout or single-session revocation | — |
| `auth:jti_ban:{jti}` | `"1"` | **`<= 900s`** (remaining `exp`) | Bans the caller's exact current access JWT on `/logout` | — |
| `auth:revoked_before:{user_id}` | Unix seconds (`int64`) | **`900s`** (15m) | Global user cutoff written on `/logout-all`, `/reset-password`, `DELETE /v1/account`, admin block/force-logout | — |
| `payplan:oidc:google:nonce:v1:<bound handle digest>` | SHA-256 nonce digest | 5 minutes | Bind to operation and Web audience plus installation for sign-in or authenticated user, session and device for linking. Use SET NX and atomic compare-and-delete after verification | Raw handles, user, session or device IDs, nonces and ID tokens |
| `payplan:ratelimit:v1:{policy:scope}:<digest>` | Sorted set of admitted requests | One window by default | Per-subnet, email or opaque ID. A separate one-request policy implements a cooldown. | Raw identifiers, tokens |
| `payplan:ratelimit:v1:{policy:scope}:subjects` | Bounded digest index scored by expiry | Same as bucket | Limits the number of live subjects per policy and scope | Raw identifiers |
| `cfg:latest:{kind}` *(future)* | Signed config JSON | **`300s`** | Read-through cache for future `configdist` manifests | User-specific data |

> **Why no profile cache in V1:** `GET /v1/account/profile` and `PATCH /v1/account/profile` are low-QPS actions; serving them directly from PostgreSQL avoids stale locale/link state and eliminates redundant invalidation logic.

---

### 1.2 Cache Invalidation, Consistency & Revocation Safety

#### B08.1 provider keys and challenges

The Google verifier keeps signing keys in process to prevent Redis writers from supplying verification keys. Fetch only from `https://www.googleapis.com/oauth2/v3/certs` over HTTPS with no redirects, a three-second timeout, a 64 KiB limit and at most 32 public keys. Honour ETag, Cache-Control and Age, defaulting to one hour and capping reuse at six hours. A shared in-flight request handles concurrent misses. Unknown-key refreshes are throttled for ten seconds after a miss refresh, and network failures back off for two seconds. Never validate with an expired key set during an outage.

Redis holds the challenge digests only. Each operation has a 250 ms deadline. A mismatch leaves the real challenge intact. If the store is unavailable, return a service failure without releasing an identity. After an ambiguous timeout or lost success response, start a new challenge.

#### B04.2 public cache contract

- Only reviewed, non-sensitive JSON objects implementing `PublicValue.ValidForCache` are eligible. Each value type must validate its own fields. Never use these helpers for authorisation, credentials, tokens, private keys, user profiles, balances or financial records. No module-specific caches are enabled in B04.2.
- Use `payplan:cache:v1:<namespace>:<hex digest>`. Choose a fixed lowercase namespace per schema and deployment when sharing Redis. Pass an opaque 32-byte digest, never a raw email, IP, token or other personal identifier. Change the namespace for incompatible schemas.
- Configure a positive TTL of at least 1 ms per cache. Redis stores the expiry atomically with each write. Reads do not extend it. Each Redis operation has a 250 ms deadline or the caller's earlier deadline. Bound source reads separately in the caller.
- `Get` distinguishes a miss, invalid data, cancellation and unavailability. `GetOrLoad` uses the source on a miss, invalid data, disabled Redis or an outage. Source errors propagate. Cache write failures preserve a successful source response. Logs contain fixed messages and operation names only.
- Commit the source change first, then call `Delete`. Deleting a missing entry succeeds. Treat a timeout as an uncertain outcome and retry invalidation or bypass the cache until expiry if freshness matters.
- A Redis 7 `SET NX GET` reserves an absent key for at most five seconds. Other readers may consult the source independently. A single-key Lua comparison publishes only against the same marker or corrupt value, so a successful concurrent delete or replacement wins. A failed load releases its marker when possible. Lost markers expire. Redis ACLs for a future consumer must permit GET, SET, DEL and EVAL.

#### Protected requests and revocation (future authentication work)

1. **PostgreSQL decides every grant.** Remove the former 60-second positive session cache from the design. A negative Redis revocation hint may reject a request early. No Redis value or missing marker can grant access.
2. Before granting access, verify the current session belongs to the user, remains unexpired and unrevoked, and the user is active, verified and not deleted. Check authoritative PostgreSQL state on every protected request. Fail closed if it cannot be confirmed.
3. Commit revocations, blocks and deletions in PostgreSQL first. Future negative hints may be written afterwards with a TTL bounded by the remaining access-token lifetime. Report failed hint writes without exposing identifiers. A process-local bypass cannot protect other API instances.
4. Future auth integration tests must cover two instances, failed invalidation, stale data, restart, eviction, Redis outage, PostgreSQL outage, blocked/deleted users and expired/revoked sessions. B04.2 tests only the generic cache.

---

### 1.3 Login, API Rate Limiting & Email Abuse Prevention

#### B04.3 limiter contract

- **Exact sliding window.** A Redis 7 Lua script uses server time in milliseconds. It removes admissions at or before the cutoff, checks the limit, and records an allowed attempt in one atomic operation. This avoids a double burst at fixed-window boundaries. The cost is one sorted-set member per live admission. A random member ID is reused for a driver retry within the window. Denials consume no slots and do not extend expiry.
- **Limits.** Construct one shared `RateLimiter` per fixed operation and scope. Set `RateLimitPolicy.Limit` to 1–1,000 and `Window` to 1 ms–24 h in whole milliseconds. `TTL` defaults to the window and may extend to twice the window. Longer retention does not change eligibility. Use distinct names for separate budgets such as daily email volume and a one-per-minute cooldown.
- **Privacy.** Supply a dedicated random 32-byte secret via dependency injection, shared by replicas and unique per deployment. Only HMAC-SHA256 digests scoped by the key prefix enter Redis. `LimitEmail` trims and lowercases, `LimitSubnet` groups IPv4 /24 and IPv6 /56 addresses, and `LimitID` accepts a canonical opaque ID. Never use credentials or tokens as identifiers. Use static policy names, never client input. Obtain trusted addresses and configure secret delivery during B05 wiring.
- **Bounds.** A second sorted set in the same Redis hash slot tracks expiry for at most `MaxSubjects` active digests (default and maximum 10,000). At capacity, deny new subjects without displacing active quotas. Both keys expire automatically. Each Redis decision has a 250 ms budget or the caller's earlier deadline. Set a no-eviction memory cap and size the service for peak policy cardinality before production.
- **Consumption.** `Allow` returns `Allowed`, `Remaining`, `RetryAfter` and `Local`. A normal denial returns zero remaining and time until the next admission. B05 should round a positive retry duration up to whole seconds for HTTP 429. Unavailable or saturated enforcement returns a distinct error with access denied. Treat it as service unavailability, never a successful check. A timeout may have consumed a slot.
- **Integration boundary.** One decision covers one policy and subject. Multiple checks consume separately. Check broad network quotas before higher-cardinality email or ID quotas. Keep settings and secrets consistent across instances. Changing a secret or losing Redis state resets the corresponding budgets.

#### B05.1 HTTP enforcement

- `/v1` accepts native requests without an Origin. Web requests must match an exact configured origin. No wildcard or credentialed CORS. Approved preflights return 204 before charging quota. The allowed request headers are Authorization, Content-Type and X-Request-ID. Browsers may read Retry-After and X-Request-ID.
- The socket peer is authoritative by default. Only enable proxy trust for known ingress CIDRs whose proxies overwrite or append the actual peer. The server walks a single X-Forwarded-For field from the right, through trusted hops only, stopping at the first untrusted address. Malformed trusted hops, duplicate fields or more than 16 entries are rejected. Forwarded and X-Real-IP never identify the client. Downstream policies use `httpapi.ClientIP`.
- The general `api` policy defaults to 60 requests per subnet per minute. It runs before reading the body. Tune for shared mobile networks. A quota denial returns 429 with Retry-After rounded up to whole seconds. Redis failure or capacity exhaustion returns 503 in production. Missing deployment keys prevent production serve startup. The migration CLI does not require the HTTP key.
- Production login, refresh and protected routes require HTTPS. When terminating TLS at a configured trusted ingress, overwrite X-Forwarded-Proto with one https value and secure the backend hop. Untrusted peers cannot opt into HTTPS with a header.

#### Route policies

Registration is enforced as of B06.2. After validation, registration consumes the subnet budget, then the canonical email cooldown, then the daily email budget, before Argon2id. A cooldown denial does not consume a daily slot. These Redis checks fail closed even when development explicitly allows local fallback for the general API quota. Quotas are independent of account existence.

The internal B06.3 password service charges the subnet and then the canonical email before any PostgreSQL lookup or hashing. The third through seventh admitted email attempts in the sliding window start cooldowns of 1, 2, 4, 8 and 16 seconds. The eighth exhausts the window. Redis checks the cooldown atomically using server time. Denied attempts do not extend the email cooldown. Quota failures deny access even in development. B07.3 applies this policy to public login. Refresh charges the subnet before decoding and then charges the family using the session ID from an indexed PostgreSQL lookup. The rate limiter HMACs this ID. Redis never receives the refresh credential or its digest. Rotation checks the bindings again under lock. Quota denials do not consume the token.

| Endpoint / Scope | Limiter Keys | Limit & Window | Abuse Defense |
| :--- | :--- | :--- | :--- |
| `POST /v1/auth/login` | `ip_subnet`, `hmac(email)` | `15 / 5m` per IP; `8 / 15m` per email (progressive cooldown + `429 Retry-After`) | Stops credential stuffing & password brute force while tolerating Indian mobile CGNAT |
| `POST /v1/auth/register` | `ip_subnet`, `hmac(email)` | `5 / 1h` per IP; `3 / 24h` per email + `60s` cooldown | Uniform `202` + rate limit prevents mass account creation & inbox bombing |
| `POST /v1/auth/resend-verification` | `ip_subnet`, `hmac(email)` | `5 / 1h` per IP; `3 / 24h` per email + `60s` cooldown | Stops SMTP/SES quota exhaustion & user harassment |
| `POST /v1/auth/forgot-password` | `ip_subnet`, `hmac(email)` | `5 / 1h` per IP; `3 / 24h` per email + `60s` cooldown | Uniform `202` + cooldown prevents reset spam & enumeration |
| `POST /v1/auth/verify-email` / `reset-password` | `ip_subnet` | `10 / 15m` per IP | Stops token guessing against 256-bit CSPRNG hashes |
| `POST /v1/auth/google/nonce` | `ip_subnet`, `device_hash` | `20 / 5m` per subnet and `10 / 5m` per device | Independent challenge quota, fail closed |
| `POST /v1/auth/google` | `ip_subnet`, `device_hash` | `20 / 5m` per subnet and `10 / 5m` per device | Before JWKS and database access, fail closed |
| `POST /v1/account/link-google/nonce` and `POST /v1/account/link-google` | `ip_subnet`, `device_hash` from the authorised device | Separate budgets of `20 / 5m` per subnet and `10 / 5m` per device for each route | Fail closed. Password checks also share login subnet, email and progressive cooldown limits |
| `POST /v1/auth/refresh` | `session_id`, `ip_subnet` | `30 / 5m` per session; `60 / 5m` per IP | Prevents refresh floods |
| Authenticated `/v1/auth/sessions*`, `/v1/account*` | `user_id` | `60 / 1m` per user | General API DoS shield |

**Additional Email Verification & Reset Protections:**
- Tokens are 32-byte CSPRNG (`256-bit` entropy), base64url encoded, delivered via `#token=` URL fragment (excluded from HTTP `Referer` / proxy logs), stored as `SHA-256` (`BYTEA(32)`), and single-use (`used_at`).
- Generating a new `email_verify` or `password_reset` token atomically sets `revoked_at = now()` on older unredeemed tokens for `(user_id, purpose)`.
- `POST /v1/auth/reset-password` immediately revokes all active `user_sessions` (`revoked_reason = 'password_reset'`) and writes `auth:revoked_before:{user_id}`.

---

### 1.4 Redis Timeout, Outage, Restart & Eviction Behaviour

- **B04.1 connectivity:** One shared pool per API process. Defaults are 20 connections, 1s dial, 250ms read/write, 300ms pool wait, one dial attempt per try and at most one command retry. Startup PING and the complete readiness request each have a 2s deadline. The pool closes after HTTP shutdown.
- **Outage / Timeout Behaviour:**
  - An unavailable Redis instance removes an optional rejection hint. The PostgreSQL check remains mandatory.
  - `PAYPLAN_RATE_LIMIT_FAIL_CLOSED=true` is the default and mandatory in production. Missing Redis, a timeout or a failed script denies the request. Only development and testing may explicitly select `false`, enabling a mutex-protected local sliding window capped at the smaller of 1,024 subjects and the configured policy cap. It uses the same request limit and window, rejects new subjects at capacity, and resumes shared decisions as soon as Redis responds. Local counts are independent per process and are never merged into Redis. Each limiter logs one fixed warning per outage without keys, identifiers or driver errors.
  - Invalid configuration prevents startup. Development and test may omit Redis, preserving PostgreSQL-only readiness. Production requires a verified `rediss://` endpoint. With Redis configured, an unsuccessful startup PING leaves the process live. Each `/readyz` probes again and returns `503` with `checks.redis = "fail"` until recovery. A successful PING reports `"ok"` and all required checks must pass for `200`. Liveness `/healthz` stays independent.
- **Restart behaviour** — A cold cache triggers fresh source reads. Protected requests retain the same PostgreSQL requirements.
- **Eviction Policy:** `redis.conf` / managed Redis parameter group enforces `maxmemory-policy noeviction` with bounded memory cap (e.g. `256 MiB` local / sized prod instance) and alert threshold at `75%` memory utilization.

---

### 1.5 Cache Monitoring & Resource Limits

- **Key Metrics (OpenTelemetry / Prometheus / structured `slog`):**
  - `payplan_redis_cmd_duration_seconds` (`p50`, `p95`, `p99`)
  - `payplan_redis_errors_total{op}` & `payplan_redis_fallback_total{reason}`
  - `payplan_cache_requests_total{outcome}` for public cache hits, misses and errors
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
