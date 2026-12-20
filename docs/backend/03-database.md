# B01.3 — PayPlan V1 PostgreSQL Database Schema Design

- **Status:** Proposed V1 Database Schema Design
- **Scope:** Design only (Phase 2 — Backend Foundation)
- **Target Engine:** PostgreSQL 16 (`postgres:16-alpine` in [docker-compose.yml](../../docker-compose.yml)) + Redis 7 (`redis:7-alpine`) for ephemeral state
- **Inputs Reviewed:**
  - [docs/backend/01-audit.md](./01-audit.md)
  - [docs/backend/02-architecture.md](./02-architecture.md)
  - [docs/srs.md](../srs.md) (`FR-1`, `FR-5`, `FR-72`–`FR-76`, `FR-86`–`FR-110`, `NFR-9`, `NFR-10`, `NFR-13`)
  - [docs/adr/0001-architecture.md](../adr/0001-architecture.md) and [docs/adr/0002-threat-model.md](../adr/0002-threat-model.md)
  - [docs/legal/privacy-policy.md](../legal/privacy-policy.md)
  - Existing backend files ([backend/go.mod](../../backend/go.mod), [backend/internal/config/config.go](../../backend/internal/config/config.go), [.env.example](../../.env.example))

---

## 1. Design Principles & Boundaries

1. **Zero Personal Financial Data on Server:** Consistent with [ADR-0001](../adr/0001-architecture.md) and [02-architecture.md](./02-architecture.md), PostgreSQL stores only account identity, session security, deletion tracking, and non-monetary audit metadata. Amounts, merchants, SMS bodies, buckets, budgets, and goals never enter PostgreSQL.
2. **PostgreSQL vs. Redis Separation (No Duplication):**
   - **PostgreSQL 16** is the authoritative durable store for users, Argon2id credentials, Google OIDC links, email action tokens, devices, login sessions, refresh-token families, DPDP deletion requests, and security audit logs.
   - **Redis 7** holds only TTL-bound transient state: IP/email rate-limit counters (`ratelimit:*`), 15-minute access-JWT revocation cutoffs (`auth:revoked_before:{user_id}`, `auth:jti_ban:{jti}`), and short-lived config read caches (`cfg:latest:{kind}`). Access JWTs are stateless (`15m` TTL) and are **not** persisted in PostgreSQL.
3. **No Phone / SMS OTP Dependency:** No `phone`, `phone_hmac`, or OTP attempt tables exist. Identity uses canonical lowercase email + Argon2id and/or Google OIDC (`sub`).
4. **Existing Schema Review:** `backend/` currently contains no SQL migrations or PostgreSQL tables (`01-audit.md` §4). All on-device Room/SQLCipher tables under `mobile/android/core-data/` stay strictly client-side.
5. **Minimal Non-Redundant Schema:** Single unified `email_action_tokens` table (differentiated by `purpose`), `user_sessions` acting directly as the refresh-token family anchor (avoiding a separate redundant `refresh_token_families` table), and targeted partial indexes to keep write amplification low.
6. **PostgreSQL Conventions:**
   - All timestamps use `TIMESTAMPTZ` (UTC).
   - Primary keys use `UUID DEFAULT gen_random_uuid()` (PostgreSQL 16 built-in; application may also supply UUIDv7).
   - Strings use `TEXT` with `CHECK` constraints rather than arbitrary `VARCHAR(n)` limits.
   - Canonical email normalization (`lower(btrim(email))`) enforced in both Go and a `CHECK` constraint (no `citext` extension required).

---

## 2. Core V1 Identity & Auth Schema (`0001_identity.sql`)

### 2.1 Entity Relationship Diagram (V1 Core + Future Attachment Points)

