# B01.2 — PayPlan V1 Backend Architecture Design

- **Status:** Proposed V1 Backend Foundation Design
- **Scope:** Design only (Phase 2 — Backend Foundation)
- **Inputs Audited:**
  - [docs/backend/01-audit.md](./01-audit.md)
  - [docs/adr/0001-architecture.md](../adr/0001-architecture.md)
  - [docs/adr/0002-threat-model.md](../adr/0002-threat-model.md)
  - [docs/srs.md](../srs.md)
  - Existing backend, Compose, and mobile auth sources ([backend/](../../backend), [docker-compose.yml](../../docker-compose.yml), [.env.example](../../.env.example), [mobile/src/core/auth/](../../mobile/src/core/auth), [PayPlanGoogleSignInModule.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/google/PayPlanGoogleSignInModule.kt))

---

## 1. Architectural Strategy: Clean Architecture Modular Monolith

PayPlan V1 runs an **offline-first Android client** where all financial records (Room + SQLCipher) and financial computations (`engine/` compiled to `.aar`) remain strictly on-device. The Go backend serves **optional** cloud account identity, end-to-end encrypted backup coordination, server-side billing/entitlement verification, signed config distribution, and privacy-safe internal administration.

Following [ADR-0001](../adr/0001-architecture.md) (no microservices/gRPC for V1), the backend is structured as a **single deployable Modular Monolith** using pragmatic Clean Architecture:

### Retained Working Foundations
- **Runtime & HTTP:** Go (`1.27+`), [chi/v5](../../backend/go.mod), JSON `log/slog` logging, hardened HTTP server timeouts (`ReadHeaderTimeout: 5s`, `ReadTimeout: 15s`, `WriteTimeout: 30s`, `IdleTimeout: 60s`), and `SIGINT`/`SIGTERM` graceful shutdown in [backend/cmd/api/main.go](../../backend/cmd/api/main.go).
- **Local Infrastructure:** [docker-compose.yml](../../docker-compose.yml) (`postgres:16-alpine` + `redis:7-alpine`) and distroless non-root multi-stage [backend/Dockerfile](../../backend/Dockerfile).
- **Mobile Google Identity:** Android Credential Manager ([PayPlanGoogleSignInModule.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/google/PayPlanGoogleSignInModule.kt) + [mobile/src/core/auth/google.ts](../../mobile/src/core/auth/google.ts)) issuing Google Web Client OIDC ID tokens (`571474804601-a6m67pu2cdlo997v5g2cuaerfm8osab3.apps.googleusercontent.com`) for backend verification.

### Design Guardrails (Avoiding Over-Engineering)
- Single binary (`./cmd/api`), explicit manual wiring in `main.go` (no DI containers).
- Consumer-defined interfaces only at real I/O and cross-module boundaries (`EmailSender`, `GoogleTokenVerifier`, `ObjectStore`, `PlayBillingClient`, repositories).
- No generic CRUD base repositories; each module owns its queries, SQL tables, and tests.

---

## 2. Module Boundaries & Responsibilities

```
                       ┌──────────────────────────────────┐
                       │   cmd/api + internal/httpapi     │
                       │  (chi router, middleware, /healthz│
                       └───────────┬──────────────────────┘
                                   │ mounts HTTP handlers
        ┌──────────────────┬───────┴────────┬──────────────────┬──────────────────┐
        ▼                  ▼                ▼                  ▼                  ▼
  ┌───────────┐      ┌──────────┐    ┌──────────────┐   ┌────────────┐     ┌───────────┐
  │ identity  │      │  backup  │    │ entitlements │   │ configdist │     │   admin   │
  └─────┬─────┘      └────┬─────┘    └──────┬───────┘   └─────┬──────┘     └─────┬─────┘
        │                 │ reads           │                 │                  │
        │                 └──────► EntitlementChecker         │                  │
        │                                   │                 │                  │
        │◄────────────────── AdminAccountPort ────────────────┼──────────────────┘
        │                                   │                 │
        ▼                                   ▼                 ▼
  ┌───────────────────────────────────────────────────────────────────────────────┐
  │             internal/platform (postgres, redis, security, clock)              │
  └───────────────────────────────────────────────────────────────────────────────┘
```

