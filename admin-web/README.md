# PayPlan administration · Phase 6

The web app and API are separate from customer authentication. No admin account is created by default. Serve the built app on a dedicated HTTPS host. Proxy only /admin/v1/* on that host, preserving Host and replacing forwarded address and protocol headers at the trusted edge. Block direct backend access. Do not log cookies or request bodies.

## Enable in a test environment

1. Use the existing backend configuration and migration runner to apply backend/migrations/0002_admin.sql and backend/migrations/0003_operations.sql after 0001, then apply backend/migrations/0004_account_directory.sql to allow directory audit events. Use the restricted API role for serving requests. Redis is required.
2. Configure PAYPLAN_ADMIN_ORIGIN as the exact HTTPS origin without a trailing slash, PAYPLAN_ADMIN_CIDRS as comma-separated client networks excluding proxies, and PAYPLAN_ADMIN_KEY as a dedicated random 32-byte key encoded in standard Base64. Keep it in a secret manager. Replacing it without migrating the encrypted seeds prevents login.
3. In backend, use go run ./cmd/admin-create with a provisioning database login and the same admin configuration. Supply a single JSON object from a private pipe with email, password (15 or more characters), role, secret (20–64 random bytes as uppercase unpadded Base32) and code (current six-digit authenticator code as a string). Enroll the secret in the operator's authenticator securely using TOTP, SHA-1 and a 30-second period. Never pass secrets on the command line. The enrollment code is consumed.
4. Build admin-web with npm run build. Serve dist at the configured origin. Sign in with the next code. One session per admin lasts up to 30 minutes. Five failed attempts lock login for 15 minutes. The subnet quota is 30 requests per minute across admin routes.

## Access and recovery

POST /admin/v1/login accepts email, password and code. All three roles (super_admin, support and content) may GET /admin/v1/session and POST /admin/v1/logout. Only super_admin can GET /admin/v1/audit for the last 50 events. Requests require X-PayPlan-Admin set to 1. State changes require the configured Origin. No financial records or backup data are exposed.

A privileged operator can disable an account by setting admin_accounts.enabled to false. Changing a role, email or credentials also revokes its session. For a lost factor, disable the account and arrange verified re-enrollment through a privileged operator. There is no web reset or automatic key rotation. Record the provisioning operator in the change log. The provision event identifies the account created. The API cannot update or delete audit events. Database owners remain a trust boundary. Requests rejected before the admin handler (including quota denials) use HTTP logs.

To roll back access, block the host, unset all three admin variables, restart the API and revoke outstanding admin sessions before re-enabling. Retain the migration and audit history.

## Operator workflows

All dashboard paths below are relative to /admin/v1. Permission checks run on the server. A successful write and its audit entry commit together. The audit view includes the target ID where available and a shortened keyed network fingerprint.

- Support and super admins can POST directory for 50 non-deleted accounts at a time. The request accepts partial email or UUID search, status, verified, sort, desc and offset. Sorting uses the user ID to break ties. The directory returns email and basic account metadata. Search terms and returned rows stay out of the audit log. Keep request bodies out of access logs.
- Support and super admins may POST lookup with an exact email or user ID. Results omit email, credentials and personal finance data. POST open creates a categorized support case from Accounts. POST claim assigns an open case to the current operator. Only its owner may POST resolve. GET tickets and GET requests take offsets in multiples of 50. The 51st result indicates a next page. Refresh after concurrent changes.
- Only super admins may POST block, unblock or force-logout with id and confirm matching the action. Blocking revokes current sessions. Unblocking requires a new login. The mobile authorization layer checks the database on protected calls. For a mistaken block, unblock the account and ask the user to sign in again.
- Deletion stays user-initiated. Only super admins can POST retry for failed cleanup after identity erasure. This requeues work for the existing maintenance job. It never marks a request complete. The request ID and completion time provide a receipt.
- GET overview reports surviving accounts and recent device activity. These are account counts, not exact app opens or retention. GET health reports the last successful request and operational counters. Billing and cloud totals await Phases 5 and 3. Crash and retention telemetry are absent.
- Content and super admins may GET content and POST save, publish or withdraw. Each write checks the expected revision. Only super admins may GET flags and POST rollout (0–100). Use 0 to pause a flag. Avoid personal or secret data in published text.
- While configured, GET /v1/updates on the customer API serves published announcements, plain-text parser settings, presets and flag percentages. This is a public, rate-limited feed. Templates and assistant prompts stay internal. Mobile consumption, percentage assignment on devices, external support intake and push delivery are separate integrations. Withdrawing an item removes it from future responses.
- To reverse a change, withdraw its publication or publish a corrected draft. Retain both migrations and audit history. Disable the admin configuration to unmount both admin routes and the updates feed.

## Phase 6 files

Paths relative to the isolated repository root

- Account directory in admin-web/src/Accounts.tsx, admin-web/src/accounts.css, backend/internal/admin/directory.go and backend/internal/admin/directory_test.go.
- Dashboard and API client in admin-web/src/Dashboard.tsx and admin-web/src/api.ts.
- Operations and tests in backend/internal/admin/operations.go and backend/internal/admin/operations_test.go. Data changes in backend/migrations/0003_operations.sql.
- UI and tests in admin-web/src/App.tsx, admin-web/src/app.css and admin-web/src/App.test.tsx. Setup in admin-web/README.md.
- Server wiring in backend/cmd/api/main.go, backend/internal/httpapi/router.go and backend/internal/httpapi/errors.go.
- Login, sessions, permissions and provisioning in backend/internal/admin/admin.go, backend/internal/admin/handler.go and backend/cmd/admin-create/main.go.
- Schema in backend/migrations/0002_admin.sql. OTP dependency in backend/go.mod and backend/go.sum.
- Backend tests in backend/internal/admin/admin_test.go, backend/cmd/api/admin_integration_test.go and backend/internal/platform/postgres/identity_schema_integration_test.go.

## Checks

Use disposable PostgreSQL and Redis only. Set PAYPLAN_TEST_DATABASE_URL and PAYPLAN_TEST_REDIS_URL. Set PAYPLAN_TEST_REDIS_EXCLUSIVE=1 only on a dedicated test server because outage tests pause Redis. From backend run go build ./..., go vet ./... and go test -p 1 -count=1 ./... . From admin-web run npm run build, npm run lint and npm test.
