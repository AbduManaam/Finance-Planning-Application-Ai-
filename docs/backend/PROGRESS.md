# PayPlan backend progress

## 21 December 2026 · Phase 2 · B07.3

- **Scope** — Mounted `POST /v1/auth/login` and `POST /v1/auth/refresh` on the existing Chi router. Reused B06 password verification and B07 session/JWT services. Only committed results reach the client. Login returns its profile snapshot and session. Refresh returns `session_id` and rotated credentials. Both require the original installation UUID and return no-store headers. No schema or cryptographic changes.
- **Enforcement** — Retained login quotas. Refresh charges 60 per subnet and 30 per family per five minutes using a server-resolved ID. Redis enforcement fails closed. `Module.UserAuth` accepts a single Bearer header, verifies the JWT and checks the account, credential revision, session and device together in PostgreSQL before attaching `identity.AuthContext`. A valid signature cannot override revocation. No production test route was added.
- **Tests** — 13 focused HTTP integrations passed. `go test -p 1 -count=1 -v ./...` passed 141 top-level tests including 70 integrations with disposable PostgreSQL 16 and Redis 7, zero skips. Covered real password checks, unverified and disabled accounts, replay across instances, expiry, identity mismatches, revoked but valid JWTs, quotas, dependency outages, redaction, registration, health and readiness. A separate temporary test validated six live login and refresh request/response pairs against OpenAPI 3.1 in memory.
- **Checks** — Changed-file gofmt, `go vet ./...`, `go build ./...`, Linux `go build -race ./...` and `go test -p 1 -race -count=1 ./...` passed. Scoped lint passed after addressing documentation, naming, wire spelling and fixture findings. Module verification and govulncheck passed.
- **GO for B08 development** — Offline Gitleaks found no leaks in modified and untracked files. Production-mode tests used generated keys, including invalid device-key rejection. Deployment secrets were absent from this shell. Validate real key provisioning, shared rate-limit and device secrets, clock synchronisation and HTTPS ingress before release. A trusted TLS terminator must overwrite X-Forwarded-Proto. Test-only protected handlers exercised the middleware. The current grant query accepts password sessions only. B08 must add explicit provider eligibility checks for Google sessions. New registrations remain unverified pending B09.

### B07.3 files relative to the repository root

- Added `backend/internal/identity/auth_http.go`, `backend/internal/identity/authorization.go`, `backend/cmd/api/auth_http_integration_test.go`, `backend/cmd/api/auth_limits_integration_test.go` and `backend/cmd/api/authorization_integration_test.go`.
- Updated `backend/cmd/api/main.go`, `backend/cmd/api/authentication_integration_test.go`, `backend/internal/identity/module.go`, `backend/internal/identity/session_store.go`, `backend/internal/httpapi/errors.go` and `backend/internal/httpapi/limits.go`.
- Updated `docs/backend/04-api-authentication.md`, `docs/backend/05-security-caching.md`, `docs/backend/openapi.v1.yaml` and `docs/backend/PROGRESS.md`. The B07.1 and B07.2 changes remain local.

## 21 December 2026 · Phase 2 · B07.2

- **Scope** — Added internal password session creation and refresh rotation on top of the local B07.1 work. Reused the existing migrations, identity store, clock, Redis client and unchanged JWT signer. No public login or refresh handlers.
- **Issuance** — Under lock, verify account eligibility, credential timestamp and a private proof bound to the authenticated user and password hash. Resolve an active installation by user and HMAC of its UUIDv4. Store only SHA-256 of each opaque 32-byte random credential in its canonical base64url representation. Access tokens remain capped at the original 360-hour session deadline.
- **Concurrency** — Lock user, credential, device, session and token in order. Rotation consumes the parent and inserts its child atomically. Reuse, including a retry after a lost response, commits family revocation and an audit event before returning the replay error. Redis receives only a bounded session denial. The older account-wide replay marker would have affected unrelated sessions.
- **Verification** — 10 focused tests passed. `go test -p 1 -count=1 -v ./...` passed 128 top-level tests including 57 integrations, zero skips, with disposable PostgreSQL 16 and Redis 7. Verified two independent pools, concurrent block and revision updates, device ownership, immutable expiry, replay, signing and persistence rollback, audit redaction and outages. Random-source failure was injected at the generator boundary.
- **Checks** — Resolved an unused import during test construction and a goimports finding. Changed-file gofmt, `go vet ./...`, `go build ./...`, scoped lint, `go mod verify`, govulncheck and Gitleaks passed. Linux `go build -race ./...` and `go test -p 1 -race -count=1 ./...` passed against separate disposable PostgreSQL and Redis instances.
- **GO for B07.3** — Keep public login and refresh disabled pending the next approved integration step.
- **Operational risks** — Share one distinct, stable `PAYPLAN_DEVICE_HMAC_KEY` across production replicas. Changing it invalidates installation bindings. Production secret provisioning and clock synchronisation remain untested. Future reset writers must advance the password revision and revoke sessions atomically. B07.3 must query authoritative PostgreSQL state before granting access. Public endpoints still need their own fail-closed abuse controls.