```mermaid
erDiagram
    users ||--o| user_credentials : "has optional password"
    users ||--o{ oauth_identities : "links Google OIDC"
    users ||--o{ email_action_tokens : "receives verify/reset links"
    users ||--o{ devices : "registers"
    users ||--o{ user_sessions : "opens"
    devices ||--o{ user_sessions : "binds"
    user_sessions ||--o{ refresh_tokens : "rotates inside family"
    refresh_tokens ||--o| refresh_tokens : "parent_id lineage"
    users ||--o{ deletion_requests : "initiates (SET NULL on purge)"
    users ||--o{ security_audit_logs : "target_user_id (no FK cascade)"

    users {
        uuid id PK
        text email UK "nullable after erasure"
        boolean email_verified
        text status "active | blocked | deleted"
        text preferred_locale "en | ml | hi"
        timestamptz deleted_at
    }
    user_credentials {
        uuid user_id PK,FK
        text password_hash "Argon2id PHC"
        timestamptz password_updated_at
    }
    oauth_identities {
        uuid id PK
        uuid user_id FK
        text provider "google"
        text provider_subject UK "Google OIDC sub"
        boolean provider_email_verified
    }
    email_action_tokens {
        uuid id PK
        uuid user_id FK
        text purpose "email_verify | password_reset"
        bytea token_hash UK "SHA-256 (32 B)"
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
    }
    devices {
        uuid id PK
        uuid user_id FK
        bytea device_fingerprint_hash UK "32 B keyed hash"
        boolean is_active
        timestamptz revoked_at
    }
    user_sessions {
        uuid id PK "also family_id"
        uuid user_id FK
        uuid device_id FK
        text auth_method "password | google"
        timestamptz expires_at "immutable created_at + 15d"
        timestamptz revoked_at
        text revoked_reason
    }
    refresh_tokens {
        uuid id PK
        uuid session_id FK
        uuid parent_id FK
        bytea token_hash UK "SHA-256 (32 B)"
        timestamptz expires_at "<= session.expires_at"
        timestamptz rotated_at
    }
    deletion_requests {
        uuid id PK
        uuid user_id FK "ON DELETE SET NULL"
        bytea user_id_hash "HMAC/SHA-256 correlation"
        text status "queued | in_progress | completed | failed"
        timestamptz due_at "requested_at + 30d"
    }
    security_audit_logs {
        uuid id PK
        timestamptz created_at PK "partition key"
        text actor_type "user | system"
        uuid actor_id
        uuid target_user_id
        text event_type
        bytea ip_hash "keyed hash"
        text outcome "success | denied | error"
    }
```

> **Future module attachment points (deferred to later migrations, §7):** `backup_objects` (`user_id`, `device_id`), `entitlement_grants` / `play_purchases` (`user_id`), `config_bundles`, and `admin_users` / `admin_sessions` / `admin_audit_logs`.

---

### 2.2 Tables, Columns, Keys & Indexes

#### 1. `users`
Canonical non-financial account root. Kept minimal so Google-only or password users share one `user_id`.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Internal immutable subject (`JWT sub`) |
| `email` | `TEXT` | `CHECK (email IS NULL OR (email = lower(btrim(email)) AND position('@' IN email) > 1 AND char_length(email) <= 320))` | Nullable only after DPDP erasure (`status = 'deleted'`); non-null for all active/blocked accounts (`CHECK (status = 'deleted' OR email IS NOT NULL)`) |
| `email_verified` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Must be `TRUE` before Google auto-link or privileged actions |
| `email_verified_at` | `TIMESTAMPTZ` | `NULL` | Timestamp of first verification |
| `status` | `TEXT` | `NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked', 'deleted'))` | Account lifecycle state |
| `preferred_locale` | `TEXT` | `NOT NULL DEFAULT 'en' CHECK (preferred_locale IN ('en', 'ml', 'hi'))` | Synced language setting ([privacy-policy.md](../legal/privacy-policy.md) §2) |
| `blocked_at` | `TIMESTAMPTZ` | `NULL` | Set when support blocks account |
| `blocked_reason` | `TEXT` | `NULL` | Non-financial reason code |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | Set immediately on `DELETE /v1/account` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Account creation UTC timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Updated on status/email/locale change |

**Indexes:**
- `uq_users_active_email`: `CREATE UNIQUE INDEX uq_users_active_email ON users (email) WHERE email IS NOT NULL;` — guarantees unique email across active/blocked users while letting erased accounts clear `email = NULL` so the user can later re-register cleanly.

---

#### 2. `user_credentials`
Isolated 1:0..1 password credential store so Google-only users have no nullable `password_hash` and password updates lock only this row.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `user_id` | `UUID` | `PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE` | 1:1 with password-enabled `users` |
| `password_hash` | `TEXT` | `NOT NULL CHECK (password_hash LIKE '$argon2id$%')` | Encoded Argon2id PHC string (`m=65536, t=3, p=2`, 16 B salt, 32 B key) |
| `password_updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Audit & password rotation marker |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Initial creation timestamp |

---

#### 3. `oauth_identities`
Maps verified external OIDC subjects to `users`.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Row ID |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Linked PayPlan user |
| `provider` | `TEXT` | `NOT NULL CHECK (provider IN ('google'))` | Extensible provider discriminator |
| `provider_subject` | `TEXT` | `NOT NULL CHECK (char_length(provider_subject) BETWEEN 1 AND 255)` | Immutable Google OIDC `sub` claim (never key solely on email) |
| `provider_email` | `TEXT` | `NULL` | Last verified OIDC `email` claim (canonical lowercase) |
| `provider_email_verified` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Must be `TRUE` from verified ID token |
| `linked_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Link creation time |
| `last_login_at` | `TIMESTAMPTZ` | `NULL` | Last OIDC exchange |

