# PayPlan backend progress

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
