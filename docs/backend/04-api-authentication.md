# B01.4 — PayPlan V1 API Contract & Authentication Design

- **Status:** Proposed V1 Contract Specification
- **Scope:** Design only (Phase 2 — Backend Foundation)
- **Companion Specification:** [docs/backend/openapi.v1.yaml](./openapi.v1.yaml) (Draft OpenAPI 3.1.0)
- **Inputs Reviewed:**
  - [docs/backend/01-audit.md](./01-audit.md)
  - [docs/backend/02-architecture.md](./02-architecture.md)
  - [docs/backend/03-database.md](./03-database.md)
  - [backend/internal/httpapi/router.go](../../backend/internal/httpapi/router.go)
  - Existing mobile auth & Keystore sources ([gateway.ts](../../mobile/src/core/auth/gateway.ts), [google.ts](../../mobile/src/core/auth/google.ts), [index.ts](../../mobile/src/core/auth/index.ts), [useSignIn.ts](../../mobile/src/features/auth/hooks/useSignIn.ts), [SignInScreen.tsx](../../mobile/src/features/auth/screens/SignInScreen.tsx), [PayPlanGoogleSignInModule.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/google/PayPlanGoogleSignInModule.kt), [KeystoreKeyWrapper.kt](../../mobile/android/core-data/src/main/kotlin/app/payplan/core/data/security/KeystoreKeyWrapper.kt), [CheckedPreferences.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/CheckedPreferences.kt), [AuthRepository.kt](../../mobile/android/core-data/src/main/kotlin/app/payplan/core/data/auth/AuthRepository.kt), [LocalAuthStores.kt](../../mobile/android/core-data/src/main/kotlin/app/payplan/core/data/auth/LocalAuthStores.kt))
- **External Guidance Referenced:** OWASP Authentication & Session Management Cheat Sheets, OWASP JWT Cheat Sheet, IETF RFC 9700 (OAuth 2.0 Security BCP), Google OpenID Connect ID Token Verification guidance.

---

## 1. Policy Decisions Locked for V1

1. **Independent Concurrent Multi-Device Sessions:** Logging in on a second Android device creates an independent `devices` + `user_sessions` record without revoking existing sessions on older devices.
2. **Verified Email Required Before Authenticated Server Access:** Email/password registration sends a verification link (`24h` TTL) and issues **no** session tokens until redeemed. `POST /v1/auth/login` and all `[UserAuth]` endpoints require `email_verified = TRUE`.
3. **Explicit Account Ownership Proof Before Google Linking:** `POST /v1/auth/google` never silently auto-links by matching email. Linking Google to an existing password account requires an authenticated verified session plus current-password verification via `POST /v1/account/link-google`.
4. **Go-Based Audit Partition Maintenance:** Monthly `security_audit_logs` partition pre-creation and 365-day partition drop are managed by an internal Go maintenance job (no `pg_partman` dependency).
5. **Optional Login & Offline Planning Preserved (`FR-1`):** All budgeting, SMS parsing, voice input, and Go `.aar` engine calculations remain fully functional offline with zero account. Server auth is invoked only when opting in to cloud features.
6. **Zero Phone Auth / SMS OTP / MSG91:** Replaced globally by Email/Password (Argon2id + email links) and Google OIDC.

---

## 2. HTTP Endpoints & Transport Conventions

