# ADR-0006: Optional Google sign-in alongside phone OTP

Status: accepted by the founder in the implementation chat on 2026-12-09.

The original FR-1, D-4 and NFR-10 product requirements remain: no account for
onboarding or everyday planning; authentication only for backup, restore and paid
features. MSG91 remains the OTP provider. Google is an additional way to establish
the same PayPlan session, not a requirement and not permission to start a backup
or purchase. M10 remains the historical authentication milestone; its scaffold is
being replaced ahead of provider activation.

Android uses Credential Manager's explicit Sign in with Google button. The API
issues a random five-minute nonce bound to an installation identifier. Android
sends the Google ID token over HTTPS. The backend validates the cryptographic
signature, configured web-client audience, issuer, expiry, subject and nonce;
Redis atomically consumes the nonce. No Google API access scopes or client secret
are embedded in Android. Firebase is not introduced.

Provider identities are separate `(provider, HMAC(subject))` records. Phone
numbers and Google subjects use distinct HMAC namespaces. Google users need no
phone number. No email or name is retained; neither email nor a matching device
implicitly links accounts. Linking/recovery across providers is deferred until
an explicit proof-of-both-identities flow is designed.

Both methods create 15-minute access JWTs and random, hashed, rotating refresh
tokens. Refresh families last at most 7 days from login; rotation does not extend
that deadline. PostgreSQL row locks serialise refreshes. Reuse or a device
mismatch revokes the family, including access via the live session check.
The installation ID is a binding hint, not hardware attestation.

OTP remains six digits, five minutes, single use, with five wrong attempts causing
a 15-minute server lock. Resend never resets failures. Redis enforces phone,
installation and direct-peer IP limits. Raw forwarded IP headers are ignored.
Redis is security state: deploy persistence, no eviction and authentication;
availability failures deny authentication, while the local planner still works.

Real Android sessions are stored in a separate atomic file encrypted by an
Android Keystore AES-GCM key in `noBackupFilesDir`. The existing SQLCipher planner
database is unchanged. Legacy fake sessions are not upgraded into real sessions.
All installed build variants use the remote repository; fakes remain test helpers.
Sign-out reports success only after server revocation. Network failure leaves the
session visible with a retry message. Credential Manager state is cleared after
successful PayPlan sign-out. Refresh requests are serialised and never silently
retried after ambiguous network failure.

Deployment, SMS spending, Google Cloud provisioning and production migrations are
not performed by this change. Play Integrity enforcement from ADR-0002 T-4,
operational abuse monitoring, certificate-pinning rollout, and live device/provider
acceptance remain release gates; do not call this production verified.
