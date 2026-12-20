# B01.6 — Backend Foundation Implementation Checklist (B02–B14)

- **Status:** Actionable Execution Plan (Phase 2 — Backend Foundation)
- **Prerequisite Specs:** [01-audit.md](./01-audit.md), [02-architecture.md](./02-architecture.md), [03-database.md](./03-database.md), [04-api-authentication.md](./04-api-authentication.md), [openapi.v1.yaml](./openapi.v1.yaml), [05-security-caching.md](./05-security-caching.md)

---

## 1. Dependency-Ordered Implementation Plan (B02–B14)

| Step | Scope & Files | Dependencies | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **B02** | **Configuration, `.env.example`, & Platform Wiring**<br>Extend `backend/internal/config` for `DATABASE_URL`, `REDIS_URL`, `PAYPLAN_JWT_*`, `PAYPLAN_DEVICE_HMAC_KEY`, `PAYPLAN_GOOGLE_WEB_CLIENT_ID`, `PAYPLAN_EMAIL_*`. Clean `.env.example` (remove MSG91/OTP placeholders). | B01 | Unit tests pass for required/optional config validation & bounds; `go vet`, `go test -race`, `golangci-lint` pass. |
| **B03** | **PostgreSQL Pool & Embedded Migration Runner**<br>Add `pgx/v5/pgxpool`, `backend/migrations/0001_identity.sql`, `embed.go`, `platform/postgres` with `pg_advisory_lock` migration runner & initial `security_audit_logs` monthly partitions. | B02 | Clean `postgres:16-alpine` applies `0001_identity.sql` idempotently; all constraints, partial indexes, and non-`UPDATE`/`DELETE` grants verified. |
| **B04** | **Redis Client, Rate Limiter & Fail-Safe Fallback**<br>Add `go-redis/v9` (`platform/redis`) with strict `1s/250ms` timeouts, sliding-window rate limiter, `maxmemory-policy noeviction` compose/config check, and per-instance in-memory fallback limiter. | B02 | Unit + integration tests verify `Retry-After`, IP-subnet/`HMAC(email)` keys, and fallback throttling when Redis stops. |
| **B05** | **Health, Readiness & HTTP Middleware Stack**<br>Upgrade `internal/httpapi/router.go` with `/readyz` (Postgres+Redis checks), `MaxBytesReader (1 MiB)`, strict JSON decoder (`DisallowUnknownFields`), scrubbed `slog` access logger, and standardized error envelope. | B03, B04 | `/healthz` returns `200`; `/readyz` returns `200` healthy / `503` degraded; tests assert secret/email/amount fields never appear in logs. |
| **B06** | **Security Primitives (`platform/tokens`, `Argon2id`, `platform/mailer`)**<br>Implement `EdDSA` (`Ed25519`) JWT sign/verify with `kid` keyring rotation, CSPRNG SHA-256 token helpers, Argon2id (`64 MiB, t=3, p=2`) hasher, and `EmailSender` interface + dev stdout adapter. | B02 | Unit tests verify `EdDSA` alg enforcement, `kid` overlap rotation, `min(900s, session_exp)` cap, and Argon2id PHC format. |
| **B07** | **Identity Domain, Store & Audit Partition Job**<br>Implement `internal/identity` (`domain.go`, `ports.go`, `store.go`) + `pg_try_advisory_lock` maintenance job for `security_audit_logs` partitions (`+3m` ahead, `-365d` drop) and expired token/session cleanup. | B03, B06 | Postgres integration tests cover transactions, `FOR UPDATE` locks, partition ensure/drop, and `security_audit_logs` immutability. |
| **B08** | **Registration, Login, Email Verify & Password Reset APIs**<br>`POST /v1/auth/register`, `/login`, `/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password` with uniform `202` responses and verification-required gate. | B04, B05, B07 | Tests prove anti-enumeration timing/status parity, `email_verified=FALSE` gating after password check, `20m` reset TTL, and all-session revocation on reset. |
| **B09** | **Google OIDC Verification & Explicit Linking APIs**<br>Implement `identity/google.go` (`google.golang.org/api/idtoken` or JWKS cache-aside verifier), `POST /v1/auth/google` (`409 ACCOUNT_LINK_REQUIRED`), and `POST /v1/account/link-google`. | B08 | Tests verify `iss`/`aud`/`sub`/`email_verified` validation, `kid`-miss JWKS refresh, zero silent auto-link, and ownership-proven linking. |
| **B10** | **Refresh Rotation, Reuse Detection & Session Endpoints**<br>`POST /v1/auth/refresh`, `/logout`, `/logout-all`, `GET /v1/auth/sessions`, `DELETE /v1/auth/sessions/{id}`, and `[UserAuth]` middleware (Redis + Postgres fallback). | B04, B07, B08 | Concurrency race tests (`-race`) verify parallel `/refresh` serialization, strict reuse family kill, 15d absolute cap, and revocation survival across Redis flush/outage. |
| **B11** | **Profile & Account Deletion Endpoints**<br>`GET/PATCH /v1/account/profile`, `DELETE /v1/account` (re-auth proof, immediate credential/session wipe, `deletion_requests` 30d SLA queue, async worker skeleton). | B10 | Tests verify immediate email scrubbing, re-registration with erased email, active session cutoff, and DPDP deletion record creation. |
| **B12** | **OpenAPI Contract Verification & Privacy Boundary Tests**<br>Automated tests validating implementation against [openapi.v1.yaml](./openapi.v1.yaml) plus zero-money-data contract assertions. | B08–B11 | CI asserts all 18 endpoints match error codes/schemas and zero monetary/SMS fields exist in backend DTOs/DB/logs. |
| **B13** | **Doc & Legal Sync + Production Hardening Review**<br>Update outdated phone/OTP/MSG91 sections in `docs/srs.md`, `ADR-0001`, `ADR-0002`, legal docs, and `website/delete-account.html` (founder review required on legal text). | B12 | Zero contradictory MSG91/OTP specs remain; legal retention assumptions signed off by founder. |
| **B14** | **Backend CI & Container Smoke Verification**<br>Ensure `.github/workflows/ci.yml` (`go vet`, `go test -race`, `golangci-lint`, `govulncheck`), `backend/Dockerfile`, and `docker compose` E2E suite pass cleanly. | B12, B13 | Full backend CI + multi-instance container smoke tests pass; ready for **Phase 3 (Mobile Authentication Wiring)**. |