| Module | Owns | Exposed In-Process Port |
| :--- | :--- | :--- |
| **`platform`** | `pgxpool` setup, embedded SQL migrations, `go-redis` client, CSPRNG/Argon2id/JWT/SHA-256 helpers, `slog` request scrubbing, system clock | Shared low-level infra packages |
| **`identity`** | User accounts, email/password credentials, Google OIDC verification & linking, email verification/password-reset links, device records, 15m JWTs, 15d rotating refresh families, account deletion (`NFR-13`) | `Authenticator` (JWT validation + revocation check), `AccountController` (lookup/block/force-logout/delete for `admin`) |
| **`backup`** | Opaque encrypted backup & receipt blob metadata, quota tracking, S3 presigned upload/download/delete URLs (`BlobStore` port) | Consumes `EntitlementChecker` (`backup` requires Plus or active Pack scope per `FR-92`/`FR-110`) |
| **`entitlements`** | Server-side verification with Google Play Developer API (`FR-97`), Play RTDN webhooks, trial tracking, Plus/Pack state | `EntitlementChecker` (`TierForUser`, `CanUseBackup`, `ActivePacks`) |
| **`configdist`** | SMS parser rules, plan rule presets, feature flags, server-side Ed25519 manifest signing (`FR-74`, `ADR-0002` `T-7`) | `ConfigPublisher` (used by `admin` to stage/publish signed config versions) |
| **`admin`** | Isolated admin operators, TOTP 2FA, 30-min sessions, IP allowlist, RBAC (`super_admin`, `support`, `content`), aggregate non-monetary metrics (`FR-72`, `FR-73`), support & DPDP deletion workflows (`FR-75`), append-only audit log (`FR-76`) | Consumes `AccountController` & `ConfigPublisher` |

> **`engine/` isolation:** The pure financial engine (`payplan/engine`) remains untouched in its own top-level module for Android `.aar` builds and future V2 cloud assistant execution (`ADR-0001` §2.6). V1 backend modules do not calculate user budgets.

---

## 3. Backend Folder Structure & Dependency Direction

```text
backend/
├── cmd/
│   └── api/
│       └── main.go                 # Composition root: config, pools, modules, http.Server, graceful shutdown
├── migrations/                     # Embedded sequential PostgreSQL SQL migrations (//go:embed)
│   ├── 0001_identity.sql
│   ├── 0002_backups_entitlements.sql
│   ├── 0003_config_admin_audit.sql
│   └── embed.go
├── internal/
│   ├── config/                     # Retained & extended typed env configuration
│   ├── httpapi/                    # Retained chi router, middleware stack, /healthz, /readyz, /v1 & /admin/v1 mounting
│   ├── platform/
│   │   ├── postgres/               # pgxpool constructor, healthcheck, migration runner, tx helper
│   │   ├── redis/                  # go-redis client, healthcheck, sliding-window rate limiter
│   │   ├── tokens/                 # JWT sign/verify, CSPRNG opaque token generator, SHA-256 helpers
│   │   └── mailer/                 # EmailSender interface + dev log/stdout adapter + prod SMTP/SES adapter
│   ├── identity/
│   │   ├── domain.go               # User, Session, RefreshFamily, EmailActionToken, PasswordHasher (Argon2id), domain errors
│   │   ├── ports.go                # Store, GoogleVerifier, EmailSender, RateLimiter, RevocationCache interfaces
│   │   ├── service.go              # Register, Login, GoogleExchange, VerifyEmail, ResetPassword, RefreshRotate, Logout, Delete
│   │   ├── store.go                # PostgreSQL + Redis repository implementation
│   │   ├── google.go               # Google OIDC JWKS / ID token verification
│   │   └── handler.go              # HTTP handlers for /v1/auth/* and /v1/account + UserAuth middleware
│   ├── backup/
│   │   ├── domain.go, ports.go, service.go, store.go, s3.go, handler.go
│   ├── entitlements/
│   │   ├── domain.go, ports.go, service.go, store.go, googleplay.go, handler.go
│   ├── configdist/
│   │   ├── domain.go, ports.go, service.go, store.go, signer.go, handler.go
│   └── admin/
│       ├── domain.go, ports.go, service.go, store.go, handler.go   # Admin auth, 2FA, IP/RBAC middleware, audit writer
├── go.mod
├── go.sum
└── Dockerfile
```