### B07.2 files relative to the repository root

- Added `backend/internal/identity/sessions.go`, `backend/internal/identity/session_store.go`, `backend/internal/identity/sessions_test.go`, `backend/internal/platform/redis/revocation.go`, `backend/cmd/api/session_integration_test.go` and `backend/cmd/api/session_failure_integration_test.go`.
- Updated `.env.example`, `backend/cmd/api/main.go`, `backend/cmd/api/middleware_integration_test.go`, `backend/internal/identity/authenticate.go`, `backend/internal/identity/authentication_store.go` and `backend/internal/identity/module.go`.
- Updated `docs/backend/03-database.md`, `docs/backend/04-api-authentication.md`, `docs/backend/05-security-caching.md` and `docs/backend/PROGRESS.md`.

## 21 December 2026 · Phase 2 · B07.1

- **Scope** — Added `tokens.Service` and wired it into API startup and identity on base `c8a9c0d`. No route, schema, refresh-token, email, OAuth or mobile changes. Verification returns claims only. B07.3 must confirm every grant in PostgreSQL.
- **Profile** — Ed25519 with `golang-jwt/jwt/v5`, fixed EdDSA method, strict header and exactly the eight requested claims. The older design included `nbf`. B07.1 uses `iat <= now < exp` with no grace and caps expiry at the earlier of 900 seconds after issuance and the whole-second session deadline.
- **Configuration** — Production API startup requires all four `PAYPLAN_JWT_*` settings in `.env.example`. Publish both public keys before switching signers and retain the old public key at least 16 minutes after last use. See [rotation instructions](04-api-authentication.md#api-startup-and-rotation). Only development and testing can omit all four settings for a process-local key. Restarting loses that key.
- **Verification** — Eight focused token tests passed with 94.7% statement coverage, including 128 concurrent calls, retirement, malformed keys and tokens, tampering, invalid claims, redaction and exact expiry boundaries. Production startup rejected an empty signing key. `go test -p 1 -count=1 -v ./...` passed 118 top-level tests including 49 integrations using disposable PostgreSQL 16 and Redis 7, zero skips.
- **Checks** — Changed Go files passed gofmt. `go vet ./...`, `go build ./...`, `go mod tidy -diff`, `go mod verify`, govulncheck and Gitleaks passed. Scoped lint passed after correcting the new tests. Full lint still reports three G101 test URL findings and five spelling findings in unchanged files.
- **Linux** — The first runner lost its module proxy connection before compilation. Retrying with a read-only download cache passed `go build -race ./...` and `go test -p 1 -race -count=1 ./...` against isolated PostgreSQL and Redis.
- **GO for B07.2** — Keep public login disabled. Future issuance must supply the authoritative session deadline. Rotation was tested across independent service instances. Production secret provisioning, clock synchronisation and rolling restarts remain unverified.

### B07.1 files relative to the repository root

- Added `backend/internal/platform/tokens/access.go`, `backend/internal/platform/tokens/keys.go`, `backend/internal/platform/tokens/access_test.go` and `backend/internal/platform/tokens/keys_test.go`.
- Updated `.env.example`, `backend/go.mod`, `backend/go.sum`, `backend/cmd/api/main.go`, `backend/cmd/api/middleware_integration_test.go`, `backend/internal/identity/module.go`, `docs/backend/02-architecture.md`, `docs/backend/04-api-authentication.md` and `docs/backend/PROGRESS.md`.

## 20 December 2026 · Phase 2 · B06.3

- **Scope** — Added `identity.PasswordAuthenticator` locally on `feat/task-10-refine-home-navigation` at `ac53661` with B06.1–B06.2 preserved. No migration or public login route. No JWT, session, OAuth, email delivery or mobile changes.
- **Decisions** — Login accepts 1–128 UTF-8 code points per OpenAPI. Registration still requires 10–128. Missing, deleted, Google-only and corrupt credentials use a dummy Argon2id verification under the same two-slot limit. Wrong passwords return the same generic error. Only a match can reveal a blocked or unverified state. PostgreSQL rechecks account and credential state under locks and commits a minimal audit event before success.
- **Limits** — Redis checks 15 attempts per subnet per five minutes and eight per canonical email per 15 minutes before database access or hashing. Email cooldown doubles from one second after the third admission. Redis, database and audit failures deny authentication. See `05-security-caching.md` for details.
- **Verification** — 14 focused tests passed. `go test -p 1 -count=1 -v ./...` passed 109 top-level tests including 49 integrations, zero skips, using disposable PostgreSQL 16.14 and Redis 7.4.9. Verified generic denials, audit redaction, concurrent authentications, a block committed during verification, quota windows, outages, registration regression and a 404 on the login path.
- **Checks** — Corrected an unused test import and two test assertions flagged by lint. Repeated focused tests, gofmt, `go vet ./...`, `go build ./...` and Gitleaks. All passed, as did focused lint, `go mod verify` and govulncheck. Full lint still reports the eight unrelated findings in unchanged files.

- **Linux** — The first race runner disconnected. A fresh Docker run passed `go build -race ./...` and `go test -p 1 -race -count=1 ./...` with isolated PostgreSQL and Redis. Both temporary services were removed.
- **GO for B07** — Keep public login disabled until session issuance is available. Recheck account eligibility and password revision within the issuance transaction. Dummy checks share the real Argon2 cost and concurrency limit. Production timing distributions and cooldown tuning remain unverified.

### B06.3 files relative to the repository root

- Added `backend/internal/identity/authenticate.go`, `backend/internal/identity/authentication_store.go`, `backend/internal/identity/authenticate_test.go`, `backend/cmd/api/authentication_integration_test.go`
- Updated `backend/internal/identity/register.go`, `backend/internal/platform/password/password.go`, `backend/internal/platform/password/password_test.go`, `backend/internal/platform/redis/ratelimit.go`, `backend/internal/platform/redis/ratelimit_test.go`, `backend/internal/platform/redis/ratelimit_integration_test.go`
- Updated `docs/backend/04-api-authentication.md`, `docs/backend/05-security-caching.md`, `docs/backend/PROGRESS.md`

## 20 December 2026 · Phase 2 · B06.2

- **Scope** — Local on `feat/task-10-refine-home-navigation` at `ac53661` with B06.1 preserved. Added only `POST /v1/auth/register`. No migration, login, JWT, OAuth, mail delivery or mobile changes.
- **Behaviour** — Strict JSON and canonical email validation, unmodified 10–128 code-point passwords and optional `en`/`ml`/`hi` locale. Every admitted request hashes before PostgreSQL checks uniqueness. New, existing and Google-only accounts receive identical message-only 202 responses. No link, credential or session is issued to the caller. New accounts stay unverified. Existing accounts are unchanged.
- **Safety** — Redis enforces five per subnet per hour, a 60-second cooldown and three per canonical email per day before hashing. Denials return 429 with Retry-After. Missing enforcement and saturated hash slots return 503. Email quota keys support 320 multibyte code points. Account, credential and minimal registration audit writes share a transaction. The optional B09 preparation hook is disabled.
- **Verification** — 16 focused tests and `go test -p 1 -count=1 -v ./...` passed (102 top-level tests, 43 integrations, zero skips) with isolated PostgreSQL 16.14 and Redis 7.4.9. Across two API instances, eight concurrent requests for the same canonical address produced one 202, seven 429s and one account. Forced preparation and audit failures left no partial records. A temporary loopback HTTP test validated all eight response schemas against OpenAPI.
- **Checks** — Changed-file gofmt, `go vet ./...`, `go build ./...`, `go mod verify`, focused lint, govulncheck and offline Gitleaks passed. Full lint reports three G101 warnings on synthetic test URLs and five spelling findings in unchanged files.

- **Linux** — `go build -race ./...` and `go test -p 1 -race -count=1 ./...` passed with both live services. Disposable containers removed.
- **GO for B06.3** — Keep the verified-email gate for future login. B09 must prepare challenges inside the transaction and dispatch after commit. Before release, provision audit partitions and size memory and quotas under realistic load. Quotas can be consumed even if a later step fails. Uniform responses and equal Argon2 work were checked, not production timing distributions.

### B06.2 files relative to the repository root

- Added `backend/internal/identity/register.go`, `backend/internal/identity/register_test.go`, `backend/cmd/api/register_integration_test.go`
- Updated `backend/cmd/api/main.go`, `backend/internal/identity/module.go`, `backend/internal/identity/module_test.go`, `backend/internal/identity/store.go`, `backend/internal/httpapi/limits.go`, `backend/internal/platform/redis/ratelimit.go`
- Updated `docs/backend/04-api-authentication.md`, `docs/backend/05-security-caching.md`, `docs/backend/PROGRESS.md`

## 20 December 2026 · Phase 2 · B06.1

- **Scope** — Local work on `feat/task-10-refine-home-navigation` at `ac53661`. B05.1 and B05.2 are committed in that checkpoint. No migration, endpoint, Redis or mobile changes.
- **Storage** — `identity.NewStore` uses the existing PostgreSQL pool. Canonical email and ID lookups exclude deleted users. `CreateWithPassword` takes a digest and atomically inserts the user and credential under a five-second deadline. A missing credential is a distinct internal outcome. B05.2 emits generic errors without SQL, credentials or email. Database outages and hashing saturation map to 503.
- **Passwords** — `password.Hash`, `Parse` and `Digest.Verify` use x/crypto v0.59.0, Argon2id v19, 65,536 KiB, three iterations, two lanes, a random 16-byte salt and a 32-byte key. Only canonical PHC at that cost is accepted. Constant-time comparison, 10–128 UTF-8 code points and two shared in-flight slots per process. No plaintext queue. Callers own clearing input bytes.
- **Live verification** — 13 focused tests and `go test -p 1 -count=1 -v ./...` passed (94 top-level tests, 38 integrations, zero skips) with isolated PostgreSQL 16.14 and Redis 7.4.9. Six concurrent creates produced one account and one credential. Forced credential failure rolled back the user. Tests covered Google-only, blocked and deleted accounts, closed pools, malformed and excessive-cost hashes, salts, concurrency and redaction.
- **Checks** — Changed-file gofmt, `go vet ./...`, `go build ./...`, `go mod verify`, govulncheck and Gitleaks passed. Fixed new lint findings for exported comments and explicit digest JSON redaction. Full lint still reports only the eight pre-existing findings listed under B05.1.
- **Benchmark** — Go 1.27.5 on Windows amd64, Ryzen 5 5500U. Separate test processes with `-benchmem -benchtime=10x`. Hash averaged 118.45 ms, verify 110.70 ms, two simultaneous hashes 141.16 ms per pair. Allocations were about 64 MiB per operation or 128 MiB per pair. Peak process working sets were 173.57, 137.38 and 329.68 MiB respectively. Size deployment memory using workload measurements. The two-slot limit bounds active Argon2 workspaces only.

- **Linux** — `go build -race ./...` and `go test -p 1 -race -count=1 ./...` passed with the live services. Both disposable containers were removed.
- **GO for B06.2** — Repository and password primitives are ready for service integration. Keep endpoint validation, anti-enumeration behaviour, verified-email checks and production sizing for the appropriate follow-up tasks. No authentication routes were added.

### B06.1 files relative to the repository root

- Added `backend/internal/identity/store.go`, `backend/internal/identity/store_test.go`, `backend/internal/platform/password/password.go`, `backend/internal/platform/password/password_test.go`, `backend/internal/platform/postgres/availability.go`, `backend/internal/platform/postgres/identity_repository_integration_test.go`
- Updated `backend/go.mod`, `backend/go.sum`, `backend/internal/httpapi/errors.go`, `backend/internal/httpapi/json_test.go`, `docs/backend/PROGRESS.md`

## 20 December 2026 · Phase 1 · B05.2

- **Scope** — Local changes on top of uncommitted B05.1 at `8ca3f1b`. Added `DecodeJSON[T]`, `Validator`, `WriteJSON` and `WriteError`. Chi routing, CORS, quotas, body limits and panic recovery share one safe error envelope. Probe bodies and dependency checks are unchanged.
- **Contract** — One strict UTF-8 JSON object per body. Missing Content-Type or invalid structure returns 400, unsupported media 415, and field validation 422 with schema names and fixed reasons. Errors include the server request ID. Database details stay private. Connection and availability failures map to 503. Unknown errors, duplicate rows and missing rows default to 500.
- **Tests** — Nine focused tests passed with `go test -p 1 -count=1 -run 'Test(IntegrationHTTP|JSON|APIError|Middleware)' ./internal/httpapi ./cmd/api`. Full `go test -p 1 -count=1 -v ./...` passed 83 top-level tests including 33 integrations, zero skips, with isolated PostgreSQL 16.14 and Redis 7.4.9. Live Redis covered concurrent 404/429 responses, fail-closed 503 and recovery. A separate temporary test verified redaction of a real PostgreSQL input error. Six HTTP responses matched ErrorEnvelope. YAML parsing and all 151 local references passed across 16 draft API operations.
- **Checks** — Changed Go files passed gofmt. `go vet ./...`, `go build ./...`, `go mod verify`, govulncheck and changed-line lint passed after correcting two new comment spellings. Full lint still flags the eight B05.1 backlog items below.
- **Limits** — JSON routes are test-only until B06. Keep handlers behind the body cap, use tagged structs with explicit presence checks, and validate before side effects. Endpoint-specific normalisation, public account outcomes and anti-enumeration tests remain pending. No authentication, database, Redis platform or mobile changes.

- **Linux** — Docker passed `go build -race ./...` and `go test -p 1 -race -count=1 ./...` with both live services. Disposable containers removed.
- **GO for B06** — The HTTP foundation is ready. Start authentication only under separate approval.

### B05.2 files relative to the repository root

- Added `backend/internal/httpapi/errors.go`, `backend/internal/httpapi/json.go`, `backend/internal/httpapi/validation.go`, `backend/internal/httpapi/json_test.go`
- Updated `backend/internal/httpapi/router.go`, `backend/internal/httpapi/middleware.go`, `backend/internal/httpapi/cors.go`, `backend/internal/httpapi/limits.go`, `backend/cmd/api/middleware_integration_test.go`
- Updated `docs/backend/04-api-authentication.md`, `docs/backend/openapi.v1.yaml`, `docs/backend/PROGRESS.md`

## 20 December 2026 · Phase 1 · B05.1

- **Revision** — Local changes on `feat/task-10-refine-home-navigation` at `8ca3f1b`. B04.1–B04.3 are committed in that checkpoint. The Redis client, limiter, PostgreSQL implementation and mobile code are unchanged.
- **Behaviour** — Server-generated IDs, safe structured request logs, panic containment and security headers cover all routes. Only `/v1` receives exact-origin CORS, trusted address resolution, the Redis subnet limiter and bounded request bodies, in that order. Quota denials return 429 with rounded-up Retry-After. Unavailable enforcement returns 503 by default. Probes retain their previous response bodies and dependency behaviour.
- **Configuration** — Production serve requires `PAYPLAN_RATE_LIMIT_KEY` (standard base64 of 32 random bytes) shared across replicas. Local defaults use an ephemeral key. CORS and proxy trust default off. Configure approved origins and narrow ingress CIDRs before enabling either. See `.env.example` and `docs/backend/05-security-caching.md` §1.3.
- **Limits** — The initial 60 requests/minute per /24 or /56 is configurable and needs tuning for shared mobile networks. Unknown-length bodies are buffered up to the configured cap (1 MiB default). HTTP integration tests use production enforcement settings with isolated loopback Redis, without production TLS or a live reverse proxy.
- **Verification** — Ten focused tests passed. Two API instances admitted exactly 6 of 24 concurrent attempts despite forged forwarding headers. A paused Redis produced 503 and recovery restored access. With Redis 7.4.9, PostgreSQL 16.14 and the exclusive test settings below, `go test -p 1 -count=1 -v ./...` passed 77 top-level tests including 33 integration tests with zero skips. Linux Docker passed `go test -p 1 -race -count=1 ./...` before a test-only error comparison fix. Repeated the native tests after that fix. Changed-file gofmt and lint, `go vet ./...`, `go build ./...`, `go mod verify` and govulncheck passed.
- **Separate lint backlog** — Full lint still reports three G101 warnings for pre-existing synthetic URL fixtures in `internal/config/config_test.go` and five UK spelling findings in `internal/platform/postgres`. No baseline suppressions or unrelated edits.
- **GO for B05.2** — Continue with strict JSON decoding, content-type validation and consistent API errors on a separate prompt. Authentication, JWT and endpoint-specific policies remain pending.

### B05.1 files relative to the repository root

- `.env.example`, `backend/cmd/api/main.go`, `backend/cmd/api/main_test.go`, `backend/cmd/api/main_integration_test.go`, `backend/cmd/api/middleware_integration_test.go`
- `backend/internal/config/config.go`, `backend/internal/config/config_test.go`, `backend/internal/config/http_security.go`, `backend/internal/config/http_security_test.go`
- `backend/internal/httpapi/router.go`, `backend/internal/httpapi/router_test.go`, `backend/internal/httpapi/cors.go`, `backend/internal/httpapi/limits.go`, `backend/internal/httpapi/middleware.go`, `backend/internal/httpapi/middleware_test.go`
- `docs/backend/02-architecture.md`, `docs/backend/04-api-authentication.md`, `docs/backend/05-security-caching.md`, `docs/backend/PROGRESS.md`

## 20 December 2026 · Phase 1 · B04.3

- **Revision** — B04.1–B04.3 share one checkpoint on `feat/task-10-refine-home-navigation` based on `320fc12`. B04.1 and B04.2 Redis source and test hashes matched before and after B04.3.
- **Files** — Added `backend/internal/platform/redis/ratelimit.go`, `backend/internal/platform/redis/ratelimit_test.go` and `backend/internal/platform/redis/ratelimit_integration_test.go`. Updated `docker-compose.yml`, `docs/backend/02-architecture.md`, `docs/backend/05-security-caching.md` §1.3–1.4 and this `docs/backend/PROGRESS.md`.
- **Implementation** — Redis server time, atomic Lua sliding window, HMAC-protected identifiers, configurable limits, expiry, capacity and retry delay. The limiter has a 250 ms Redis deadline. Production denies on failure. Development/testing can explicitly enable bounded per-instance fallback. Local Compose sets 256 MiB and `noeviction`.
- **Live tests** — All ten limiter tests passed twice with Redis 7.4.9. Two clients admitted exactly 12 of 48 simultaneous requests. Tests covered driver retries, policy and subject isolation, sliding expiry, capacity, privacy, both failure policies and recovery. Use both test URLs, disposable Redis, `PAYPLAN_TEST_REDIS_EXCLUSIVE=1` and `-p 1` as described below.
- **Regression** — Go 1.27.5 with PostgreSQL 16.14 and Redis 7.4.9 passed `go test -p 1 -count=1 -v ./...` (67 top-level tests, 31 integration tests, zero skips). Redis gofmt and lint, `go vet ./...`, `go build ./...`, `go mod verify`, govulncheck and `docker compose config --quiet` passed. Fixed one test-only integer conversion warning. Full lint still reports eight existing findings in config and PostgreSQL.
- **Risks** — A timeout can consume a slot. Multiple policies are independent. Redis data loss or HMAC key rotation resets quotas. Capacity exhaustion denies new subjects. Review production sizing, persistence and Redis script permissions before rollout. No HTTP or authentication changes.
- **GO for B05** — Linux Docker passed `go test -p 1 -race -count=1 ./...` on all backend packages. B05 must wire a shared 32-byte deployment secret, trusted client addresses and static policies. Distinguish exhausted quotas (429 with rounded-up Retry-After) from unavailable enforcement (503). This decision covers middleware development only.

## 20 December 2026 · Phase 1 · B04.2

- **Revision** — B04.2 preserved the B04.1 client, configuration and readiness behaviour.
- **Files** — Added `backend/internal/platform/redis/cache.go`, `backend/internal/platform/redis/cache_test.go` and `backend/internal/platform/redis/cache_integration_test.go`. Updated `docs/backend/05-security-caching.md` and `docs/backend/PROGRESS.md`.
- **Contract** — Typed public JSON values, namespaced opaque IDs, mandatory TTL, 250 ms per Redis operation, explicit deletion and cache-aside fallback. A conditional fill protects a successful delete or newer write from a late source read. No application cache is enabled. PostgreSQL must confirm every protected grant. Redis can only provide negative revocation hints.
- **Checks** — Nine targeted tests passed twice, including corrupt data, concurrent operations, failed writes and outage recovery. On Go 1.27.5 with Redis 7.4.9 and PostgreSQL 16.14, `go test -p 1 -count=1 -v ./...` passed 57 top-level tests including 25 integration tests, zero skips. Linux Docker passed `go test -p 1 -race -count=1 ./...`. Redis gofmt, `go vet ./...`, `go build ./...` and Redis lint passed. Three initial cache lint findings were resolved. Full lint still reports the same eight config/PostgreSQL test fixture and spelling findings as B04.1.
- **Test isolation** — In `backend/`, set both test URLs described below. Set `PAYPLAN_TEST_REDIS_EXCLUSIVE=1` only for a disposable instance and use `-p 1`. The outage test pauses all clients for 1.5 seconds and skips without explicit opt-in.
- **Limits** — Future consumers must review public value schemas, bound source reads, allow single-key EVAL and handle failed invalidations. Stale entries can survive until expiry after a failed delete. Concurrent misses may independently query the source. Session and multi-instance authorisation tests belong to the later auth work.
- **Scope** — Public cache helpers only. Distributed abuse controls follow in B04.3.

## 20 December 2026 · Phase 1 · B04.1

- **Revision** — Existing B01–B03.3 work pushed as `320fc12` on `feat/task-10-refine-home-navigation`. Fetched `origin/main` at `d03f474`. Its backend, Compose and example configuration matched pre-checkpoint HEAD `2ee0871`.
- **Baseline** — Migration 0001 SHA-256 matched the handover. All 40 baseline tests passed against isolated PostgreSQL 16.14, including seven identity suites and the migration readiness gate. No skips. The reported B03 test container was absent. Audit partitions begin in the migration month and cover four months. Provisioning and partition maintenance remain open.
- **Behaviour** — Redis is optional in dev/test. Omission preserves PostgreSQL-only readiness. Invalid configuration blocks startup. Production requires verified TLS and credentials. A configured outage keeps liveness at 200 and readiness at 503 until a probe succeeds. Reject Redis URL query overrides, including `skip_verify`. Driver diagnostics are disabled process-wide to avoid raw replies in logs.
- **Verification** — Go 1.27.5, PostgreSQL 16.14 and authenticated Redis 7.4.9. Set `PAYPLAN_TEST_DATABASE_URL` and `PAYPLAN_TEST_REDIS_URL` to isolated services before testing in `backend/`. Both live suites skip when their URL is absent. `gofmt -l` on changed Go files, `go mod verify`, `go vet ./...`, `go build ./cmd/api`, `go test -count=1 ./...` and govulncheck passed. Verbose rerun counted 48 top-level passes, 19 integration tests and zero skips. Tested bad credentials, pool saturation/recovery, close, deadlines and redaction. Pausing Redis at startup and again at runtime produced 503 → 200 twice with no API restart. TLS settings were unit-tested. Live Redis used loopback without TLS.
- **Quality** — Pinned golangci-lint v2.15.0 reported zero issues on the diff. Full lint reported eight pre-existing findings (three G101 test URL fixtures and five UK spellings). Windows race linking failed on missing MinGW symbols. Linux Docker with Go 1.27.5 passed `go test -race -count=1 ./...` against both services. A separate Linux API process passed readiness and exited cleanly with code 0 on SIGTERM.
- **Scope** — Connectivity and readiness only. Cache helpers follow in B04.2.

### B04.1 files relative to the repository root

- `.env.example`, `backend/go.mod`, `backend/go.sum`
- `backend/cmd/api/main.go`, `backend/cmd/api/main_test.go`, `backend/cmd/api/main_integration_test.go`
- `backend/internal/config/config.go`, `backend/internal/config/config_test.go`
- `backend/internal/httpapi/router.go`, `backend/internal/httpapi/router_test.go`
- `backend/internal/platform/redis/redis.go`, `backend/internal/platform/redis/redis_test.go`
- `docs/backend/02-architecture.md`, `docs/backend/05-security-caching.md`, `docs/backend/PROGRESS.md`