**Unique Constraints & Indexes:**
- `uq_oauth_provider_subject`: `UNIQUE (provider, provider_subject)` — authoritative lookup index during `POST /v1/auth/google`.
- `uq_oauth_user_provider`: `UNIQUE (user_id, provider)` — prevents linking multiple Google accounts to one PayPlan user in V1.

---

#### 4. `email_action_tokens`
Unified single-use token store for email verification (`24h` TTL) and password reset (`20m` TTL). Raw 32-byte CSPRNG tokens are emailed once and never stored.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Token record ID |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Target account |
| `purpose` | `TEXT` | `NOT NULL CHECK (purpose IN ('email_verify', 'password_reset'))` | Strict domain separation (`email_verify` cannot reset passwords) |
| `token_hash` | `BYTEA` | `NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32)` | Raw `SHA-256(token)` |
| `target_email` | `TEXT` | `NOT NULL` | Email address at issuance (detects email changes before redemption) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | `created_at + 24h` (`email_verify`) or `+ 20m` (`password_reset`) |
| `used_at` | `TIMESTAMPTZ` | `NULL` | Atomically stamped on single-use redemption |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | Stamped when superseded by resend or password reset |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Issuance time |

**Indexes:**
- `uq_email_action_tokens_hash`: Implicit via `UNIQUE (token_hash)` — primary lookup on `POST /v1/auth/verify-email` and `POST /v1/auth/reset-password`.
- `ix_email_action_tokens_active_user_purpose`: `CREATE INDEX ix_email_action_tokens_active_user_purpose ON email_action_tokens (user_id, purpose) WHERE used_at IS NULL AND revoked_at IS NULL;` — speeds up revoking older active tokens when issuing a new one.
- `ix_email_action_tokens_expires_at`: `CREATE INDEX ix_email_action_tokens_expires_at ON email_action_tokens (expires_at);` — supports batch expiry cleanup.

---