### Dependency Direction Rules
1. **Strict Inward Flow inside Modules:** `handler` -> `service` -> `domain`. Infrastructure implementations (`store.go`, `s3.go`, `google.go`, `googleplay.go`, `signer.go`) depend on `domain` and implement `ports.go`; `domain` and `service` never import `net/http`, `pgx`, or `go-redis`.
2. **No Cross-Module Store Imports:** A module must never import another module's `store.go` or query tables belonging to another module. Cross-module operations use small exported service interfaces (`EntitlementChecker`, `AccountController`, `ConfigPublisher`).
3. **`httpapi` as Assembly Layer:** `httpapi.NewRouter(deps)` receives already-constructed module handlers and auth middlewares from `cmd/api/main.go`.
4. **`config` & `platform` as Leaves:** Modules may depend on `platform` utilities and `config` sub-structs, never on `cmd/api` or `httpapi`.

### Environment Variables (`internal/config`)

| Variable | Required | Default | Validation / Production Rules |
| :--- | :--- | :--- | :--- |
| `PAYPLAN_ENV` | Optional | `development` | `development \| testing \| production` |
| `PAYPLAN_PORT` | Optional | `8080` | Integer `1–65535` |
| `PAYPLAN_SHUTDOWN_TIMEOUT` | Optional | `10s` | Positive duration |
| `PAYPLAN_HTTP_READ_HEADER_TIMEOUT` | Optional | `5s` | Positive duration |
| `PAYPLAN_HTTP_READ_TIMEOUT` | Optional | `15s` | Positive duration |
| `PAYPLAN_HTTP_WRITE_TIMEOUT` | Optional | `30s` | Positive duration |
| `PAYPLAN_HTTP_IDLE_TIMEOUT` | Optional | `60s` | Positive duration |
| `PAYPLAN_HTTP_MAX_BODY_BYTES` | Optional | `1048576` | `1024–10485760` bytes |
| `DATABASE_URL` | **Required in `production`** (optional in dev/test liveness mode) | `""` | `postgres://` or `postgresql://`, DB name; `production` requires non-placeholder password + `sslmode=verify-full` |
| `PAYPLAN_DB_MAX_CONNS` | Optional | `20` | `1–200` |
| `PAYPLAN_DB_MIN_CONNS` | Optional | `2` | `0–PAYPLAN_DB_MAX_CONNS` |
| `PAYPLAN_DB_CONN_MAX_LIFETIME` | Optional | `30m` | Positive duration |
| `PAYPLAN_DB_CONN_MAX_IDLE_TIME` | Optional | `5m` | Positive duration |
| `PAYPLAN_DB_HEALTH_CHECK_PERIOD` | Optional | `30s` | Positive duration |
| `PAYPLAN_DB_CONNECT_TIMEOUT` | Optional | `5s` | Positive duration |
| `REDIS_URL` | **Required in `production`** (optional in dev/test) | `""` | `redis://` or `rediss://` with optional numeric database path. No query options or fragments. Production requires verified TLS and a non-placeholder password. |
| `PAYPLAN_REDIS_DIAL_TIMEOUT` | Optional | `1s` | Positive duration |
| `PAYPLAN_REDIS_READ_TIMEOUT` | Optional | `250ms` | Positive duration |
| `PAYPLAN_REDIS_WRITE_TIMEOUT` | Optional | `250ms` | Positive duration |
| `PAYPLAN_REDIS_POOL_SIZE` | Optional | `20` | `1–500` |
| `PAYPLAN_LOG_LEVEL` | Optional | `info` | `debug \| info \| warn \| error`; `debug` forbidden in `production` |
| `PAYPLAN_TRUST_PROXY_HEADERS` | Optional | `false` | Enable X-Forwarded-For only from trusted peers |
| `PAYPLAN_TRUSTED_PROXY_CIDRS` | Required when proxy trust is enabled | Empty | Comma-separated aligned proxy networks. No /0 |
| `PAYPLAN_CORS_ALLOWED_ORIGINS` | Optional | Empty | Exact HTTPS origins separated by commas. HTTP loopback allowed outside production |
| `PAYPLAN_API_REQUESTS_PER_MINUTE` | Optional | `60` | General /v1 quota per IPv4 /24 or IPv6 /56, range 1–1,000 |
| `PAYPLAN_RATE_LIMIT_KEY` | Required for production serve | Ephemeral in dev/test | Standard base64 of 32 random bytes, shared across replicas. Omit only for single-process local use |
| `PAYPLAN_RATE_LIMIT_FAIL_CLOSED` | Optional | `true` | Boolean; must be `true` in `production` |