- **Base URL:** HTTPS only (TLS 1.3 / AEAD-only TLS 1.2; mobile [network_security_config.xml](../../mobile/android/app/src/main/res/xml/network_security_config.xml) prohibits cleartext traffic).
- **Middleware & Headers ([router.go](../../backend/internal/httpapi/router.go)):**
  - A server-generated `X-Request-ID` replaces inbound IDs and is available via Chi `middleware.GetReqID`. Middleware errors include the same ID.
  - `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`.
  - Request bodies default to a `1 MiB` cap across `/v1/*`. Known oversize bodies are rejected immediately. Unknown-length bodies are read through `http.MaxBytesReader` before dispatch.
  - JSON handlers call `httpapi.DecodeJSON[T]` after the body limit and before any side effects. Supply a tagged value struct with a `Validate(*httpapi.Validator)` method. Use pointer fields to distinguish omission from zero or false. Supply only static schema names to validators. Use `WriteJSON` for success and `WriteError` for failures.
  - Accept one UTF-8 object with exact member names, `Content-Type: application/json` and optional UTF-8 charset. Omit optional fields instead of sending null. Content codings are unsupported. Routes without a JSON request schema do not require that header.
  - Access logs contain the server request ID, allowlisted method, route template, status, duration and panic flag. They omit raw paths, query strings, headers, addresses, request bodies and panic text. A panic before response commitment returns a generic 500. A partial response is aborted.
  - Health and readiness remain independent of CORS, proxy parsing, rate limits and body limits. See [HTTP policy](./05-security-caching.md#b051-http-enforcement).

### Endpoint Inventory

**B06.3 internal password verification** — `identity.NewPasswordAuthenticator` constructs the service for B07. Pass the middleware-validated address, email and caller-owned password bytes to `Authenticate`. Missing, deleted, passwordless and malformed credential records take a full dummy Argon2id check and return the same credential error as a mismatch. Only a match permits status checks. The service rechecks the email, hash, active status and verified flag under database locks, then commits the audit event before returning an internal user ID and credential update timestamp. `login_success` records a successful password authentication only. B07.3 exposes this flow through `POST /v1/auth/login`.

B07.3 validates the installation UUID and Android metadata, maps cooldowns to HTTP 429 and rechecks the email, account and credential revision under lock. The response profile is read during the same transaction. Only committed results reach the client. Password replacements must update `password_updated_at` atomically. No session may be issued from an old authentication result.

**B06.2 registration and B09.3 verification** — `POST /v1/auth/register` accepts `email`, `password` and optional `preferred_locale`. Admitted new and existing addresses receive `202` with `{"message":"Registration request accepted."}`. A new registration remains unverified. When simulation is enabled, the same transaction persists the verification hash and audit events. Only committed actions reach the simulated mailer. Production sending remains on hold for India residency. Production registration stays unverified and the two email action routes return `503` while delivery is disabled.

**Explicit confirmation** — Opening a fragment link has no side effects. Require the person to confirm a registration they initiated. Submit `token` and exactly one proof to `POST /v1/auth/verify-email`. For a password registration require `current_password`. For a pending Google registration request `POST /v1/auth/google/nonce` with `verification_token` and `device_id`, then submit `id_token`, `challenge_id` and the same `device_id` with the email token. The fresh Google subject and email must match the pending identity. The transaction rechecks eligibility, address, single registration method and credential before marking the address verified. Failure rolls back token consumption. A Google nonce remains spent after a verified exchange. Obtain a fresh challenge for each attempt. Success requires a separate login.

**Resend** — `POST /v1/auth/resend-verification` charges subnet and canonical email quotas before account lookup. Admitted requests return the same `202` notice for unknown, verified and pending accounts, including ambiguous delivery outcomes. The user lock serialises replacement and verification. Only the current link can succeed.

**B09.4 recovery** — `POST /v1/auth/forgot-password` checks the email, shared quotas and database availability before admitting a bounded background task. The `202` notice is independent of the account lookup and mail outcome. Only active password accounts qualify. A replacement invalidates earlier recovery links. Submit the 20-minute fragment token and a different 10–128 character password by explicit POST to `/v1/auth/reset-password`. A successful reset verifies the address, revokes outstanding actions and every session family, and sends a confirmation after commit. Login is a separate step. Google identities are unchanged. Production recovery returns `503` while delivery is on hold.

| Method & Path | Auth | Success | Purpose |
| :--- | :--- | :--- | :--- |
| `GET /healthz` | Public | `200` | Liveness check (`{"status":"ok"}`; retained) |
| `GET /readyz` | Public | `200` / `503` | Postgres + Redis connectivity probe |
| `POST /v1/auth/register` | Public | `202` | Register email/password account & send verify link (uniform anti-enumeration response) |
| `POST /v1/auth/login` | Public | `200` | Authenticate email/password (`email_verified=TRUE` required) → issue tokens |
| `POST /v1/auth/google/nonce` | Public when enabled | `200` | Begin sign-in for one installation and obtain a five-minute challenge |
| `POST /v1/auth/google` | Public when enabled | `200` | Verify Google Credential Manager `id_token` and consume its challenge → login or create Google account (`409` if email exists unlinked) |
| `POST /v1/auth/verify-email` | Public when enabled | `200` | Redeem single-use verification token (`24h` TTL) with registration proof |
| `POST /v1/auth/resend-verification` | Public | `202` | Re-issue verification link (uniform anti-enumeration response) |
| `POST /v1/auth/forgot-password` | Public | `202` | Request password reset link (`20m` TTL; uniform anti-enumeration response) |
| `POST /v1/auth/reset-password` | Public | `200` | Redeem reset token, update Argon2id hash, revoke all `user_sessions` |
| `POST /v1/auth/refresh` | Refresh token | `200` | Rotate opaque refresh token, enforce 15d cap & reuse detection |
| `POST /v1/auth/logout` | `[UserAuth]` | `204` | Revoke caller's current `sid` session & ban current `jti` |
| `POST /v1/auth/logout-all` | `[UserAuth]` | `204` | Revoke all active `user_sessions` for caller & set Redis cutoff |
| `GET /v1/auth/sessions` | `[UserAuth]` | `200` | List active unrevoked, unexpired sessions for caller |
| `DELETE /v1/auth/sessions/{sessionId}` | `[UserAuth]` | `204` | Revoke a specific session owned by caller |
| `GET /v1/account/profile` | `[UserAuth]` | `200` | Fetch non-financial account metadata & linked auth methods |
| `PATCH /v1/account/profile` | `[UserAuth]` | `200` | Update non-financial profile preferences (`preferred_locale`) |
| `POST /v1/account/link-google/nonce` | `[UserAuth]` | `200` | Begin Google linking for this user, session and device |
| `POST /v1/account/link-google` | `[UserAuth]` | `200` | Add Google sign-in after explicit consent and current password verification |
| `DELETE /v1/account` | `[UserAuth]` | `202` | Re-auth verified immediate credential wipe + 30-day DPDP deletion queue |

> Full request/response JSON schemas and field constraints live in [openapi.v1.yaml](./openapi.v1.yaml).

---

## 3. Request & Response Contracts (Key Payloads)

### B08.1–B08.2 Google ID token verification and sign-in

`identity.NewGoogleAuthentication` creates the verifier and Redis policies once at startup. Set `PAYPLAN_GOOGLE_ENABLED=true` only for development or testing with Redis, PostgreSQL, a Web audience and at least one approved Android presenter. Production stays disabled regardless of the flag. Disabled Google routes return `503` after any required bearer checks.

- Use the existing Web OAuth client from [Google Sign-In setup](../google-sign-in-setup.md) as `PAYPLAN_GOOGLE_WEB_CLIENT_ID`. The local `PAYPLAN_GOOGLE_CLIENT_ID` alias works too. If both are present they must agree. ID token verification needs no client secret.
- The Web client is the sole accepted audience. For [Android cross-client presentations](https://developers.google.com/identity/openid-connect/openid-connect), set `PAYPLAN_GOOGLE_ANDROID_CLIENT_IDS` to the comma-separated, environment-specific Android OAuth client IDs allowed as `azp`. A present presenter must be the Web client or an explicitly configured Android client. A project number or package name cannot substitute for this check.
- Call `POST /v1/auth/google/nonce` with `device_id`. Pass the returned `nonce` to Credential Manager. Send `challenge_id`, the signed `id_token` and the same `device_id` to `POST /v1/auth/google`. The server binds the handle to Android sign-in, the configured Web audience and the installation UUID. This identifies the flow and does not attest the device. A valid signed nonce is consumed before database work. Obtain a new challenge after a lost response or failed exchange.
- A returning subject keeps the original PayPlan email and locale. For new subjects a matching email returns `409 ACCOUNT_LINK_REQUIRED`. Otherwise a third-party address returns `403 EMAIL_NOT_VERIFIED`. With simulated delivery enabled, persist a pending user, Google identity and action together. Repeat sign-in never resends or issues a session before confirmation. Refresh and protected requests require a verified Google link dating from or before session creation. A future unlink must also revoke those sessions transactionally.
- Use only the verified `(google, sub)` as provider identity. Require a verified email. Per [Google's backend guidance](https://developers.google.com/identity/sign-in/android/backend-auth), Gmail and verified Workspace identities with a signed hosted domain are Google-authoritative. For third-party addresses require separate inbox proof before relying on current email ownership. Even an authoritative address cannot silently link accounts.

### B08.3 Explicit Google linking

1. Obtain a password session for the verified PayPlan account. Ask the user to approve adding Google sign-in. Send `{}` to `POST /v1/account/link-google/nonce` with the bearer token. The five-minute challenge is bound to linking, the Web audience and the authorised user, session and device.
2. Pass `nonce` to Credential Manager. Send `consent: true`, `challenge_id`, `id_token` and `current_password` to `POST /v1/account/link-google` on the same session. Use a fresh Google token issued less than five minutes ago. A verified exchange consumes the challenge before password verification. Start again after any failed or lost response.
3. Both verified canonical emails must match. A third-party address must already have independent verification on the password account. This flow cannot mark it verified. Occupied identities return `409 GOOGLE_ALREADY_LINKED`. Different addresses return `409 EMAIL_MISMATCH`. Neither response reveals the other account.
4. Success returns `UserProfile` with both methods enabled. No sessions are created, extended or revoked. No existing email or credential changes. The Android consent and nonce flow still needs implementation and testing.

### Standard Session Token Bundle (`POST /v1/auth/login`, `/google`, `/refresh`)
```json
{
  "token_type": "Bearer",
  "access_token": "<EdDSA JWT>",
  "access_expires_in": 900,
  "access_expires_at": "2026-12-19T02:00:00Z",
  "refresh_token": "<base64url 32-byte CSPRNG>",
  "refresh_expires_at": "2027-01-03T01:45:00Z",
  "session": {
    "id": "01941234-...",
    "device_id": "01945678-...",
    "auth_method": "password",
    "expires_at": "2027-01-03T01:45:00Z"
  },
  "user": {
    "id": "0194abcd-...",
    "email": "user@example.com",
    "email_verified": true,
    "preferred_locale": "en",
    "auth_methods": {
      "password": true,
      "google_linked": false
    },
    "created_at": "2026-12-19T01:45:00Z"
  }
}
```
Refresh returns the six token fields and `session_id`, omitting the nested `session` and `user`. The replacement retains the original `refresh_expires_at`. Both responses include `Cache-Control: no-store` and `Pragma: no-cache`.

### Standardized Error Envelope
API errors use the following envelope. The body request ID matches the server-generated `X-Request-ID`. A degraded `/readyz` keeps its existing 503 probe schema.
```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid email or password.",
    "request_id": "req_01J..."
  }
}
```
Optional `details` array (`[{"field":"new_password","reason":"min_length_10"}]`) is included **only** on `422 VALIDATION_ERROR`.
Validation reasons are `required`, `min_length_N`, `max_length_N`, `invalid_format` and `invalid_choice`. Lengths count Unicode code points. Messages never include the input or underlying error. Unexpected database errors, including unique violations and missing rows, default to 500. Only an endpoint with sufficient context may translate these into an approved public outcome.

---

## 4. Status Codes & Standardized Error Taxonomy

| HTTP | `error.code` | Returned On | Client Handling |
| :--- | :--- | :--- | :--- |
| `400` | `MALFORMED_JSON` | Missing Content-Type, malformed JSON, trailing tokens, unknown or duplicate fields, nulls or type mismatches | Check request encoding and schema |
| `400` | `INVALID_OR_EXPIRED_TOKEN` | Verification or password reset token invalid, expired, used, or revoked | Prompt user to request a fresh link |
| `401` | `INVALID_CREDENTIALS` | Wrong password or unknown email on `/login`, `/link-google`, or `DELETE /v1/account` | Prompt retry |
| `401` | `INVALID_GOOGLE_TOKEN` | Google ID token failed signature, `iss`, `aud`, `exp`, or `email_verified != true` check | Retry Google Credential Manager |
| `401` | `UNAUTHORIZED` | Missing/malformed `Authorization: Bearer` header or invalid JWT signature/claims | Refresh once or sign in |
| `401` | `TOKEN_EXPIRED` | Access JWT `exp` elapsed | Trigger single-flight `/v1/auth/refresh` |
| `401` | `TOKEN_REVOKED` | Access JWT blocked via `revoked_before`, `session_revoked`, or `jti_ban` | Trigger `/v1/auth/refresh` or clear session if refresh fails |
| `401` | `INVALID_REFRESH_TOKEN` | Unknown or device-mismatched refresh token (malformed credentials fail schema validation with 422) | Clear local auth session; prompt login |
| `401` | `SESSION_EXPIRED` | Refresh attempted past immutable 15-day `user_sessions.expires_at` | Clear local auth session; prompt re-auth |
| `401` | `SESSION_REVOKED` | Session was logged out or revoked by password reset / support | Clear local auth session; prompt login |
| `401` | `TOKEN_REUSE_DETECTED` | Already-rotated refresh token re-presented (family wiped immediately) | Clear local auth session immediately; alert user to re-login |
| `403` | `EMAIL_NOT_VERIFIED` | Correct password entered on `/login`, or protected endpoint reached while `email_verified=FALSE` | Show "Verify your email" + Resend button |
| `403` | `ACCOUNT_BLOCKED` | Correct password for a blocked account. Deleted accounts return generic invalid credentials during login. | Clear local auth session and show support contact |
| `404` | `SESSION_NOT_FOUND` | `DELETE /v1/auth/sessions/{sessionId}` ID missing or owned by another user | Refresh active sessions list |
| `409` | `ACCOUNT_LINK_REQUIRED` | `/v1/auth/google` matched an existing email/password account without an OAuth link | Prompt password login then `POST /v1/account/link-google` |
| `409` | `GOOGLE_ALREADY_LINKED` | `/v1/account/link-google` attempted when user already has Google linked or `sub` belongs to another account | Display linked state / error |
| `409` | `EMAIL_MISMATCH` | Google `id_token` email differs from authenticated user's verified email during explicit link | Ask user to pick matching Google account |
| `400` | `INVALID_CLIENT_ADDRESS` / `INVALID_REQUEST` | Invalid trusted forwarding chain or unreadable body | Check the request or proxy |
| `403` | `ORIGIN_DENIED` | Disallowed web origin or preflight | Check the web allowlist |
| `404` | `NOT_FOUND` | Unknown route | Check API path |
| `405` | `METHOD_NOT_ALLOWED` | Unsupported method on a known path | Check Allow header |
| `413` | `PAYLOAD_TOO_LARGE` | Request exceeds configured body cap | Fail cleanly |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | Invalid, duplicate or unsupported Content-Type, charset or content coding | Send uncompressed UTF-8 JSON |
| `422` | `VALIDATION_ERROR` | Invalid email format, password `< 10` or `> 128` chars, invalid UUID, bad `preferred_locale` | Highlight field error |
| `429` | `RATE_LIMITED` | Redis rate limit exceeded (`Retry-After` header set) | Show cooldown timer |
| `500` | `INTERNAL_ERROR` | Unexpected internal error, serialization failure or panic before response commitment | Report request ID |
| `503` | `SERVICE_UNAVAILABLE` | Required dependency or rate-limit enforcement unavailable | Local offline planning keeps working |

---

## 5. Input Validation & Authorization Rules

### Input Validation
- **`email`:** Trim whitespace, Unicode NFKC + lowercase (`strings.ToLower`), require RFC-5322 single address (`net/mail.ParseAddress` + no display name + length `3..320` + domain contains `.`).
- New passwords require 10–128 UTF-8 code points. Login accepts 1–128 per `LoginRequest`, so short guesses follow the same verification path. Preserve whitespace and Unicode exactly. Reject invalid UTF-8 and never truncate passwords.
- **`device_id`** carries the client installation UUIDv4 on login and refresh. The server computes HMAC-SHA256 of its lowercase canonical form. Keep sending the installation UUID when refreshing. The returned `session.device_id` is a separate database identifier.
- **`app_version`:** Optional string `1..32` chars matching `^[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9._-]+)?$`.
- **`preferred_locale`:** Enum `'en' | 'ml' | 'hi'`.
- **`token` (email verify / reset):** Base64url-encoded 32 bytes (43 unpadded chars, strict regex `^[A-Za-z0-9_-]{43}$`), hashed via `SHA-256` before DB lookup.
- **`refresh_token`:** Base64url-encoded 32 bytes (`^[A-Za-z0-9_-]{43}$`).

### Authorization (`[UserAuth]` Middleware)
1. Extract `Authorization: Bearer <jwt>` (reject multiple headers or non-Bearer schemes).
2. Verify signature strictly using **`EdDSA`** (`kid` lookup in configured public keyring; reject `alg=none`, `HS*`, `RS*`).
3. Require the configured issuer, exactly `["payplan-api"]` and `iat <= now < exp <= iat + 900`. Use synchronised clocks. There is no expiry grace period.
4. Validate `sub`, `sid`, `did`, `jti` are well-formed UUIDs.
5. B07.3 confirms account, device, session and revocation state in PostgreSQL before granting access (§7).
6. Attach `AuthContext{UserID, SessionID, DeviceID, JTI, IssuedAt}` to `context.Context`. No endpoint trusts `user_id` from request bodies/query params.

---

## 6. JWT Signing, Claims & Key Rotation

- B07.1 pins **EdDSA (Ed25519)** in `github.com/golang-jwt/jwt/v5`. Verification only returns claims. The service never authorises an operation.
- **Header:** `{"alg":"EdDSA","typ":"JWT","kid":"pp-jwt-2026-12"}`
- **Claims:**
  - `iss`: configured API issuer URL (e.g. `https://api.payplan.in`)
  - `aud`: `["payplan-api"]`
  - `sub`: `users.id` (UUID)
  - `sid`: `user_sessions.id` (UUID)
  - `did`: `devices.id` (UUID)
  - `jti`: unique random UUIDv4 per minted access token
  - `iat` is the issuance time in whole Unix seconds and also the earliest valid time. B07.1 accepts exactly these eight claims, without a separate `nbf`.
  - `exp`: **`min(iat + 900, floor(user_sessions.expires_at))`** — **hard guarantee that an access JWT never remains valid past the 15-day maximum session expiry.**
  - **Zero PII:** `email`, name, and financial data are never placed inside JWT claims.

### API startup and rotation

Production API servers require all four settings below. Development and testing generate an ephemeral per-process key only when all four are absent. Migrations need none of them.

| Setting | Required value |
| --- | --- |
| `PAYPLAN_JWT_ISSUER` | Exact HTTPS origin without a trailing slash, path, query or fragment |
| `PAYPLAN_JWT_ACTIVE_KID` | Unique public identifier matching `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$` |
| `PAYPLAN_JWT_PRIVATE_KEY` | Standard padded base64 of the 64-byte Ed25519 private key, injected from secret storage |
| `PAYPLAN_JWT_VERIFY_KEYS` | JSON object mapping 1–16 distinct IDs to unique public keys in standard padded base64 (32 bytes each), including the matching active key |

Use independently generated Ed25519 keys for each environment. Generate each new pair with a cryptographic random source and a fresh ID. Never log environment values or the compact bearer token.

1. Roll out the old and new public keys to every verifier while the old signer is active.
2. After every verifier has both keys, switch the active ID and private key together. Restart instances to reload settings.
3. Retain the old public key for at least 16 minutes after the **last** old-key issuance. Then remove it from every verifier. This rollout margin does not extend JWT validity. If a key is compromised, remove it immediately and expect affected tokens to fail.

---

## 7. Token Revocation & Redis Failure Handling

**Authoritative Source Invariant:** PostgreSQL (`user_sessions.revoked_at`, `user_sessions.expires_at`, `users.status`, `users.email_verified`) is the single source of truth for revocation. Redis accelerates hot-path access checks and never overrides or holds durable revocation state alone.

### Write Path (Logout, Logout-All, Session Revoke, Reset Password, Reuse Detected, Account Delete)
1. Commit revocation in PostgreSQL **first** inside the ACID transaction.
2. Best-effort write Redis markers (`15m` TTL = max access token lifetime):
   - Single session (`logout`, `DELETE /sessions/{id}`): `SET auth:session_revoked:{sid} 1 EX 900` + `SET auth:jti_ban:{jti} 1 EX <remaining_exp>`.
   - A replay writes only the affected session marker, bounded by 900 seconds and remaining session lifetime.
   - Account-wide actions (`logout-all`, `reset-password`, `DELETE /account`, admin block) write `auth:revoked_before:{user_id}` for 900 seconds.
3. If Redis write fails: log structured warning/alert (`revocation_cache_write_failed`) and **succeed** the request because PostgreSQL already recorded revocation (and clients discard tokens locally).

### Read Path (`UserAuth` Middleware) & Redis Failure Mode
1. **Bearer verification** accepts a single Authorization header. Missing credentials receive a 401 challenge. Invalid JWTs receive a 401 challenge with `invalid_token`. Conflicting transports and duplicate headers return 400 with `invalid_request`.
   - B07.3 reads no session state from Redis. The middleware checks the password revision and the user, device and session in one PostgreSQL snapshot. Only validated claims reach `identity.FromContext`.
2. **PostgreSQL decides every grant** as specified in [the revocation design](05-security-caching.md). B07.3 binds `sub`, `sid` and `did` to the same live session and enforces account eligibility, revocation and expiry even if Redis is healthy. A missing marker or Redis outage cannot grant access.
   - Reject invalid state with `401` (`TOKEN_REVOKED` / `SESSION_EXPIRED`) or `403` (`ACCOUNT_BLOCKED` / `EMAIL_NOT_VERIFIED`). Return `503 SERVICE_UNAVAILABLE` when PostgreSQL cannot confirm access.
3. **Rate Limiter During Redis Failure:**
   - Production fails closed with HTTP 503 when the limiter cannot decide. Only explicit development/testing configuration may use the bounded local fallback. Login and refresh quotas always fail closed.

---

## 8. Concurrent Refresh-Request Handling

### B07.2 internal service

`SessionService.Create` accepts the password verifier's internal result and a canonical UUIDv4 installation ID. It rechecks the active, verified user, credential timestamp and proof of the verified password hash. Device ownership uses the unique user and installation HMAC pair. A disabled or revoked installation cannot be reactivated by login.

Provision a separate, stable `PAYPLAN_DEVICE_HMAC_KEY` as standard padded base64 of 32 random bytes for every production API instance. Changing it breaks existing installation bindings. Development and test services generate a temporary key only when this setting is absent.

`Rotate` accepts a 43-character canonical base64url token and the installation ID. PostgreSQL stores only SHA-256 of the encoded token. Each replacement points to its consumed parent. Every session retains its initial 360-hour deadline. Issuance, rotation and replay audit records contain opaque database IDs and fixed event names. B07.3 exposes both operations through the versioned API.

```text
Android TokenManager (single-flight Mutex)
   ├─ Coroutine A gets 401 ─┐
   └─ Coroutine B gets 401 ─┼─► 1 HTTP call: POST /v1/auth/refresh ──► PostgreSQL TX:
                                                                         SELECT ... FROM user_sessions WHERE id = $sid FOR UPDATE
                                                                         ├─ rotated_at IS NULL & valid: mark rotated_at, mint R_next, COMMIT
                                                                         └─ rotated_at IS NOT NULL: REVOKE session family, COMMIT, return 401
```

1. **Client Single-Flight Lock:** Android's network authenticator serializes token refresh inside a Kotlin `Mutex` (and JS bridge single-flight promise). Concurrent in-flight API calls encountering `401` wait on the single active refresh call; once it succeeds, queued callers retry with the newly rotated `access_token`.
2. **Server Pessimistic Lock (`SELECT ... FROM user_sessions WHERE id = $sid FOR UPDATE`):** Guarantees two requests for the same session arriving simultaneously cannot both see `rotated_at IS NULL` or race-insert conflicting tokens.
3. **[RFC 9700 rotation](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14.2)** has no retry grace period. Reuse of an already rotated credential in a live family revokes that family, even after a lost response. Commit the revocation and `refresh_reuse_detected` audit together before publishing a best-effort session denial and returning `ErrRefreshReuse`. The refresh handler maps that result to `401 TOKEN_REUSE_DETECTED`. Other sessions remain independent.

---

## 9. Android Authentication & Session Lifecycle

### Mapping Existing Code to Phase 3 Targets
- **Retained:** [PayPlanGoogleSignInModule.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/google/PayPlanGoogleSignInModule.kt) (`CredentialManager` + `GetSignInWithGoogleOption`), [google.ts](../../mobile/src/core/auth/google.ts) (`GOOGLE_WEB_CLIENT_ID`), [KeystoreKeyWrapper.kt](../../mobile/android/core-data/src/main/kotlin/app/payplan/core/data/security/KeystoreKeyWrapper.kt), [CheckedPreferences.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/CheckedPreferences.kt), [network_security_config.xml](../../mobile/android/app/src/main/res/xml/network_security_config.xml).
- **Replaced / Retired in Phase 3:** [gateway.ts](../../mobile/src/core/auth/gateway.ts) (`devPreviewGateway`, `'123456'`, `requestOtp`, `verifyOtp`), [useSignIn.ts](../../mobile/src/features/auth/hooks/useSignIn.ts), [SignInScreen.tsx](../../mobile/src/features/auth/screens/SignInScreen.tsx), `OtpScreen.tsx`, `useOtp.ts`, plus legacy phone-OTP Kotlin files (`AuthRepository.kt`, `LocalAuthStores.kt`, `Login.kt`, `PhoneNumber.kt`, `AuthEntities.kt`).

### Android Keystore-Backed Token Storage
- Reuses `KeystoreKeyWrapper` with a dedicated AES-256-GCM alias (`payplan_auth_session_kek`) in `AndroidKeyStore` (no Jetpack `security-crypto` deprecated dependency; identical pattern to `payplan_db_kek` in [KeystoreKeyWrapper.kt](../../mobile/android/core-data/src/main/kotlin/app/payplan/core/data/security/KeystoreKeyWrapper.kt)).
- Stores encrypted session blob in private `SharedPreferences` (committed synchronously and wiped via `clearAndCheckCommit()` in [CheckedPreferences.kt](../../mobile/android/app/src/main/java/app/payplan/mobile/CheckedPreferences.kt)) — **never** in React Native `AsyncStorage`, plain prefs, or logs.
- Persists a separate random per-install `device_install_id` UUID (survives logout; wiped on uninstall or explicit account delete) sent as `device_id` during login/refresh.
- `access_token` stays in native/authenticated client HTTP layer (or returned only as redacted session state `{ signedIn, email, authMethod, sessionExpiresAt }` to React Native UI where possible) so JS logs cannot accidentally leak tokens.

### Session Lifecycle States on Phone
1. **Anonymous (Default, `FR-1`):** Local Room/SQLCipher + Go `.aar` engine active; `AuthState = SignedOut`; zero auth network calls.
2. **Sign-In / Verify:**
   - Email/Password: `POST /v1/auth/register` → "Check your email" screen (`POST /v1/auth/resend-verification`) → deep link opens app (`https://payplan.in/verify-email#token=...`) → app submits `POST /v1/auth/verify-email` → user logs in via `POST /v1/auth/login`.
   - Google (planned Android integration) — obtain a sign-in challenge, pass its nonce to Credential Manager and exchange the ID token with the challenge ID. On `409 ACCOUNT_LINK_REQUIRED` prompt password login and offer the separate consent and linking flow.
3. **Active Session (`<= 15 days`):** Proactive refresh when `access_expires_at - now <= 60s` or reactive single-flight refresh on `401 TOKEN_EXPIRED`/`TOKEN_REVOKED`.
4. **Expired / Revoked / Reuse Detected (`401` from `/refresh`):** Wipe Keystore session blob via `clearAndCheckCommit()`, transition UI to `SessionExpired` banner ("Sign in again to resume backup/Plus sync"), **never touch or delete local financial Room DB**.
5. **Logout / Account Delete:**
   - `POST /v1/auth/logout` or `/logout-all` → wipe Keystore session blob (even if offline/network fails, local logout wipes tokens cleanly and queues/best-efforts server revocation).
   - `DELETE /v1/account` → require `current_password` or fresh Google `id_token` → server queues 30d deletion → wipe Keystore session blob + local SQLCipher DB if user confirmed full device wipe.

---

## 10. Anti-Enumeration & Anti-Takeover Controls

| Threat | Defense in V1 Contract |
| :--- | :--- |
| **Account Enumeration via `/register`, `/resend-verification`, `/forgot-password`** | Uniform `202 Accepted` status, identical JSON body/schema, constant-time dummy Argon2id/HMAC delay when absent, and out-of-band security notice emails instead of `409` or `404` HTTP differences. |
| **Account Enumeration via `/login` Unverified Probe** | Verify Argon2id password **before** checking `email_verified`. Wrong password always returns `401 INVALID_CREDENTIALS` even if the account is unverified; `403 EMAIL_NOT_VERIFIED` only returns when the password is correct. |
| **Pre-Hijacking via Unverified Email Squatting + Google Sign-In** | (1) Unverified password accounts cannot authenticate; (2) `POST /v1/auth/google` never auto-links onto any existing account (`409 ACCOUNT_LINK_REQUIRED`); (3) if an attacker squatted an unverified password row for `victim@gmail.com`, the real inbox owner proves inbox control via `POST /v1/auth/forgot-password` → `reset-password` (which atomically marks `email_verified = TRUE` upon verified reset token redemption and resets the password) before linking Google. |
| **Google ID token forgery** | Pin RS256 per [Google discovery](https://accounts.google.com/.well-known/openid-configuration). Require Google signature, `iss` of `https://accounts.google.com` or `accounts.google.com`, one configured Web audience, authorised presenter if supplied, `iat <= now < exp`, valid subject and verified email, and a matching single-use nonce. |
| **Verification / Reset Token Interception** | Tokens delivered in URL fragment (`#token=...`) so HTTP `Referer` / server access logs never capture raw secrets; web/app parses fragment and submits via `POST` body; server stores only `SHA-256(token)`, single-use `used_at`, short `20m` reset TTL, and kills all `user_sessions` on reset. |
| **Refresh Token Theft & Replay** | 32-byte CSPRNG opaque tokens, SHA-256 hashed in DB, bound to `device_id`, strict single-use rotation with `FOR UPDATE` family lock, and full session family revocation on reuse. |
| **Brute-Force / Credential Stuffing** | Multi-tier Redis sliding-window rate limits per IP subnet, per `HMAC(email)`, and progressive backoff; Argon2id (`64 MiB`, `t=3`, `p=2`) bounds attacker guess throughput. |

---

## 11. Readiness for B01.5

- **Ready:** All REST contracts, standardized error codes, OpenAPI 3.1 schemas ([openapi.v1.yaml](./openapi.v1.yaml)), token lifecycles, Redis failure semantics, and Android Keystore client integration flows are completely specified and ready for **B01.5 (Security, Rate Limiting & Middleware/Observability Implementation Planning or Verification)**.