#### 5. `devices`
Tracks registered client installations for device-bound sessions and single-active-device backup policy ([ADR-0001](../adr/0001-architecture.md) §2.3).

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Device UUID (`JWT did`) |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Owning account |
| `device_fingerprint_hash` | `BYTEA` | `NOT NULL CHECK (octet_length(device_fingerprint_hash) = 32)` | Keyed `HMAC-SHA256` of per-install random client ID (raw client hardware IDs never stored) |
| `platform` | `TEXT` | `NOT NULL DEFAULT 'android' CHECK (platform IN ('android'))` | Target OS |
| `app_version` | `TEXT` | `NULL` | Last reported app version (e.g., `0.5.0`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Marks current active device for backup/restore coordination |
| `last_seen_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Updated on login/refresh (bounded write frequency) |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | Set when device is deactivated/replaced |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | First registration |

**Unique Constraints & Indexes:**
- `uq_devices_user_fingerprint`: `UNIQUE (user_id, device_fingerprint_hash)` — idempotent upsert on repeated logins from the same app install.
- `ix_devices_user_active`: `CREATE INDEX ix_devices_user_active ON devices (user_id) WHERE is_active = TRUE AND revoked_at IS NULL;` — fast lookup of active device(s).

---

#### 6. `user_sessions` (Refresh-Token Family Anchor)
Represents a single login session and acts directly as the **refresh-token family** (`session.id == family_id`). Enforces the **15-day maximum refresh session lifetime** with an immutable `expires_at`.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Session / family identifier (`family_id`) |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Owning user |
| `device_id` | `UUID` | `NOT NULL REFERENCES devices(id) ON DELETE CASCADE` | Bound device |
| `auth_method` | `TEXT` | `NOT NULL CHECK (auth_method IN ('password', 'google'))` | Method that initiated the session |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | **Immutable** `created_at + INTERVAL '15 days'`; child tokens cannot extend past this timestamp |
| `last_refreshed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Last successful rotation or login |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | Non-null revokes every token in this family immediately |
| `revoked_reason` | `TEXT` | `NULL CHECK (revoked_reason IS NULL OR revoked_reason IN ('logout', 'reuse_detected', 'password_reset', 'force_logout', 'account_deleted'))` | Forensics & support visibility |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Session start time |

**Indexes:**
- `ix_user_sessions_user_active`: `CREATE INDEX ix_user_sessions_user_active ON user_sessions (user_id, expires_at) WHERE revoked_at IS NULL;` — supports active session listing and bulk revocation on password reset / force logout.
- `ix_user_sessions_expires_at`: `CREATE INDEX ix_user_sessions_expires_at ON user_sessions (expires_at);` — supports expired session purge.

---

#### 7. `refresh_tokens`
Opaque CSPRNG refresh tokens rotated on every `POST /v1/auth/refresh`. Stored strictly as SHA-256 hashes.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Token row ID |
| `session_id` | `UUID` | `NOT NULL REFERENCES user_sessions(id) ON DELETE CASCADE` | Refresh-token family (`family_id`) |
| `parent_id` | `UUID` | `NULL REFERENCES refresh_tokens(id) ON DELETE SET NULL` | Predecessor token in the rotation chain |
| `token_hash` | `BYTEA` | `NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32)` | `SHA-256(raw_32B_token)` |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Always equal to `user_sessions.expires_at` (never exceeds 15-day family cap) |
| `rotated_at` | `TIMESTAMPTZ` | `NULL` | Non-null once exchanged; re-presenting a row with `rotated_at IS NOT NULL` triggers **family reuse revocation** |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Token mint time |

**Indexes:**
- `uq_refresh_tokens_hash`: Implicit via `UNIQUE (token_hash)` — primary lookup on refresh.
- `ix_refresh_tokens_session_id`: `CREATE INDEX ix_refresh_tokens_session_id ON refresh_tokens (session_id);` — fast cascade cleanup and chain inspection.

---

#### 8. `deletion_requests`
Tracks DPDP Act 2023 erasure requests (`NFR-13`: 30-day SLA) including async cleanup (e.g., future S3 backup blobs) after immediate credential erasure.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Erasure ticket / proof ID |
| `user_id` | `UUID` | `NULL REFERENCES users(id) ON DELETE SET NULL` | Survives final `users` row purge with `NULL` |
| `user_id_hash` | `BYTEA` | `NOT NULL CHECK (octet_length(user_id_hash) = 32)` | Keyed `HMAC-SHA256(user_id)` so completion proof remains verifiable after `users` is purged, with zero PII |
| `source` | `TEXT` | `NOT NULL CHECK (source IN ('in_app', 'web', 'support'))` | Origin of deletion request |
| `status` | `TEXT` | `NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'in_progress', 'completed', 'failed'))` | Async erasure pipeline state |
| `requested_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Request timestamp |
| `due_at` | `TIMESTAMPTZ` | `NOT NULL` | `requested_at + INTERVAL '30 days'` |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | Timestamp when account + external blobs are fully purged |
| `failure_reason` | `TEXT` | `NULL` | Non-PII error code for retry ops |

**Indexes:**
- `ix_deletion_requests_pending`: `CREATE INDEX ix_deletion_requests_pending ON deletion_requests (status, due_at) WHERE status IN ('queued', 'in_progress', 'failed');` — partial queue index for background worker.

---

#### 9. `security_audit_logs`
Append-only security event log (`ADR-0002` `T-9`) using PostgreSQL monthly `RANGE` partitioning on `created_at` so expired 1-year partitions ([privacy-policy.md](../legal/privacy-policy.md) §6) can be dropped cleanly without granting `DELETE` to the API role.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `NOT NULL DEFAULT gen_random_uuid()` | Event ID; composite `PRIMARY KEY (id, created_at)` required by PostgreSQL partitioning |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Partition key (UTC) |
| `actor_type` | `TEXT` | `NOT NULL CHECK (actor_type IN ('user', 'system'))` | Initiator category |
| `actor_id` | `UUID` | `NULL` | Acting `user_id` (`NULL` for unauthenticated/system events) |
| `target_user_id` | `UUID` | `NULL` | Affected `user_id` (no FK so logs remain immutable and anonymized after account purge) |
| `device_id` | `UUID` | `NULL` | Associated device UUID if present |
| `session_id` | `UUID` | `NULL` | Associated `user_sessions.id` if present |
| `event_type` | `TEXT` | `NOT NULL` | Controlled event name (`register`, `login_success`, `login_failed`, `google_login`, `google_linked`, `email_verified`, `password_reset_requested`, `password_reset_completed`, `refresh_reuse_detected`, `session_revoked`, `logout`, `account_deletion_requested`, `account_deleted`) |
| `outcome` | `TEXT` | `NOT NULL CHECK (outcome IN ('success', 'denied', 'error'))` | Result status |
| `ip_hash` | `BYTEA` | `NULL CHECK (ip_hash IS NULL OR octet_length(ip_hash) = 32)` | Keyed `HMAC-SHA256(client_ip)` — never raw IP in persistent storage |
| `metadata` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Strictly allowlisted non-PII, non-financial keys (e.g., `{"reason":"invalid_password"}`) |

**Indexes & Privileges:**
- `PRIMARY KEY (id, created_at)` on parent partitioned table.
- `ix_security_audit_logs_target_time`: `CREATE INDEX ix_security_audit_logs_target_time ON security_audit_logs (target_user_id, created_at DESC) WHERE target_user_id IS NOT NULL;`
- `ix_security_audit_logs_event_time`: `CREATE INDEX ix_security_audit_logs_event_time ON security_audit_logs (event_type, created_at DESC);`
- **Append-Only Grant Enforcement:** Application DB role (`payplan_api`) receives `SELECT, INSERT` on `security_audit_logs` and **must NOT** be granted `UPDATE`, `DELETE`, or `TRUNCATE` (matching `ADR-0002` `T-9`).

---

## 3. Transaction Boundaries & Concurrency Handling

All multi-step state transitions execute inside explicit `pgx` transactions (`READ COMMITTED` with targeted `SELECT ... FOR UPDATE` row locks, avoiding unnecessary `SERIALIZABLE` retry loops except where explicitly noted):

| Flow | Transaction Boundary & Locking Strategy | Concurrency / Race Guarantee |
| :--- | :--- | :--- |
| **Email/Password Registration (`POST /v1/auth/register`)** | Single TX: insert `users` (`email_verified=FALSE`) → insert `user_credentials` → insert `email_action_tokens` (`purpose='email_verify'`) → insert `security_audit_logs`. | `uq_users_active_email` prevents duplicate concurrent signups (`23505` mapped cleanly to uniform registration handling/error without leaking secrets). Email dispatch happens **after** commit (with idempotent resend recovery if SMTP/SES temporarily fails). |
| **Email Verification (`POST /v1/auth/verify-email`)** | Single TX: `SELECT ... FROM email_action_tokens WHERE token_hash = $1 FOR UPDATE` → verify `purpose='email_verify'`, `used_at IS NULL`, `revoked_at IS NULL`, `expires_at > now()` → `SELECT ... FROM users WHERE id = $2 FOR UPDATE` → verify `users.email = target_email` and `status = 'active'` → stamp `used_at = now()` and revoke any other pending `email_verify` tokens → set `users.email_verified = TRUE, email_verified_at = now()` → audit log. | `FOR UPDATE` prevents double-redemption and ensures changing email invalidates prior email verification tokens. |
| **Google OIDC Exchange (`POST /v1/auth/google`) & Explicit Linking (`POST /v1/account/link-google`)** | Verify ID token signature/JWKS/`iss`/`aud`/`exp`/`email_verified==true` **outside** DB TX. On `/auth/google` single TX: (1) lookup `oauth_identities` by `(provider, provider_subject)` `FOR UPDATE`; (2) if missing, lookup `users` by canonical `email` `FOR UPDATE`; (3) if user exists, **abort (`409 ACCOUNT_LINK_REQUIRED`)** — never auto-link by email alone; (4) if no user exists, insert `users` (`email_verified=TRUE`) + `oauth_identities`; (5) upsert `devices`, create independent `user_sessions` + initial `refresh_tokens`, write `security_audit_logs`. Explicit linking (`POST /v1/account/link-google`) verifies the caller's active verified session + current Argon2id password inside TX before inserting `oauth_identities`. | Row lock on `users` (by email) + `UNIQUE (provider, provider_subject)` + `UNIQUE (user_id, provider)` prevents race duplicates and eliminates silent OAuth account-takeover/pre-hijacking. |
| **Refresh Token Rotation & Reuse Detection (`POST /v1/auth/refresh`)** | **Step 1:** Lookup `refresh_tokens` by `token_hash` to get `session_id`.<br>**Step 2:** `BEGIN`; lock parent family with `SELECT ... FROM user_sessions WHERE id = $session_id FOR UPDATE` (plus check `users.status = 'active'`).<br>**Step 3:** Re-read token row inside TX:<br>• If `user_sessions.revoked_at IS NOT NULL` or `now() >= user_sessions.expires_at` or `now() >= token.expires_at`: return `401` (commit audit log if needed).<br>• If `token.rotated_at IS NOT NULL`: **REUSE DETECTED** → `UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'reuse_detected' WHERE id = $session_id AND revoked_at IS NULL`; insert `security_audit_logs` (`refresh_reuse_detected`); **COMMIT** this TX; set Redis `auth:revoked_before:{user_id}` (`15m` TTL); return `401`.<br>• Otherwise (valid unrotated token): `UPDATE refresh_tokens SET rotated_at = now() WHERE id = $token_id AND rotated_at IS NULL`; `INSERT INTO refresh_tokens (session_id, parent_id, token_hash, expires_at)` using immutable `user_sessions.expires_at`; update `user_sessions.last_refreshed_at = now()` & `devices.last_seen_at = now()`; **COMMIT**. | Locking `user_sessions` (`FOR UPDATE`) serializes concurrent refreshes from the same app session, preventing two parallel tokens from both succeeding or causing false-positive lock contention without clean ordering. **Crucial:** reuse revocation is **committed** before returning `401` so the stolen family stays permanently dead. |
| **Password Reset (`POST /v1/auth/reset-password`)** | Single TX: lock `email_action_tokens` (`purpose='password_reset'`) `FOR UPDATE` → check unused/unrevoked/unexpired → stamp `used_at = now()` and revoke other active `password_reset` tokens → upsert `user_credentials.password_hash` (new Argon2id hash) → `UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'password_reset' WHERE user_id = $1 AND revoked_at IS NULL` → audit log → **COMMIT** → set Redis `auth:revoked_before:{user_id}` (`15m` TTL). | Atomic reset + global session family kill eliminates race between reset and an attacker refreshing a stolen token. |
| **Logout (`POST /v1/auth/logout`)** | Single TX: `UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $session_id AND user_id = $user_id AND revoked_at IS NULL` → audit log → **COMMIT** → set Redis `auth:jti_ban:{jti}` (remaining access TTL <= 15m). | Immediate refresh termination plus bounded-TTL Redis blacklist for current access JWT. |
| **Account Deletion (`DELETE /v1/account`)** | Single TX: lock `users` `FOR UPDATE` → scrub PII (`email = NULL`, `email_verified = FALSE`, `status = 'deleted'`, `deleted_at = now()`) → delete `user_credentials`, `oauth_identities`, `email_action_tokens`, `devices` (cascades `user_sessions` & `refresh_tokens`, or revoke `user_sessions` first if retaining device records briefly; deleting `devices` cascades cleanly once `user_sessions` are revoked/removed) → insert `deletion_requests` (`due_at = now() + 30 days`) → insert `security_audit_logs` (`account_deletion_requested`) → **COMMIT** → set Redis `auth:revoked_before:{user_id}` (`15m` TTL). | User credentials and active sessions die synchronously inside the request TX; async worker completes S3 blob purge (future) and marks `deletion_requests.status = 'completed'`. |

---

## 4. Token Expiry, Revocation & Cleanup Policies

| Artifact | Store | Lifetime | Revocation Mechanism | Cleanup Policy |
| :--- | :--- | :--- | :--- | :--- |
| **Access JWT** | Stateless (client memory / encrypted store) | **15 minutes** (fixed) | Redis `auth:revoked_before:{user_id}` (user-wide) & `auth:jti_ban:{jti}` (single logout); `15m` Redis TTL | Auto-expires in Redis after 15m; zero Postgres rows |
| **Refresh Token** | PostgreSQL (`refresh_tokens` + `user_sessions`) | **15 days max** from session login (`user_sessions.expires_at` is immutable) | `rotated_at` per token; `user_sessions.revoked_at` kills entire family | Daily batch job deletes `user_sessions WHERE expires_at < now() - INTERVAL '7 days'` (cascading `refresh_tokens`) |
| **Email Verify Token** | PostgreSQL (`email_action_tokens`) | **24 hours** | `used_at` on verify; `revoked_at` on resend or email change | Daily batch job deletes rows where `expires_at < now() - INTERVAL '7 days'` |
| **Password Reset Token** | PostgreSQL (`email_action_tokens`) | **20 minutes** | `used_at` on reset; `revoked_at` on resend or completion | Same daily cleanup batch after 7-day grace |
| **Rate Limits** | Redis (`ratelimit:*`) | Windowed (15m–24h) | Redis `TTL` expiration | Ephemeral; no Postgres persistence |

> **15-Day Absolute Session Cap Note:** Unlike sliding refresh windows that extend forever, `refresh_tokens.expires_at` is fixed to `user_sessions.expires_at` (`session.created_at + 15 days`), ensuring every session requires fresh authentication after at most 15 days.

---

## 5. Data Retention & Account Deletion Behaviour

Aligned with India's **DPDP Act 2023**, SRS `NFR-13`, and [privacy-policy.md](../legal/privacy-policy.md) §6:

1. **Immediate Synchronous Erasure (`DELETE /v1/account`):**
   - `users.email` is wiped (`NULL`), `status = 'deleted'`, `deleted_at = now()`.
   - `user_credentials`, `oauth_identities`, `email_action_tokens`, `devices`, `user_sessions`, and `refresh_tokens` are erased immediately.
   - Redis `auth:revoked_before:{user_id}` (`15m` TTL) blocks remaining in-flight access JWTs immediately.
   - A `deletion_requests` row (`due_at = now() + 30 days`) tracks asynchronous cleanup.
2. **Asynchronous 30-Day SLA Completion:**
   - Background worker deletes any future S3 encrypted backup blobs (`backup_objects`), updates `deletion_requests.status = 'completed'`, and removes the empty `users` tombstone row **unless** statutory retention applies (e.g., future `play_purchases` tax retention, where `users` still has zero PII and `play_purchases` remains anonymized).
3. **1-Year Security Log Retention:**
   - `security_audit_logs` stores `ip_hash` (not raw IPs) and non-monetary metadata, partitioned by month (`created_at`).
   - A privileged retention maintenance role drops partitions older than **365 days** (`DROP TABLE security_audit_logs_YYYY_MM`), honoring both `T-9` (no `UPDATE`/`DELETE` for the API role) and the 1-year retention cap in [privacy-policy.md](../legal/privacy-policy.md) §6.
4. **Database Backups:**
   - Daily encrypted PostgreSQL backups (`NFR-15`) expire on their rolling retention window; if a point-in-time recovery restore is ever needed, replay `deletion_requests` completion checks so deleted accounts are never resurrected.

---

## 6. Migration Naming, Ordering & Execution Strategy

1. **Location & Embedding:** Sequential forward-only SQL files under `backend/migrations/` embedded directly into the Go binary via `//go:embed *.sql` ([02-architecture.md](./02-architecture.md) §3).
2. **Naming & Ordering Convention:** Zero-padded 4-digit sequence + snake_case domain name:
   - `0001_identity.sql` — Core V1 tables (`users`, `user_credentials`, `oauth_identities`, `email_action_tokens`, `devices`, `user_sessions`, `refresh_tokens`, `deletion_requests`, `security_audit_logs` parent + initial monthly partitions).
   - *(Future)* `0002_entitlements.sql`, `0003_backups.sql`, `0004_configdist.sql`, `0005_admin.sql`.
3. **Runner & Locking:**
   - Simple explicit Go migration runner (or `golang-migrate/migrate` / `pressly/goose` embedded FS — small footprint, standard SQL) invoked via explicit subcommand / startup flag (`./api migrate` or pre-deploy job in production; automatic in local `docker compose` dev).
   - Acquires a PostgreSQL transaction/session advisory lock (`pg_advisory_lock`) before checking `schema_migrations` so concurrent API replicas never race on schema DDL.
4. **Rollback & CI Policy:**
   - Production migrations are **forward-only** (fix mistakes with a new `NNNN+1` migration rather than running destructive `down` SQL on live user tables).
   - CI validates `0001_identity.sql` idempotently on a clean `postgres:16-alpine` instance before backend tests run.

---

## 7. Future Schemas (Documented Separately — Deferred)

Per phase boundaries, **do not implement these tables in `0001_identity.sql`**. They map cleanly onto future module migrations and connect only to `users(id)` / `devices(id)`:

### 7.1 Subscriptions & Entitlements (`entitlements` — future `0002_entitlements.sql`)
- **`entitlement_grants`:** `id`, `user_id` (`REFERENCES users(id) ON DELETE CASCADE`), `plan_tier` (`free`, `plus`, `pack`), `pack_kind`, `source` (`play_billing`, `trial`, `manual_support`), `starts_at`, `expires_at`, `offline_grace_until` (14-day offline validity per `FR-98`), `status`.
- **`play_purchases`:** `id`, `user_id` (`REFERENCES users(id) ON DELETE SET NULL` — preserves up to 8-year Indian tax/accounting record per [privacy-policy.md](../legal/privacy-policy.md) §6 without retaining email/credentials), `purchase_token_hash`, `order_id`, `product_id`, `purchase_state`, `verified_at`, `expiry_time`.
- **`trial_claims`:** `id`, `play_obfuscated_account_hash` (unique per Google Play account for `FR-89` anti-multi-trial), `first_claimed_at`.

### 7.2 Encrypted Cloud Backup (`backup` — future `0003_backups.sql`)
- **`backup_objects`:** `id`, `user_id` (`REFERENCES users(id) ON DELETE CASCADE`), `device_id` (`REFERENCES devices(id) ON DELETE SET NULL`), `object_key` (S3 key), `scope` (`full`, `pack`), `pack_kind`, `size_bytes`, `sha256`, `key_version`, `upload_status` (`pending`, `ready`, `deleting`), `created_at`, `deleted_at`. Strictly no encryption keys, Tink keysets, or plaintext financial fields.

### 7.3 Configuration Distribution (`configdist` — future `0004_configdist.sql`)
- **`config_bundles`:** `id`, `kind` (`sms_rules`, `plan_presets`, `feature_flags`, `assistant_prompts`), `version` (monotonic integer per `kind`), `payload` (`JSONB`), `payload_sha256` (`BYTEA`), `ed25519_signature` (`BYTEA`), `min_app_version`, `is_active`, `published_by_admin_id`, `published_at`.

### 7.4 Administration & Privacy-Safe Analytics (`admin` — future `0005_admin.sql`)
- **`admin_users`:** Isolated operator identities (`id`, `email`, `password_hash` Argon2id, `role` `super_admin | support | content`, `totp_secret_enc`, `totp_enabled`, `is_active`). Never joined with mobile user credential tables.
- **`admin_sessions`:** `id`, `admin_user_id`, `token_hash`, `ip_hash`, `expires_at` (**30-minute TTL**, `NFR-10`), `revoked_at`.
- **`support_tickets`:** `id`, `user_id` (`ON DELETE SET NULL`), `category`, `status`, `assigned_admin_id`, `created_at` (no financial columns).
- **`privacy_safe_events`:** `id`, `event_name`, `rule_code`, `app_version`, `locale`, `created_at` (schema forbids currency/amount/merchant columns; verified by CI contract tests per `ADR-0002` `T-8`).
- **`admin_audit_logs`:** Append-only operator log (`id`, `created_at`, `admin_user_id`, `action`, `target_type`, `target_id`, `ip_hash`, `metadata`) with `UPDATE`/`DELETE` revoked from app roles (`FR-76`).

---

## 8. Resolved Decisions, Remaining Items & Readiness

### Resolved Decisions (Adopted in B01.4)
1. **Concurrent Multi-Device Sessions:** Independent concurrent `user_sessions` across devices are allowed; logging in on a new device never auto-revokes existing sessions on other devices. Single-active-device rules apply only to future E2E backup/restore coordination.
2. **Email Verification Before Authenticated Access:** `email_verified = TRUE` is required at `POST /v1/auth/login` and enforced on all `[UserAuth]` endpoints.
3. **Explicit Account Ownership Proof for Google Linking:** Silent auto-linking on matching email is prohibited; linking requires an authenticated verified session plus current password proof (`POST /v1/account/link-google`).
4. **Go-Based Audit Partition Maintenance:** Initial monthly partition creation and 365-day partition drop for `security_audit_logs` runs via an internal Go maintenance job (no `pg_partman` extension needed).

### Remaining Non-Schema Action Items
1. **Privacy Policy Sync ([privacy-policy.md](../legal/privacy-policy.md)):** Policy currently states server stores hashed mobile numbers and MSG91 transfers, and says no email is stored for Google; update before release to reflect Email/Password + email verification/reset links and removal of phone/MSG91.

### Readiness for B01.4 (API Contract & Error Taxonomy Design)
- **Ready:** All identity entities, session/family invariants, concurrency rules, token TTLs, and resolved policies are locked in for **B01.4** (`04-api-authentication.md` & OpenAPI v1 draft).