---

## 4. PostgreSQL & Redis Integration Boundaries

### PostgreSQL 16 (System of Record — Non-Financial Metadata Only)
Driver: `github.com/jackc/pgx/v5/pgxpool`. Migrations embedded in binary and executed via explicit migration command/startup flag (locked via PostgreSQL advisory lock).

| Module | Tables | Notes |
| :--- | :--- | :--- |
| `identity` | `users`, `user_credentials`, `oauth_identities`, `email_action_tokens`, `devices`, `refresh_tokens`, `deletion_requests` | Canonical lowercase unique email; Argon2id PHC string; Google `sub` unique constraint; SHA-256 token hashes only (`raw` tokens never stored) |
| `backup` | `backup_objects` | Stores `user_id`, `device_id`, `object_key`, `scope` (`full`/`pack`), `size_bytes`, `sha256`, `key_version`, `created_at` — **never** keys or plaintext |
| `entitlements` | `entitlement_grants`, `play_purchases` | Stores verified Play purchase tokens (hashed/indexed), product ID, expiry/grace status, trial window |
| `configdist` | `config_bundles` | Immutable versioned parser rules / flags + Ed25519 signature |
| `admin` | `admin_users`, `admin_sessions`, `privacy_safe_events`, `support_tickets`, `audit_logs` | DB permissions revoke `UPDATE`/`DELETE` on `audit_logs` (`ADR-0002` `T-9`); `privacy_safe_events` schema omits currency/amount fields |

