# Authentication setup and verification

PayPlan still works without an account. Settings → Account → Sign in offers
Google, phone OTP, and Continue without account. Successful sign-in returns to
Settings. Backup, restore and purchase implementations are separate milestones;
this change does not invent or automatically activate them.

## Local configuration

The backend is disabled by default (`PAYPLAN_AUTH_ENABLED=false`). With no
configuration, auth endpoints return 503 and the Android UI explains that login
is unavailable. There is no fixed development OTP in an installed APK.

1. Provision a dedicated PostgreSQL database/role and Redis instance. Keep existing
   application databases untouched. Apply `backend/internal/auth/schema.sql`
   explicitly to the new database, once, using the migration/admin role. The API
   never runs schema changes. Runtime needs SELECT/INSERT/UPDATE on these auth
   tables, not schema modification or superuser access.
2. Copy the variable names from `.env.example` into your secret manager or local
   process environment. `.env` is not automatically loaded by the Go executable.
   Set database/Redis URLs and two **independently generated** 32-byte base64
   secrets for `PAYPLAN_JWT_KEY` and `PAYPLAN_PHONE_HMAC_KEY`. Never commit them.
3. Configure one or both providers below, then set `PAYPLAN_AUTH_ENABLED=true`.
   An omitted provider returns 503; invalid storage/key configuration prevents
   server startup. Do not enable public SMS traffic before the release gates below.
4. Serve the API over HTTPS. Set Android build properties/environment variables
   `PAYPLAN_API_URL=https://your-api-host` and `PAYPLAN_GOOGLE_CLIENT_ID` to the
   web OAuth client ID. Public IDs/URLs are not secrets. There is no client secret
   in an APK and no cleartext exception, even in debug builds.

## Google Cloud

1. Create/select the intended Google Cloud project. Configure Google Auth Platform
   branding, audience and test users. Supply the real support contact and production
   privacy-policy/terms URLs; the screen does not contain invented legal links.
2. Create Android OAuth clients for `in.payplan.app` and each signing certificate
   you use: local debug and Google Play App Signing production fingerprints.
   Register the appropriate SHA-1 certificate fingerprint for each client.
3. Create a **Web application** OAuth client in the same project. Use that ID as
   `PAYPLAN_GOOGLE_CLIENT_ID` on the backend and in the Android build. This flow
   exchanges an ID token, so it does not require a web redirect callback or a
   client secret in Android. Do not substitute the Android client ID as audience.
4. Verify on a device with Google Play services: first login, returning user,
   different account, account-picker cancellation, unavailable network, and
   expired/replayed token. Moving from testing to production requires the relevant
   Google consent/verification steps for your project.

References: [Credential Manager implementation](https://developer.android.com/identity/sign-in/credential-manager-siwg-implementation),
[backend token verification](https://developers.google.com/identity/sign-in/android/backend-auth).

## MSG91

Create/approve the OTP template and sender requirements for your account/region.
The OTP template must contain `##OTP##`. Configure `PAYPLAN_MSG91_AUTH_KEY` and
`PAYPLAN_MSG91_TEMPLATE_ID` only on the backend. The API generates the code and
sends it through MSG91 with six digits and five-minute expiry; verification and
single-use enforcement happen in PayPlan Redis, not on the phone. Codes, phone
numbers, provider responses and tokens must never be logged.

Reference: [MSG91 SendOTP](https://docs.msg91.com/en/otp/sendotp).

## API contract

All POSTs accept JSON, up to 16 KiB, and a `device_id` (16–128 URL-safe characters).
Android uses a random UUID saved in encrypted local auth storage. Responses use
`Cache-Control: no-store`. No endpoint takes an admin role or money data.

| Route | Additional input | Success |
| --- | --- | --- |
| `POST /v1/auth/otp` | `phone` in Indian E.164 format | `retry_after: 60` |
| `POST /v1/auth/verify` | `phone`, `code` | session |
| `POST /v1/auth/google/challenge` | none | `nonce` |
| `POST /v1/auth/google` | `id_token`, `nonce` | session |
| `POST /v1/auth/refresh` | `refresh_token` | rotated session |
| `POST /v1/auth/logout` | `refresh_token` | 204; idempotent |
| `GET /v1/auth/me` | Bearer access JWT in header | `user_id`; checks live family |

A session has `user_id`, `provider`, `access_token`, `refresh_token`, `expires_at`
and `refresh_expires_at` (Unix seconds). The refresh lifetime is fixed at seven
days measured from login. Rotation does not
extend that deadline. This policy applies to newly created sessions; existing
stored session deadlines are not retroactively changed.

Errors have `error`, `retry_after` and
`tries_left`: 400 invalid input, 401 wrong code/unauthorised, 429 locked/rate
limited, 503 provider/storage unavailable. Clients must not retry refresh requests
automatically: if a response is lost after rotation, reuse revokes the family
and the user must sign in again. Future protected features must use the same
signature + live-session checks as `/me`; UI signed-in state grants no entitlement.

Limits: 60 API calls/IP/minute, 30 POSTs/device/minute; SMS sends are additionally
limited to 1/phone/minute, 5/phone/hour, 5/device/hour and 20/IP/hour. The API uses
the socket peer, so behind a proxy this is intentionally conservative. Configure
trusted proxy handling explicitly before scaling; never blindly trust client
`X-Forwarded-For`. Enforce edge limits, provider spend caps, Redis persistence/no
eviction and the planned Play Integrity gate before public SMS activation.

## Verification

Backend: `go test ./...`, `go vet ./...`, `go test -race ./...` where a compatible
C toolchain exists, and `govulncheck ./...`. Test doubles verify OTP locks, nonce
replay, signed Google token validation, audience/issuer failures, and provider
error redaction. Live Google/MSG91 success requires configured accounts.

For real, disposable PostgreSQL integration tests (no existing database touched):

```powershell
cd backend
python scripts/test_auth.py --postgres-bin 'C:\Program Files\PostgreSQL\18\bin'
```

The runner creates a temporary password-protected cluster on a random loopback
port, applies the schema, tests identity separation, concurrent refresh, reuse
revocation, logout and expiry, then stops/removes only its own cluster.

Android requires the repository-pinned SDK/NDK/toolchain and the real engine AAR
(`make engine-aar`). Run `resolveAndLockAll --write-locks`, affected module unit
tests, ktlint, detekt, lint and device tests. Verify account-free onboarding,
English/Malayalam sign-in UI, cancellation, server lock display, sign-out failure,
process restart, token storage and API 26/30/33/34+ behavior on devices/emulators.

## Recovery and gotchas

- **Wrong audience/signing certificate:** Google login fails even when the picker
  opens. Use the web-client audience on both sides, register each Android signing
  fingerprint, and test the actual release-signed build.
- **Implicit linking:** matching emails/devices do not prove ownership. No linking
  is performed; use the same login method to return to an existing account.
- **Refresh races:** parallel refresh requests can look like theft. Android
  serialises refreshes; the database test exercises concurrent requests and reuse.
- **HMAC key loss/rotation:** changing it disconnects stored identities and device
  bindings. Back it up securely; plan a versioned migration before rotation.
- **Redis reset/eviction:** could erase OTP locks/limits. Use persistent, dedicated,
  authenticated Redis with no eviction, monitoring and upstream limits.
- **Rollback:** disable auth and roll back the app/server deployment; leave the
  new auth tables intact. No existing planner schema/data was migrated. Take a
  backup before production application. Do not drop identities/tokens to roll back.
- **Not a release sign-off:** Play Integrity, operational retention/deletion,
  production TLS/pinning and live provider/device acceptance remain to be completed.
