# PayPlan Backend & Auth Audit

- **Repository Audited:** `C:\Dev\PayPlan`
- **Local Branch / HEAD:** `feat/task-10-refine-home-navigation` @ `2ee0871` (clean working tree)
- **GitHub `origin/main`:** `d03f474` (`HEAD` is `3` commits ahead, `1` commit behind `origin/main` due to local/split PR #88 history)
- **Diff vs `origin/main` on Backend, Admin & Auth:** `0` file differences (`git diff origin/main --stat -- backend/ admin-web/ mobile/src/core/auth/ mobile/src/features/auth/ mobile/android/app/src/main/java/app/payplan/mobile/google/` is empty)

---

## 1. Summary Matrix

| Area | Status | Key Observations |
| :--- | :--- | :--- |
| Go HTTP Backend (`backend/`) | **Scaffold only** | `chi` router, `slog`, timeouts, graceful shutdown, and `GET /healthz`; verified `go vet` & `go test` pass |
| API Endpoints & Middleware | **Incomplete** | Only `/healthz`, `RequestID`, `Recoverer`, and 3 security headers exist; zero `/v1/*` or `/admin/v1/*` routes |
| PostgreSQL & Migrations | **Infra scaffold only** | [docker-compose.yml](../../docker-compose.yml) defines `postgres:16-alpine`; no `pgx`/driver, config, or SQL migrations in `backend/` |
| Redis & Caching | **Infra scaffold only** | [docker-compose.yml](../../docker-compose.yml) defines `redis:7-alpine`; no Redis client, config, or rate-limiter/OTP store |
| Backend Auth & Authz | **Missing** | No JWT, refresh rotation, Google ID token verifier, OTP/email auth, RBAC, 2FA, or audit logger in `backend/` |
| Mobile Auth Integration | **Partial / Simulated** | Real Android Credential Manager Google Sign-In works in debug/preview; phone OTP is stubbed; no server session exchange |
| Admin Backend Dependencies (`admin-web/`) | **Static shell only** | Static React notice screen only (`No user money data is ever shown here`); no API client or `/admin/v1/*` endpoints |

---

## 2. Existing Backend Source Code & Architecture (`backend/`)

### Implemented
- **Module & Toolchain:** [backend/go.mod](../../backend/go.mod) (`go 1.27.5`, single dependency `github.com/go-chi/chi/v5 v5.5.0`), [backend/go.sum](../../backend/go.sum).
- **Entrypoint & Lifecycle:** [backend/cmd/api/main.go](../../backend/cmd/api/main.go) configures JSON `slog`, sets HTTP server timeouts (`ReadHeaderTimeout: 5s`, `ReadTimeout: 15s`, `WriteTimeout: 30s`, `IdleTimeout: 60s`), and handles `SIGINT`/`SIGTERM` graceful shutdown bounded by `cfg.ShutdownTimeout`.
- **Configuration:** [backend/internal/config/config.go](../../backend/internal/config/config.go) and [backend/internal/config/config_test.go](../../backend/internal/config/config_test.go) parse `PAYPLAN_PORT` (default `:8080`, bounds `1–65535`) and `PAYPLAN_SHUTDOWN_TIMEOUT` (default `10s`).
- **Container & Tooling:** [backend/Dockerfile](../../backend/Dockerfile) uses a two-stage `golang:1.27.5-alpine` (`CGO_ENABLED=0`) build into `gcr.io/distroless/static-debian12:nonroot`. CI checks (`go vet`, `go test -race`, `golangci-lint`, `govulncheck`) are defined in [.github/workflows/ci.yml](../../.github/workflows/ci.yml) with rules in [.golangci.yml](../../.golangci.yml) and [Makefile](../../Makefile).

### Missing
- Application packages for persistence, caching, auth/sessions, encrypted backups (`S3` / `BlobStore`), remote config/parser-rule distribution, admin APIs, audit logging, or backend consumption of the shared `engine` module ([docs/adr/0001-architecture.md](../adr/0001-architecture.md)).

---

## 3. API Endpoints & Middleware

### Implemented
- [backend/internal/httpapi/router.go](../../backend/internal/httpapi/router.go) and [backend/internal/httpapi/router_test.go](../../backend/internal/httpapi/router_test.go):
  - `middleware.RequestID`
  - `middleware.Recoverer`
  - Custom `securityHeaders` (`X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`)
  - `GET /healthz` returning `200` `{"status":"ok"}`

### Missing
- `/readyz` readiness probe checking Postgres and Redis connectivity.
- All versioned application endpoints (`/v1/*`) and admin endpoints (`/admin/v1/*`).
- Structured HTTP access logging, panic-safe error envelopes, request body size limits (`http.MaxBytesReader`), CORS configuration for `admin-web`, rate-limiting middleware, user JWT authentication middleware, and admin RBAC/2FA/IP-allowlist middleware.

---

## 4. Database Configurations & Migrations

### Implemented
- Local container configuration in [docker-compose.yml](../../docker-compose.yml) (`postgres:16-alpine`, `127.0.0.1:5432`, named `pgdata` volume, `pg_isready` healthcheck) and [.env.example](../../.env.example) (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`).

### Missing
- PostgreSQL client dependency (e.g., `jackc/pgx/v5`), DSN/pool configuration in [backend/internal/config/config.go](../../backend/internal/config/config.go), healthchecks, and repository layer.
- Migration runner and SQL migration files for server tables specified across [docs/adr/0001-architecture.md](../adr/0001-architecture.md) and [docs/adr/0002-threat-model.md](../adr/0002-threat-model.md) (`users`, `devices`, `refresh_tokens`, `backup_metadata`, signed `config`, `admin_users`, append-only `audit_logs` with no `UPDATE`/`DELETE` grants, plus email/password credentials and verification/reset tokens).
- Note: On-device Room/SQLCipher schemas under `mobile/android/core-data/` are strictly client financial storage; per ADR-0001, the server database must never hold user money data.

---

## 5. Redis & Caching Implementations

### Implemented
- Local container configuration in [docker-compose.yml](../../docker-compose.yml) (`redis:7-alpine`, `127.0.0.1:6379`, password-enforced via `REDIS_PASSWORD`, `redis-cli ping` healthcheck) and [.env.example](../../.env.example).

### Missing
- Redis client library, connection config, and TLS/auth handling in `backend/`.
- Redis rate limiters (per-IP, per-account, per-device), OTP attempt/lockout enforcement (ADR-0002 T-4), short-lived token/revocation caches, and config cache layers.

---

## 6. Authentication & Authorization

### Implemented (Design / Placeholder Env Only)
- Architectural threat controls and contracts are specified in [docs/adr/0001-architecture.md](../adr/0001-architecture.md) and [docs/adr/0002-threat-model.md](../adr/0002-threat-model.md) (15-min access JWT, rotating device-bound refresh tokens with family reuse revocation, HMAC-SHA256 PII phone hashing, admin 2FA/IP-allowlist/30-min sessions).
- [.env.example](../../.env.example) contains commented placeholders for `# PAYPLAN_OTP_PROVIDER=fake`, `# PAYPLAN_MSG91_AUTH_KEY=`, and `# PAYPLAN_PHONE_HMAC_KEY=`.

### Missing
- All backend identity, authentication, session management, email/password registration/verification/recovery, Google OAuth Web client ID token verification, SMS/OTP delivery provider integration, key/HMAC verification, and authorization/RBAC logic.

---

## 7. Existing Mobile Authentication Integration

### Implemented
- **Android Credential Manager (Google Sign-In):**
  - [PayPlanGoogleSignInModule.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/google/PayPlanGoogleSignInModule.kt) (registered in [PayPlanPackage.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/PayPlanPackage.kt)) and [NativePayPlanGoogleSignIn.ts](../../mobile/src/core/specs/NativePayPlanGoogleSignIn.ts) invoke Android `CredentialManager` (`GetSignInWithGoogleOption`) and return `{ status, email, idToken, errorType }`.
  - [mobile/src/core/auth/google.ts](../../mobile/src/core/auth/google.ts) wires `GOOGLE_WEB_CLIENT_ID` (`571474804601-a6m67pu2cdlo997v5g2cuaerfm8osab3.apps.googleusercontent.com`; setup documented in [docs/google-sign-in-setup.md](../google-sign-in-setup.md)) and normalizes Credential Manager outcomes.
- **Auth UI & Local State Tests:**
  - [SignInScreen.tsx](../../mobile/src/features/auth/screens/SignInScreen.tsx), [OtpScreen.tsx](../../mobile/src/features/auth/screens/OtpScreen.tsx), [useSignIn.ts](../../mobile/src/features/auth/hooks/useSignIn.ts), and [useOtp.ts](../../mobile/src/features/auth/hooks/useOtp.ts), plus [gateway.test.ts](../../mobile/src/core/auth/gateway.test.ts), [google.test.ts](../../mobile/src/core/auth/google.test.ts), [variant.test.ts](../../mobile/src/core/auth/variant.test.ts), and [auth.test.tsx](../../mobile/src/features/auth/auth.test.tsx).
- **Network Transport Posture:** [network_security_config.xml](../../mobile/android/app/src/main/res/xml/network_security_config.xml) disables cleartext traffic (`cleartextTrafficPermitted="false"`) and restricts trust anchors to system CAs (certificate pinning deferred until backend host exists).

### Incomplete / Simulated / Missing
- **Simulated Gateway & Release Lock:** In [mobile/src/core/auth/gateway.ts](../../mobile/src/core/auth/gateway.ts), `devPreviewGateway` simulates OTP requests (`requestId: 'dev'`) and accepts hardcoded `'123456'`, while `unavailableGateway` returns `'unavailable'`. In [mobile/src/core/auth/index.ts](../../mobile/src/core/auth/index.ts) and [previewBuild.ts](../../mobile/src/core/auth/previewBuild.ts), release builds force `unavailableGateway`; Google Sign-In only runs in `__DEV__ || isPreview()`.
- **No Backend Exchange or Token Storage:** [useSignIn.ts](../../mobile/src/features/auth/hooks/useSignIn.ts) and [useOtp.ts](../../mobile/src/features/auth/hooks/useOtp.ts) call `onSignedIn()` / `onVerified()` and discard `r.value` (`Session`, including `idToken`). There is no backend HTTP client, no server token exchange, no encrypted token persistence, and no refresh/logout flow.

---

## 8. Admin Backend Dependencies (`admin-web/`)

### Implemented
- [admin-web/src/App.tsx](../../admin-web/src/App.tsx), [admin-web/src/main.tsx](../../admin-web/src/main.tsx), and [admin-web/src/App.test.tsx](../../admin-web/src/App.test.tsx) render a static shell asserting the privacy boundary (`"Totals and configuration only. No user money data is ever shown here."`).
- Build/test/lint tooling configured in [admin-web/package.json](../../admin-web/package.json), [admin-web/vite.config.ts](../../admin-web/vite.config.ts), [admin-web/tsconfig.json](../../admin-web/tsconfig.json), and [admin-web/eslint.config.js](../../admin-web/eslint.config.js). (`admin-web/node_modules` is not currently installed in this workspace.)

### Missing
- No HTTP client, authentication/session/2FA flow, environment API base URL config, or views consuming `/admin/v1/*` endpoints.
- Corresponding `/admin/v1/*` routes, admin RBAC middleware, and contract tests (asserting admin endpoints never return individual user money records per FR-72 / ADR-0002 T-8) are not yet implemented in `backend/`.