### Redis 7 (Ephemeral Hot State Only)
Driver: `github.com/redis/go-redis/v9`. Redis holds **only TTL-bound transient state** so Redis restarts/evictions cannot corrupt durability or silently restore revoked refresh sessions:
1. **Rate limiting (`payplan:ratelimit:v1:*`)** uses an atomic sliding window per policy and HMAC-protected email, subnet or opaque identifier. B05.1 wires the general /v1 subnet policy. See [B04.3 limits and failure behaviour](./05-security-caching.md#13-login-api-rate-limiting--email-abuse-prevention).
2. **Access Token Cutoff Cache (`auth:revoked_before:{user_id}` / `auth:jti_ban:{jti}`):** 15-minute TTL entry checked by `UserAuth` middleware when a user logs out, resets password, or is force-logged-out by support (with DB fallback if needed for forced block).
3. **Config Read Cache (`cfg:latest:{kind}`):** Short TTL cache of signed config payloads to shield Postgres under cold-start spikes.

> **Why refresh tokens stay in PostgreSQL, not Redis:** Rotating refresh tokens with reuse-family detection (`ADR-0002` `T-5`) require ACID transactions and durable history across 15 days; storing them only in Redis would lose reuse detection upon cache eviction.

---

## 5. Authentication & Authorization Architecture

### Core Rules
- **Optional Login (`FR-1`):** Local planning, budgeting, SMS parsing, voice entry, and on-device calculation require **zero login and zero backend calls**. Authentication unlocks cloud backup/restore and verified paid plans.
- **No Phone Auth / SMS OTP / MSG91:** Replaced globally in V1 with Email/Password + Google OIDC.

### Authentication Flows
1. **Email + Password (`POST /v1/auth/register`, `POST /v1/auth/login`):**
   - Emails normalized (`strings.TrimSpace` + Unicode-aware lowercase).
   - Password hashed with **Argon2id** (`m=64 MiB`, `t=3`, `p=2`, `16 B` CSPRNG salt, `32 B` hash, minimum length >= 10 chars, breached-password check optional/future-ready) and verified in constant time.
   - Account created with `email_verified = false`; backend dispatches single-use verification link (`32 B` CSPRNG token, SHA-256 stored in `email_action_tokens`, `24h` TTL). Unverified accounts may have login/backup gated per policy, while `resend-verification` is strictly rate-limited and returns uniform `202` responses to prevent email enumeration.
2. **Google OpenID Connect (`POST /v1/auth/google`):**
   - Mobile app acquires Google ID token via Android Credential Manager ([PayPlanGoogleSignInModule.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/google/PayPlanGoogleSignInModule.kt)).
   - Backend verifies RS256/ES256 signature against Google OIDC JWKS, `iss` (`https://accounts.google.com` or `accounts.google.com`), `aud` matching configured `PAYPLAN_GOOGLE_WEB_CLIENT_ID`, non-expired `exp`, and `email_verified == true`.
   - User matched by immutable `(provider='google', subject=sub)` first. If no OAuth link exists for `sub` and an existing account already owns that normalized email, **never auto-link**: return `409 ACCOUNT_LINK_REQUIRED` and require explicit proof of existing account ownership (authenticated verified session + current password verification via `POST /v1/account/link-google`) before attaching the Google `sub`.
3. **Email Verification & Password Reset (`POST /v1/auth/verify-email`, `POST /v1/auth/forgot-password`, `POST /v1/auth/reset-password`):**
   - Newly registered email/password accounts cannot obtain access/refresh tokens until `email_verified == true`.
   - `forgot-password` always returns a generic `202 Accepted` regardless of account existence and executes constant-time work when absent.
   - Reset token (`32 B` CSPRNG, `20m` TTL, SHA-256 at rest) is atomically marked `used_at` in PostgreSQL, updates the Argon2id hash, and **revokes all active `refresh_tokens` families** for that user + sets Redis revocation cutoff.
4. **Access & Refresh Token Lifecycle (`POST /v1/auth/refresh`, `POST /v1/auth/logout`, `POST /v1/auth/logout-all`, `GET/DELETE /v1/auth/sessions`, `DELETE /v1/account`):**
   - **Access JWT** lasts at most 15 minutes, capped at session `expires_at`. Ed25519 signs the token using `EdDSA` with `kid` for rotation. The only claims are `iss`, `sub` (user UUID), `sid` (session UUID), `did` (device UUID), `jti`, `iat`, `exp` and `aud=["payplan-api"]`. No email or financial data.
   - **Refresh Token:** **15-day maximum session lifetime**, opaque `32 B` CSPRNG token bound to `(user_id, device_id, session_id)`, stored as SHA-256 hash in `refresh_tokens`.
   - **Rotation & Reuse Detection:** Every `POST /v1/auth/refresh` atomically marks the presented token `rotated_at = now()` inside a row-locked `user_sessions` transaction and issues a new token in the same session family capped at the immutable 15-day session `expires_at`. If an already-rotated or revoked token is presented again, **all tokens in that session family are immediately revoked** and `401` is returned.
   - **Concurrent Device Sessions vs. Single-Active Backup Policy (`ADR-0001`):** Users may hold independent concurrent login sessions across devices (new logins do not automatically revoke older device sessions); single-active-device semantics apply only to E2E backup/restore coordination. Account deletion (`DELETE /v1/account`) deletes identity credentials immediately, revokes all sessions, and queues S3 backup erasure within the 30-day DPDP SLA (`NFR-13`).

### Admin Authentication & Authorization (`/admin/v1/*`)
- Completely separate `admin_users` identity table, separate session signing key (`aud="payplan-admin"`), mandatory TOTP 2FA verification, **30-minute session TTL** (`NFR-10`), CIDR IP allowlist middleware, and per-route RBAC (`super_admin`, `support`, `content`).

---

## 6. API Routing & Middleware Structure (`chi/v5`)

Retain [router.go](../../backend/internal/httpapi/router.go) conventions and expand cleanly:

```text
Middleware Chain (All Routes):
  SecurityHeaders -> ServerRequestID -> AccessLogger and panic recovery

Endpoints:
  GET  /healthz                          # Liveness (process up; retained verbatim)
  GET  /readyz                           # Readiness (Postgres + Redis ping with timeout)

  Route Group /v1                        # CORS -> trusted IP -> subnet limiter -> MaxBytesReader (1 MiB)
    /auth
      POST /register                     # Strict IP + email Redis rate limit
      POST /login                        # Strict IP + email Redis rate limit
      POST /google                       # Credential Manager ID token exchange
      POST /verify-email                 # Single-use verification link redemption
      POST /resend-verification          # Uniform response + strict rate limit
      POST /forgot-password              # Uniform 202 + strict rate limit
      POST /reset-password               # Single-use reset + revokes all refresh families
      POST /refresh                      # Atomic 15-day refresh token rotation + reuse detection
      POST /logout         [UserAuth]    # Revokes current session family + sets Redis cutoff
      POST /logout-all     [UserAuth]    # Revokes all user session families + sets Redis cutoff
      GET  /sessions       [UserAuth]    # Lists active non-expired sessions
      DELETE /sessions/{id} [UserAuth]   # Revokes a specific session
    /account               [UserAuth]
      GET    /profile                    # User profile metadata (non-financial)
      PATCH  /profile                    # Update allowed non-financial profile preferences
      POST   /link-google                # Explicit Google OIDC linking with ownership proof
      DELETE /                           # DPDP account & backup deletion (NFR-13)
    /backups               [UserAuth + Plus/Pack Entitlement]
      POST /upload-url                   # Issues short-lived S3 PUT URL for E2E ciphertext
      POST /complete                     # Records backup_objects metadata after upload
      GET  /latest                       # Lists metadata + issues short-lived S3 GET URL
    /entitlements          [UserAuth]
      POST /verify-play                  # Server-side Google Play purchase verification (FR-97)
      GET  /status                       # Current tier, trial & active pack state
    /config
      GET  /manifest                     # Public/ETag-cached signed parser rules & feature flags
    POST /webhooks/play                  # Signed Google Play Pub/Sub RTDN receiver

  Route Group /admin/v1                  # CORS (Admin Web origin only) -> AdminIPAllowlist -> AdminAuth (2FA + 30m)
    POST /auth/login                     # Public within AdminIPAllowlist; issues challenge or 2FA session
    POST /auth/logout      [AdminAuth]
    GET  /metrics/summary  [AdminAuth: support|super_admin]   # Aggregate counts only (FR-72/73)
    GET  /users            [AdminAuth: support|super_admin]   # Account metadata lookup only (no amounts)
    POST /users/{id}/force-logout [AdminAuth + Audit]
    POST /users/{id}/block        [AdminAuth: super_admin + Audit]
    POST /config/publish   [AdminAuth: content|super_admin + Audit]
    GET  /audit-logs       [AdminAuth: super_admin]
```

---

## 7. Privacy & Security Boundaries

1. **Zero Money Data on Server (`ADR-0001`, `FR-72`):** Backend database structs, JSON DTOs, `slog` fields, and `/admin/v1/*` handlers strictly exclude transaction amounts, merchant names, SMS bodies, account last-4 digits, goals, and balances.
2. **Contract Verification (`ADR-0002` `T-8`):** Automated contract tests assert no `/admin/v1/*` schema or response payload exposes individual user financial fields.
3. **E2E Backup Opacity:** Backup uploads go directly from Android (Tink AEAD ciphertext) to S3 via presigned URLs; backend never buffers encrypted backup bodies or handles unencrypted data keys.
4. **Secret & Log Scrubbing:** `AccessLogger` and error handlers never log `Authorization`, `password`, `id_token`, `refresh_token`, `email_action_token`, or raw emails on failures.
5. **Transport & Web Protection:** API runs behind TLS 1.2 (AEAD-only) / TLS 1.3; mobile [network_security_config.xml](../../mobile/android/app/src/main/res/xml/network_security_config.xml) blocks cleartext traffic and will add the production API host certificate pin once provisioned.
6. **Admin Isolation:** `admin-web` hits only `/admin/v1/*` with strict origin CORS, `Cache-Control: no-store`, 30-min sessions, TOTP 2FA, IP allowlist, and immutable `audit_logs`.

---

## 8. Scalability & Future Module Separation

- **Horizontal API Scaling:** All V1 request handling is stateless in Go (`chi`), backed by pooled Postgres connections (`pgxpool`), Redis (`go-redis`), and S3 pre-signed direct-to-object transfers (no large backup bytes pass through API server RAM/network).
- **Clean Extraction Seams:** Because each module (`identity`, `backup`, `entitlements`, `configdist`, `admin`) communicates exclusively through Go port interfaces and owns distinct PostgreSQL tables:
  - **V2 Cloud Assistant (`ADR-0001` §2.6):** Can be added as a new `assistant` module importing `payplan/engine` and calling `entitlements.EntitlementChecker`, or run as a dedicated service later.
  - **High-Throughput Blobs / Workers:** Async retention cleanup (DPDP 30-day S3 purge) or RTDN processing can move into a separate worker binary under `cmd/worker/` sharing `internal/*` packages with zero domain rewrites.

---

## 9. Outdated Decisions & Artifacts Requiring Revision

The repository currently retains phone + SMS OTP + MSG91 assumptions from earlier planning. The following items require explicit update when executing the backend/auth phases:

| Artifact | Outdated Decision / Code | Required Revision |
| :--- | :--- | :--- |
| [docs/srs.md](../srs.md) (§1.2, §1.5, §3, `FR-1`, `NFR-9`, §6.1, `D-4`) | Sign-up/login via Indian mobile number + SMS OTP via MSG91; store phone numbers as HMAC-SHA256 | Replace SMS OTP / MSG91 (`D-4`) with **Email/Password (Argon2id + email links) & Google OIDC**; retain optional-login guarantee (`FR-1`) |
| [docs/adr/0001-architecture.md](../adr/0001-architecture.md) (§2 items 4 & 7) | Postgres holds phone HMAC-SHA256; `OTPSender` interface (MSG91) | Replace phone HMAC-SHA256 with canonical email + Google `sub`; replace `OTPSender` with `EmailSender` interface (verification & reset links) |
| [docs/adr/0002-threat-model.md](../adr/0002-threat-model.md) (§1, `T-4`, `T-6`, `B6`) | Phone PII, MSG91 toll-fraud/SMS-pumping (`T-4`), `PAYPLAN_PHONE_HMAC_KEY` | Update `T-4`/`T-6`/`B6` for Argon2id credential stuffing throttling, email-enumeration resistance, hashed single-use email tokens, and `EmailSender` boundary |
| [.env.example](../../.env.example) | Removed obsolete `PAYPLAN_OTP_PROVIDER`, `PAYPLAN_MSG91_AUTH_KEY`, `PAYPLAN_PHONE_HMAC_KEY` in **B02.2** | Replaced with typed DB/Redis/HTTP/security placeholders; auth secrets (`JWT`, `Google OIDC`, `EmailSender`) to be added in B06–B09 |
| [mobile/src/core/auth/gateway.ts](../../mobile/src/core/auth/gateway.ts), [SignInScreen.tsx](../../mobile/src/features/auth/screens/SignInScreen.tsx), [OtpScreen.tsx](../../mobile/src/features/auth/screens/OtpScreen.tsx), [useSignIn.ts](../../mobile/src/features/auth/hooks/useSignIn.ts), [useOtp.ts](../../mobile/src/features/auth/hooks/useOtp.ts) | 10-digit mobile + 6-digit OTP flow (`requestOtp`, `verifyOtp`, hardcoded `'123456'` dev stub), discards `Session.idToken` | Replace phone/OTP screens & gateway methods in **Phase 3 (Authentication)** with Email/Password + verification/reset links + real backend token exchange & encrypted session storage alongside existing Google Credential Manager |