---

## 2. Unresolved Risks & Mitigations

| Risk | Impact | Mitigation / Action |
| :--- | :--- | :--- |
| **Lost `/refresh` HTTP response drops client onto old token** | User sees `TOKEN_REUSE_DETECTED` and must re-login | Accepted strict RFC 9700 posture; local budgeting remains unaffected offline (`FR-1`); clear UX message on re-auth |
| **Production SMTP / SES deliverability & bounce handling** | Verification/reset links delayed or filtered | Provision verified SPF/DKIM/DMARC domain in `ap-south-1` before Phase 3 mobile beta; monitor bounce rates |
| **Outdated legal & SRS phone/OTP wording** | Play Store / DPDP compliance mismatch if shipped unrevised | Tracked explicitly in B13 + legal sign-off gate prior to Play Store / public auth rollout |
| **Redis SPOF misconfiguration in prod** | Auth latency spikes if Postgres fallback saturated | Provision Multi-AZ managed Redis (`noeviction`) + size `pgxpool` conservatively for graceful fallback |

---

## 3. Final Readiness Verdict for Starting B02

### **DECISION: GO (for starting B02)**

**Rationale:**
1. All B01 architecture, PostgreSQL schema, REST/OpenAPI 3.1.0 contracts (`17` paths / `18` operations / `0` missing refs), Redis cache-aside & revocation safety rules, and multi-instance job locking strategies are completely designed and internally consistent.
2. All B01.3 policy questions are resolved (concurrent device sessions, verified email required before access, explicit proof for Google linking, Go-based audit partitions, offline-first `FR-1` preserved).
3. Remaining items (revising legacy MSG91/OTP wording in SRS/ADRs/legal pages, legal retention sign-off, and replacing mobile Phase 3 stubs) are cleanly decoupled into **B13** and **Phase 3** without blocking **B02–B12** backend foundation implementation.
