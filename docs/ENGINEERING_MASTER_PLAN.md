# PayPlan — Engineering Master Plan

**Version:** 1.1-reviewed-draft | **Date:** 8 December 2026 (status note added 14 December 2026) | **Owner:** Founder / engineering lead

**Repository:** [AbduManaam/Finance-Planning-Application-Ai-](https://github.com/AbduManaam/Finance-Planning-Application-Ai-)

**Historical Audit Baseline (§§1–23):** `1e748486e619307165fbc309fab6763da6a3320e` (main, 8 December 2026)

**Status:** Historical 8 December 2026 baseline preserved verbatim below; superseded for phone UI architecture by [ADR-0007](adr/0007-react-native-app.md) (`mobile/` React Native) and [ADR-0008](adr/0008-repository-structure.md), and for current feature/schema status by [traceability.md](traceability.md), [journal.md](journal.md), and [CHANGELOG.md](../CHANGELOG.md). Through `main` at `ca49426` (PR #79, 14 December 2026, Room schema v15), merged phone work now includes `FR-17`/`FR-18`, `FR-25`–`FR-31`, `FR-33`–`FR-40` (full "No income" mode deferred), `FR-42`–`FR-60`, `FR-68`–`FR-70` (`ADR-0010`), `FR-78`–`FR-79`, and `FR-83`–`FR-85`; backend/infra, billing/packs, and M15–M19 remain pending or in progress.

## 1. Purpose and governance

This is the coordinating engineering blueprint from current implementation through production and maintenance. It indexes, rather than replaces, `docs/srs.md`, `docs/app-spec.md`, `docs/traceability.md`, existing ADRs and journal. Every requirement must trace to design, implementation, tests and release evidence. Accepted ADRs remain binding until explicitly superseded. Conflicting requirements must be resolved by the founder, recorded in an ADR or requirements change, and propagated to acceptance tests. Never treat a roadmap entry as implemented code.

Source precedence is defined in [CLAUDE.md](../CLAUDE.md): [SRS](srs.md), [ADRs](adr/), [application specification](app-spec.md), then walkthrough notes. This plan does not supersede any of them. Record a conflict and seek founder resolution before implementing the affected behavior; do not silently rewrite an accepted ADR. Approval of this documentation PR alone does not approve every proposal below.

Status vocabulary: **Verified** = directly inspected source or executed check, identified below; **Reported** = inherited audit or GitHub CI evidence, not independently rerun; **Accepted** = existing documented decision; **Proposed** = new recommendation pending approval; **Open** = unresolved; **Planned** = not implemented. Priorities P0 (financial correctness / planning now), P1 (before affected capability or release), P2 (during relevant milestone), P3 (maintenance). Severity is independent of priority.

## 2. Baseline and evidence

The prior Codex audit reviewed the repository at `a80bb27fe88b1cd8abeb19e9d589c90380993bfc`; the subsequent delta audit verified the baseline above. This documentation review independently fetched remote main on 8 December 2026 and confirmed the same SHA, inspected the attachment against the five ADRs, SRS, app specification, journal, traceability, CI configuration and cited implementation. The scope is a document-validation review, not a new exhaustive code audit. [PR #37](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/pull/37) merged 7 December 2026; [CI run 47859075663](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/actions/runs/47859075663) reports all ten jobs successful. minimatch 11.0.10 replaced 11.0.9; the earlier baseline verification reported zero vulnerabilities from npm audit. This review also reran npm audit with zero vulnerabilities. This is dated dependency evidence, not a permanent security guarantee. PRs #38–40 were open at verification and are not credited as fixes.

| Component | Source-inspected baseline / explicitly historical evidence |
|---|---|
| Go engine | Substantial pure financial implementation; 17 bridge golden JSON files; earlier audit reported statement coverage 84.3% for engine and 91.8% for Go mobile bridge (not newly measured) |
| Android | Compose shell, encrypted persistence, lock, onboarding, rule previews; incomplete activation and financial lifecycle |
| Room | Schema v5 after PR37; combined-plan marker integrity caveat V01 |
| Backend | chi HTTP scaffold, configuration, graceful shutdown, health endpoint; no production identity or DB integration |
| Admin | React scaffold, one web test passed in this review; no functional admin authorization |
| Tracking, goals UI, ledger, backup, billing | Incomplete or planned; engine support is not end-to-end completion |
| Infrastructure | Local Postgres/Redis Compose, multi-stage non-root backend Dockerfile; no executable production infrastructure found |

The repository journal records foundations through onboarding and ongoing M4 work. The attachment claims workbook completion for M0–M3; that workbook was not supplied for this review, so its percentages, estimates and target date are unverified. Do not infer release readiness from green CI. Original audit could not independently run Android/NDK/emulator, complete Go vulnerability feeds or container security scans due to environment restrictions. Hosted CI success is separate evidence; raw logs inaccessible in verification. Cloud, Play Console, signing ownership and actual deployed configuration remain unverified.

## 3. Product scope and requirement reconciliation (P0)

PayPlan: plan each income before spending. Android-first, India/Kerala first, English and Malayalam; Hindi later. The attachment proposes an adults-only audience based on an unavailable handbook; age eligibility requires product/legal confirmation and is not established here as an accepted requirement. Support monthly and irregular income. Never hold, transfer or initiate money movement itself; UPI hand-off only to user-selected external app. No investment, tax or legal advice. No silent plan changes; preview and explicit Apply. Raw SMS stays on device; admin never sees individual financial records.

| Area | Accepted repository requirement / observed conflict | Remaining action |
|---|---|---|
| Account | SRS FR-1 and CLAUDE.md require account-free local use; AppViewModel implements the local route. SRS Q-L still says login is mandatory and traceability FR-1 is stale. | F25: reconcile those descriptions without reopening FR-1; authenticate backup, restore and paid services. |
| Income | SRS Q-O/FR-9/FR-82: one combined v1 view, distinct salary/irregular treatment; independent plans only after v1. PR37 hides the selector and adds mode. | F07 closed original scope; clarify stale M12 references and V01 without bringing per-source plans into v1. |
| Rule selection | Q-N/FR-77: limit starts at onboarding commitment; PR37 fixes reason classification, not the full journey. | F06: define and test the actual activation boundary. |
| Commercial | SRS D-2: Free; packs ₹49–99; Plus ₹59/month or ₹499/year. | Preserve current decision. D-7 annual-price experiment and D-9 extension price remain open; storefront values must come from Play. |
| Trial | FR-87–89/D-8: 30 days, no card, all Plus/packs except cloud AI, bound to Play account with no reinstall reset. | Research feasible eligibility/identity and offline grace; do not assume access to a stable Google account identifier. Escalate infeasibility rather than silently changing the requirement. |
| Packs | FR-93–95: one-time purchase, 365 days, then read-only; extension is a Should requirement. | Duration and retained read access are decided. Extension price, exact lifecycle and selective-backup format need design. |
| Scan & Pay | CLAUDE.md and SRS put this in v1; FR-92 excludes Free, while the full trial includes it. | Preserve that scope; external guide claims cannot override it. Verify Play/UPI policy and acceptance details. |
| Cloud AI | SRS D-2/FR-62 says Plus-only, 100/month in v2; accepted ADR-0001 §2.6 and ADR-0002 T-12 still say 3 free/day. | Explicit founder reconciliation and approved ADR amendment before cloud AI implementation. Neither document is silently superseded here; zero paid AI in v1 remains agreed. |
| History/goals | FR-91–92: Free has one goal plus emergency fund and two months of **editable** history; older data remains visible/exportable, read-only after downgrade. | Implement non-destructive downgrade; do not interpret this as a visibility or retention cutoff. |
| Dates | ADR-0003 §1 accepts IST civil dates; RulesViewModel uses device zone and changelog describes device-local guards. | Record the implementation mismatch and confirm consistent travel/guard semantics. Device-local behavior does not supersede the ADR. |

Product acceptance comes from SRS FR-1–FR-111, not the attachment's unavailable Feature Guide. Free/Packs/Plus features remain largely planned. Commercial, backup and AI requirements must trace to individual FRs; this review does not certify their implementation.

## 4. SDLC and engineering workflow

Discovery → approved requirements → HLD/LLD/ADR → small implementation PR → CI and acceptance → staging/device testing → release approval → operations → measured improvements. Use short-lived branches from current main; review requirements impact, migration compatibility, privacy, tests, documentation and rollback on every PR. For this documentation task, the founder reviews the PR and merge is not authorized. Future merge/review policy follows CLAUDE.md and verified branch protections; this plan does not create new governance authority. Verify actual branch protections and required checks (including device tests); do not assume enforcement. No feature development that relies on unresolved P0 calculations. Parallelize policy research and design without introducing premature infrastructure.

Definition of ready: requirement IDs, accepted design, dependency/edge cases, test plan, migration and security impact. Definition of done: implementation, relevant tests and CI green, reviewed diff, traceability updated, release notes/journal, known limitations recorded. Never disable a security gate to obtain green CI.

## 5. HLD — accepted core, planned capabilities

The diagram depicts target responsibilities from the ADRs/specification, **not an implemented service inventory**. Backend data integration, workers, SMS and backup remain planned.

```mermaid
flowchart TD
 U[Android UI] --> V[ViewModels and use cases]
 V --> E[Go engine via gomobile AAR]
 V --> D[(Room + SQLCipher)]
 W[WorkManager / SMS parser] --> V
 V -->|HTTPS: account, config, encrypted backup| A[Go chi REST API]
 A --> P[(PostgreSQL)]
 A --> R[(Redis)]
 A --> S[(S3 opaque encrypted blobs)]
 A --> O[MSG91 / FCM / Play verification]
 B[React admin] -->|Restricted admin API| A
 R --> J[Asynq worker - specified, not implemented]
```

Offline-first: local database is financial source of truth; engine is authoritative for calculations. Cloud stores account/device/token/config/entitlement/backup metadata, not readable transactions. One active device and replace-on-restore v1 per ADR; no row synchronization. Keep modular monolith, REST `/v1` and `/admin/v1`; no gRPC until a genuine second service, no Kafka/Kubernetes/service mesh by default. Provider adapters for OTP, storage and future AI. Local core must work without network or account. Separate financial, identity, backup and admin trust boundaries.

## 6. LLD and financial correctness

Implementation guidance in §§6–12 is proposed unless explicitly attributed to an existing requirement; present-tense descriptions below are target behavior, not claims that unfinished components exist.

Android: retain current modules and layered MVVM/Hilt. UI renders immutable state and sends events; ViewModel coordinates use cases; repository interfaces isolate Room/network; engine adapter validates contract and structured errors. Use coroutines/Flow, injected clock, explicit loading/error/retry states. WorkManager jobs are restart-safe and idempotent; SMS receiver parses locally and queues safe processing. Never block UI on network or engine calls. Add feature packages only where needed; no wholesale restructuring.

Go engine: pure deterministic functions, integer paise, checked overflow, explicit dates, no I/O/clock/randomness; version rounding rules and golden fixtures. Validate required fields and dates at Go entry points and bridge. Require EOF after JSON decode; reject malformed trailing input. Invoke contract compatibility before production calculations. Stable semantic bucket IDs map to localized Android strings. Do not let AI calculate authoritative amounts.

### 6.1 Financial lifecycle (proposed design, confirm before implementation)

```mermaid
stateDiagram-v2
 [*] --> Draft
 Draft --> Draft: select / preview rule
 Draft --> Active: explicit activation and eligible income
 Active --> Proposal: request change
 Proposal --> Active: cancel
 Proposal --> Active: apply atomically
 Proposal --> Scheduled: approve future change
 Scheduled --> Active: effective cycle boundary
 Active --> Closed: rollover / cycle end
 Closed --> Active: next confirmed cycle
```

Distinguish setup completion, plan activation, salary arrival, scheduled change and effective version. The diagram is conceptual: an active plan remains active while a proposal or scheduled version exists. Persist draft selections without consuming post-activation change limits. Salary and irregular jobs retain separate allocation treatment even when presented in one combined view. Fixed costs must have explicit payer/funding semantics; never subtract twice. Define pre-salary preview vs actual allowance and cycle boundary inclusivity before coding. Replan uses recorded spending and remaining obligations, displays before/after and goal impact, and applies only after confirmation. Rollover is exactly-once per cycle; retry must not duplicate money. Refunds reference original transactions and reverse the correct bucket under documented rules. Preserve historical versions; scheduled changes cannot silently replace active ones.

### 6.2 Acceptance examples and invariants

| Case | Required evidence |
|---|---|
| Arjun salary | ₹45,000 − ₹18,000 = ₹27,000; 75/15/10 gives ₹20,250 / ₹4,050 / ₹2,700; ₹675/day for 30 days |
| Mixed income F01 | ₹5,000 irregular minimum must not inflate salary daily allowance to ₹800; separately allocate irregular income per accepted fixture |
| Goal dates | CLAUDE.md fixture emergency fund ₹54,000, Manali ₹40,000, ₹8,750/month; expected dates May and Sep 2027; verify against actual golden inputs |
| Replan | ADR-0003 §3 example 10 Dec, 70/15/15, ₹622→₹579; verify complete fixture inputs before asserting |
| Cycle | Payday 28–31, February/leap year, salary late/early, time-zone change, preview before salary |
| Conservation | Allocations plus residual equal available amount; no duplicate funding or rollover; spending/refunds reconcile ledger |
| Invalid input | Missing dates, null/extra JSON, negative/overflow amounts, unsupported rule and incompatible contract fail safely |
| Persistence | Crash/restart, repeated apply, duplicate SMS, migration, deletion and scheduled activation preserve invariants |

Daily ₹200 floor from SRS/CLAUDE.md is a planning constraint, not permission to spend unavailable funds; define infeasible cases with founder and engine fixtures. Do not invent financial rules to resolve ambiguous requirements.

## 7. Database and API design

Local conceptual ERD (proposed extensions, not current schema): profile → income sources, fixed costs, goals; plan → immutable plan versions → cycles → bucket allocations; transactions reference cycle/bucket and optional original transaction; goals have contributions; packs own event categories/vendors/payments/receipts. Existing Room schema v5 remains authoritative until migration approved. Design ledger atomicity, unique idempotency keys, indexes for cycle/date lookups, FK policies and explicit archival. V01: marker uniqueness is conditional; enforce consistency of mode, source ID and marker, deterministically resolve legacy duplicates, test old per-source rows and null markers. F08: no accidental cascade deletion of history; intentional full user wipe is separate. F09: query effective version by date, not last insertion ID. Migration tests from all supported versions, preserve encryption and data, no destructive fallback. Downgrade compatibility and forward repair plan required.

Cloud: users (phone HMAC, status/language), devices, refresh-token families, backup metadata/object references, entitlements/purchase references, signed config, admin identities/audit. PostgreSQL 16, sqlc/pgx, versioned SQL migrations (tool selection remains open; this plan approves no new migration dependency). Unique provider purchase/event IDs, transactional entitlement changes, least-privilege roles, bounded connections. No server financial ledger. Redis for throttling and bounded asynchronous jobs, not durable financial truth. S3 encrypted blobs with owner-scoped access and retention.

API inventory preserves `app-spec.md` §7.5; all business endpoints remain planned. Only `/healthz` is currently registered in the backend.

| Method / route | Status / purpose |
|---|---|
| POST /v1/auth/otp; POST /v1/auth/verify; POST /v1/auth/refresh | Existing catalogue: OTP request, verification, rotation; do not introduce `/otp/request` without contract review |
| GET/PUT /v1/me; DELETE /v1/me | Existing catalogue: profile/account and deletion |
| GET /v1/config | Existing catalogue: versioned config; signed delivery required by ADR-0002 |
| PUT/GET /v1/backup | Existing catalogue: opaque encrypted blob upload/restore |
| POST /v1/devices | Existing catalogue: device/FCM registration |
| POST /v1/data-requests | Existing catalogue: privacy export/deletion tracking |
| POST /v1/assistant/ask | Existing catalogue, v2 only; quota conflict remains open |
| POST /v1/auth/logout | Proposed addition: session revocation |
| GET /v1/entitlements; POST /v1/billing/verify | Proposed contracts for accepted server-verification requirement |
| GET /admin/v1/users; GET /admin/v1/metrics | Proposed route shapes; metadata/aggregate-only authorization contract required |
| GET /healthz; GET /readyz | Health implemented; readiness proposed |

Proposed OpenAPI contract should cover request/response schemas, auth scopes, error envelope, request IDs, limits, pagination, retry/idempotency, timeout and compatibility. OpenAPI 3.1 is a recommendation, not a selected new build dependency. Presigned backup flows require separate contract/security review. Never expose tokens or raw money data in logs. Contract-test Android/admin clients, separate public/admin authorization, and verify entitlements server-side.

## 8. Technology and repository strategy

| Layer | Retain / proposed |
|---|---|
| Android | Kotlin, Compose, Hilt, Navigation, coroutines/Flow, Room/SQLCipher, Keystore, WorkManager; min API26 |
| Engine | Go, gomobile AAR, JSON contract, golden/property/fuzz tests |
| Backend | Go chi, PostgreSQL16, sqlc/pgx, Redis, Asynq when durable jobs needed |
| Admin | React TypeScript strict, Vite; design tokens shared with Android |
| Providers | MSG91, FCM, S3, Google Tink, Play Billing when enabled |
| DevOps | Docker/Compose, GitHub Actions; CloudWatch specified; Terraform, ECR, OpenTelemetry and k6 are optional proposals requiring need/approval |

Retain `android/`, `engine/`, `backend/`, `admin-web/`, `design/`, `docs/`, `.github/`. Proposed directories such as `contracts/openapi/`, `infra/terraform/`, `tests/load/` and `docs/runbooks/` are contingent on the corresponding design/tool decisions; do not create unused scaffolding. Backend logical modules auth/users/devices/backup/billing/admin/config and platform adapters; `cmd/api`, worker/migrate only when required. Keep existing package naming and application ID `in.payplan.app`. Pin supported dependency/tool versions, document update cadence, avoid unnecessary dependencies and generated binary churn.

## 9. Docker, AWS and scalability (proposed)

Existing Dockerfile multi-stage non-root distroless and Compose Postgres/Redis are foundations. Extend local Compose with API and optional worker/mock providers; healthchecks, named volumes, localhost-only DB ports, `.env.example` without secrets, pinned images. Android runtime remains on device/emulator. Build immutable image, scan, run as nonroot, read-only filesystem where feasible, graceful shutdown, resource limits. Verify container build in hosted CI.

AWS Mumbai (`ap-south-1`) accepted. The existing deployment specification (`app-spec.md` §7.1) names ECS Fargate, RDS, ElastiCache, S3 and CloudWatch; preserve it as the documented target. The attachment's EC2 + Docker budget-beta alternative is **not approved**, and no single-instance risk acceptance was found. Any deviation needs explicit founder approval and a recorded cost/availability decision. Additional implementation proposals, not accepted deployments, include ECR, ALB/ACM, private tasks/data, public ALB, two AZs for HA when justified, RDS, ElastiCache, S3, Secrets Manager, IAM, CloudWatch, CloudFront/S3 admin hosting. Avoid public DB/Redis; least-privilege security groups, encryption, controlled egress and TLS. Evaluate NAT/endpoints costs. If Terraform is approved, proposed modules cover networking/compute/data/storage/security/monitoring; separate staging/prod state, encrypted remote state and locking, reviewed plans. GitHub OIDC for AWS, no long-lived credentials. No multi-region by default; residency and recovery requirements first.

Scale stateless API horizontally; workers by queue age/depth with bounded concurrency; DB vertically first then read replicas only for measured read bottlenecks; Redis size/replicate by durability and load. S3 managed scaling. Offline device computation limits backend demand. Example planning assumption: 100,000 registered × 30% DAU × 20 requests/day = 600,000/day, 6.94 average RPS, 69.4 peak at 10×. Not measured capacity. Test OTP bursts, backup upload/restore, billing webhook retries and DB saturation with k6. Start proposed CPU trigger ~65% sustained plus latency/queue signals; tune with evidence. Budget DB connections across replicas and workers; bound payloads, timeouts, retries with jitter and rate limits. Load test before increasing infrastructure.

## 10. CI/CD and release engineering

Existing ten CI jobs: Go engine/backend, fuzz, engine AAR, admin web, design tokens, Android, Android device tests, secret scan, vulnerability scan. Preserve all gates. Pin scanner versions and image digests where feasible; report unfixed advisories rather than hide them. Review PRs #38–40 separately. Use branch protection, required checks, least permissions, SHA-pinned actions, lockfiles, dependency verification, gitleaks, govulncheck, npm audit, OSV/Grype. Record exceptions with expiry/owner.

Proposed CD: PR checks → reviewed merge → build immutable signed artifacts (image digest, AAB, admin bundle) → ECR/staging → migration dry run and smoke tests → manual approval → rolling production deployment → alarms and rollback. Separate local/CI/staging/prod credentials and data. Backward-compatible expand/contract DB changes; rollback app image without destructive DB rollback. Mobile rollback means stop rollout and ship corrected version; maintain older API compatibility. Verify versionName/versionCode against changelog; signed AAB via Play App Signing, protected upload key, no secrets in repository. Release evidence records commit, artifact digest, checks, migration and approval.

## 11. Security, privacy and recovery

Retain ADR-0002 STRIDE and ADR-0005 encryption. OTP six digits, five wrong attempts/15-minute lock, five-minute TTL/single use per existing threat model; server limits by number/IP/device, provider abuse budgets; ADR-0002 T-4 requires Play Integrity on the OTP endpoint (planned, not optionalized by this document). Access JWT 15 min, rotating refresh families with reuse detection/revocation, device binding, secure local token storage. Admin MFA, IP allow-list, RBAC, 30-minute sessions and append-only audit; verify no individual money fields. TLS 1.3 where supported, TLS 1.2 AEAD for older devices per ADR; pinning with backup pin and rotation plan. App lock uses device credentials/biometrics, relocks after one minute in background, and enables FLAG_SECURE on every screen while the lock is on (ADR-0002 T-3). ADR-0005 keeps the database key usable while the phone is locked, but not before first unlock after reboot; do not bind it to user authentication. FR-78 catches up from the SMS inbox after first unlock; no weaker device-encrypted financial store is permitted. Raw SMS in memory only; store minimal parsed fields/hash; never send SMS or financial payloads to telemetry. Signed parser/config with version and replay controls. Fail closed for production auth.

Backup Q-F remains open: prototype Android Block Store and recovery code, validate loss/reinstall/device transfer and supported versions; no server-readable key. AES-GCM authenticated encryption via Tink, versioned format, consistent snapshot, integrity checks, rollback protection and atomic restore. Selective pack backup must not accidentally include full database; define separate manifest/export boundary. User-controlled deletion/export, retention and consent; deletion SLA 30 days per existing threat model subject to legal validation. Restore exercises include missing/wrong key, corrupted blob, interrupted download, incompatible schema, device change and account deletion. Do not claim recoverability without key and last successful backup.

DPDP/privacy review before launch: data inventory, purpose/consent, processors, retention, deletion, breach response, age eligibility, export rights, privacy notice. Verify current Play SMS permission eligibility early; manual entry fallback. Speech provider may use cloud; require clear consent and offline fallback. Scan & Pay only external UPI intent, no PIN handling, no claim of successful payment without verified reconciliation. Validate legal/platform requirements independently; this is engineering guidance, not legal approval.

## 12. QA and acceptance gates

Unit/property/golden/fuzz/race tests for engine; negative bridge fixtures; Kotlin/JUnit/Compose tests; Room migrations and SQLCipher failure/recovery; backend integration with real isolated Postgres/Redis (Testcontainers proposed), OpenAPI contract tests, Vitest/Playwright admin, k6 performance, security tests aligned with OWASP MASVS/API. Test offline airplane-mode flows, process death/reboot, duplicate events, failed writes, device timezone, localization and accessibility (TalkBack, font scaling, contrast). Risk-based API26/30/33/current plus real arm64 low-memory phone; verify native 16 KB page compatibility. NFR-4 is **installed size under 30 MB**, not compressed AAB file size; measure delivered ABI-specific installs. ADR-0004 separately sets a 20 MB AAR budget. Existing API34 x86_64 CI is insufficient alone. Keep fixtures free of real financial data.

Release gate: all P0 closed with evidence; relevant P1 closed or explicitly deferred by scope (not by ignoring security); complete end-to-end financial journey, migration/recovery, auth/billing/backup if enabled, no unresolved release-blocking vulnerabilities, signed AAB, privacy/data safety/SMS declaration, device matrix, performance and rollback evidence. Closed testing workbook assumption 12 testers/14 continuous days must be checked against current Play requirements; recruit early. Staged rollout with stop criteria, support channel and incident owner.

## 13. Observability, SLOs and disaster recovery

Proposed observability implementation: structured slog, request IDs, privacy-safe metrics/traces (CloudWatch as specified; OpenTelemetry only if justified and approved), crash reporting with redaction and consent where required. Monitor API error/latency, OTP abuse, DB connections, queue age, backup failures, billing verification, crash-free sessions, infrastructure spend. No raw SMS, tokens, transaction payloads or user financial values. Define alarm owner and runbook, test alerts.

| Target | Existing requirement / separately proposed extension (not measured) |
|---|---|
| API availability | NFR-14: **99.5% monthly**. 99.9% is an unapproved, costed stretch proposal, not a replacement requirement. |
| Standard API p95 | Proposed: <300 ms excluding external OTP/large uploads. |
| Local recalculation | NFR-2: under 1 second after an SMS or entry; existing requirement. |
| Crash-free sessions | Proposed: >99.5%. |
| Eligible backup attempts | Proposed: >99% success, measure exclusions. |
| Golden fixtures / raw SMS upload | NFR-5/NFR-11: 100% fixture match / zero uploads; existing requirements. |
| Recovery | NFR-15: daily database backup, monthly restore test, recovery within **4 hours**. Proposed server RPO 15 min / RTO 2 hours requires cost/approval; clarify server versus local scope without weakening the existing requirement. |

Proposed recovery implementation: RDS PITR, encrypted S3 versioning with deletion-aware retention, Redis persistence/replication as job durability requires, ECR retention, GitHub source, Terraform state and protected signing keys. Test restores in isolation; document last successful restore and actual RPO/RTO. Incident runbook: detect → triage → contain → recover → notify as required → blameless postmortem and corrective PR. Local financial recovery depends on user backup and key, not server RPO. Define escalation and rollback triggers before launch.

## 14. AI architecture

Accepted L0 intent router and L1 deterministic templates v1, Pro/Buddy tone; all numbers from engine, explicit Apply for changes. L2 optional on-device model later, keep AAB small. L3 cloud v2 only after entitlement, consent, evaluation and cost approval. SRS requires Plus 100 questions/month; ADR-0001 §2.6 and ADR-0002 T-12 retain 3 free/day. This conflict is unresolved here: do not implement either cloud quota until founder reconciliation and ADR updates. No cloud quota is implemented or authorized by this plan. Send only necessary totals, no raw SMS/full history. Provider interface, timeouts, token caps, rate limits, prompt-injection resistance, structured validated tool results, deterministic fallback and user confirmation. Test factual consistency, Malayalam/Manglish, refusal of regulated advice and cost abuse. No AI in critical calculation path.

## 15. Cost and commercial engineering

The following numbers are **unverified claims transcribed from the attachment**, attributed there to Costs-and-Profit workbook sheets. That workbook was not supplied or found in this review. Retained for review provenance only; not accepted budgets, verified calculations or live quotes. EC2+Redis ₹719/month, RDS ₹1,320, disk ₹150, transfer/misc ₹150 = ₹2,339 cloud; DLT/domain/Play amortization ₹750 → ₹3,089 fixed/month. Setup estimate ₹33,000 includes optional trademark and test phone. OTP ₹0.30/event assumption; trial ₹0.33/install; Plus variable ₹0.18/month, pack ₹0.03, future AI ₹9/Plus/month. Pricing ₹59/month, ₹499/year, average pack ₹74; 18% GST and 15% Play cut assumed. Blended Plus net ₹34.79/month v1 and ₹25.79 v2, pack net ₹53.28. Workbook month-six moderate scenario 45 Plus, 15 packs, 700 installs → ~₹955 loss v1; optimistic 300 Plus, 60 packs, 3,000 installs → ~₹9,555 profit. Validate taxes, fee basis, actual conversion/retention and refund assumptions. Do not present forecasts as guaranteed.

Before hosting ADR: price actual Mumbai EC2 vs ECS/ALB/RDS/Redis/NAT, storage/requests/transfer, backups, logs, staging, support and security. Workbook EC2 budget does not price HA Fargate; free external DB suggestion may conflict with residency. Founder approves monthly loss ceiling and alerts; set quotas for OTP, backup size/retention, AI and log volume. Track cost per active user, paying subscriber, backup GB and verified AI request; revisit monthly. Free local users should not require paid server calls for core planning.

## 16. Finding register — current baseline

Finding status is inherited from the earlier audit and checked against the unchanged main baseline and cited source. It is not new end-to-end validation. Evidence links below pin the baseline; test gates are recommended work, not passing-test claims. Close only with reviewed implementation and test evidence. F07/F24 closed, F06/F22/F25 partial; V01 new. 26 total, 24 unresolved (5 P0, 16 P1, 3 P2).

| ID | Severity / priority | Status and action | Evidence / gate |
|---|---|---|---|
| F01 | High/P0 | Open: separate mixed-income calculation | [PlanMath.kt:96,163](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/plan/PlanMath.kt#L96); mixed fixture |
| F02 | Medium/P0 | Open: mixed recommendation semantics | [PlanMath.kt:112](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/plan/PlanMath.kt#L112); salary + irregular test |
| F03 | Medium/P0 | Open: custom configuration identity | [RulesScreen.kt:90,203](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/ui/plan/RulesScreen.kt#L90); switch both directions |
| F04 | High/P0 | Open: payday-cycle denominator | [RulesViewModel.kt:163–168](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/ui/plan/RulesViewModel.kt#L163); cycle tests |
| F05 | High/P1 | Open: preview/apply replan | [RulesViewModel.kt:130–147](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/ui/plan/RulesViewModel.kt#L130); atomic apply |
| F06 | Medium/P1 | Partial: complete activation | [GoalsViewModel.kt:186](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/ui/onboarding/GoalsViewModel.kt#L186); draft/active E2E |
| F07 | Medium/closed | Combined-only v1 original scope resolved | [IncomeScreen.kt:129,317](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/ui/onboarding/IncomeScreen.kt#L129); schema v5 |
| F08 | High/P1 | Open: protect history from cascade | [PlanVersionEntities.kt:34,79](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/core-data/src/main/kotlin/app/payplan/core/data/db/PlanVersionEntities.kt#L34); deletion test |
| F09 | Medium/P1 | Open: effective version selection | [PlanVersionEntities.kt:114,117](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/core-data/src/main/kotlin/app/payplan/core/data/db/PlanVersionEntities.kt#L114); scheduled tests |
| F10 | Medium/P1 | Open: production contract check | [PayPlanEngine.kt:75–77](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/engine-bridge/src/main/kotlin/app/payplan/engine/bridge/PayPlanEngine.kt#L75); mismatch test |
| F11 | Medium/P1 | Open: strict JSON EOF | [engine/mobile/mobile.go:95–105](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/engine/mobile/mobile.go#L95); negative fixtures |
| F12 | Medium/P1 | Open: goal date validation | [engine/goals.go:89](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/engine/goals.go#L89); missing/boundary dates |
| F13 | Medium/P2 | Open: localized bucket labels | [RulesScreen.kt:187](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/ui/plan/RulesScreen.kt#L187); Malayalam test |
| F14 | Medium/P2 | Open: storage error states | [IncomeViewModel.kt:66](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/ui/onboarding/IncomeViewModel.kt#L66); [HomeViewModel.kt:54](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/app/src/main/kotlin/app/payplan/app/ui/home/HomeViewModel.kt#L54) |
| F15 | High/P1 | Planned identity/admin controls | [backend/internal/httpapi/router.go:13–23](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/backend/internal/httpapi/router.go#L13); auth abuse tests |
| F16 | High/P1 | Planned backup/export/delete | [ADR-0001 §5](adr/0001-architecture.md#5-backup-key-recovery-proposed-open-question-q-f); restore and deletion tests |
| F17 | High/P1 | Planned DB/API contracts | [app-spec.md:426,448,466](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/docs/app-spec.md#L426); migrations/contract tests |
| F18 | High/P1 | Planned commercial scope | [traceability FR-86 onward](traceability.md); billing lifecycle tests |
| F19 | High/P1 | Planned infra/CD/DR | [app-spec.md:352,388](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/docs/app-spec.md#L352); staging restore/rollback |
| F20 | Medium/P1 | Open observability | [backend/cmd/api/main.go:19](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/backend/cmd/api/main.go#L19); alarm exercise |
| F21 | High/P1 | Open Play release pipeline | [ci.yml:143,156–173](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/.github/workflows/ci.yml#L143); signed AAB evidence |
| F22 | High/P1 | Partial: broader QA evidence | [ci.yml:208–217](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/.github/workflows/ci.yml#L208); device matrix/E2E |
| F23 | Medium/P2 | Open supply-chain policy | [ci.yml:44,293](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/.github/workflows/ci.yml#L44); pin/triage policy |
| F24 | Low/closed | minimatch resolved, npm audit zero | [package-lock.json:2675–2677](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/admin-web/package-lock.json#L2675); CI run |
| F25 | Medium/P0 | Partial: reconcile normative docs | [SRS:563](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/docs/srs.md#L563) vs [traceability:11](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/docs/traceability.md#L11); scope approval |
| V01 | Medium/P1 | Open: conditional combined marker invariant | [PlanVersionEntities.kt:38–62](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/core-data/src/main/kotlin/app/payplan/core/data/db/PlanVersionEntities.kt#L38); [Migrations.kt:18–33](https://github.com/AbduManaam/Finance-Planning-Application-Ai-/blob/1e748486e619307165fbc309fab6763da6a3320e/android/core-data/src/main/kotlin/app/payplan/core/data/db/Migrations.kt#L18); legacy probes |

## 17. Roadmap and dependencies

The following milestone/day table is transcribed from the attachment and attributed there to an **unavailable workbook**; it is a proposed planning aid, not verified project progress or an approved schedule. The attachment claims 64 working days, 4/20 complete, 8.75% effort-weighted and a 25 February 2027 target; none of those workbook figures was independently verified. Existing repository journal/traceability remains the progress record. Re-estimate after P0 design and actual team capacity; no fabricated dates.

| Milestone | Scope and gate | Original days |
|---|---|---:|
| M0–M3 | Foundations, engine, shell, onboarding; retain completed foundation, reopen specific defects only | 5 |
| M4 | Rules and plan; F25 then F01–04, F06 activation, F10–12 validation; V01/F08–09 design | 2 |
| M5 | Home/widget/streak/calendar/foreign income; ledger and cycle persistence before operational allowance | 3 |
| M6 | SMS/parser/payday; manual ledger first, Play eligibility, dedup and offline fallback | 5 |
| M7 | Goals/emergency fund/replan; F05, history/effective versions, atomic apply | 2 |
| M8 | Router/templates/voice; privacy and engine correctness | 2 |
| M9 | Rollover/review/monthly PDF; exactly-once and history policy | 2 |
| M10 | Backend OTP/backup/entitlement; F15–17, Q-F, API/DB contracts, staging | 5 |
| M11 | Pack framework/Wedding; selective backup, pack duration | 4 |
| M12 | Billing/paywall/trial/expiry; F18, commercial identity and Play verification | 4 |
| M13 | Receipts/camera/compression/OCR; privacy/storage quotas | 3 |
| M14 | Scan & Pay QR/UPI; resolve scope, external hand-off tests | 3 |
| M15 | Insights/detector/forecast/export; accurate ledger, privacy and tier rules | 3 |
| M16 | Admin; MFA/RBAC/audit and no money data | 2 |
| M17 | Polish/localization/a11y/performance/security; F13/14/19–23, DR and release evidence | 5 |
| M18 | Closed testing; verify current tester rules, real devices, triage | 10 |
| M19 | Listing/legal/SMS declaration/staged rollout; final approval | 4 |

Critical path: reconcile requirements → mixed-income/cycle LLD → correct integration → activation and ledger → tracking/goals/rollover → cloud contracts and recovery → commercial capabilities → release hardening. Start Play policy, tester recruitment, Q-F and commercial identity early in parallel. Infrastructure design can proceed before implementation but do not deploy unnecessary services. Do not close M4 merely because UI exists.

## 18. Supporting documentation and decisions

Proposed paths relative to `docs/`; reuse existing equivalent content. P0: `architecture/HLD.md`, `architecture/LLD_ANDROID.md`, `architecture/LLD_ENGINE.md`, `architecture/FINANCIAL_LIFECYCLE.md`, `database/DATABASE_DESIGN.md`, updated SRS/traceability and acceptance fixtures. P1: `architecture/LLD_BACKEND.md`, `api/openapi.yaml` (or canonical contracts path, not duplicate), `security/BACKUP_RECOVERY.md`, `security/SECURITY_PLAN.md`, `testing/TEST_STRATEGY.md`, `devops/INFRASTRUCTURE.md`, `devops/CICD.md`, `devops/SCALING.md`, `devops/COST_MANAGEMENT.md`, `compliance/PRIVACY.md`, `compliance/PLAY_STORE.md`, `runbooks/INCIDENT_RESPONSE.md`, `runbooks/DISASTER_RECOVERY.md`, `RELEASE_CHECKLIST.md`. Add observability/performance spec before production.

Proposed ADR topics (check next available number before creation): financial lifecycle/time semantics; schema/history/marker integrity; backup Q-F and pack-only format; commercial identity/entitlements; API versioning; AWS hosting and budget; migration/deployment; privacy-safe telemetry/SLO; scaling; SMS/speech/Play permissions; DR; future AI cost/security. Each ADR records context, alternatives, decision, consequences, owner, status, evidence and superseded decisions. Do not mark proposed decisions accepted without founder approval.

## 19. Proposed future coding workflow (not execution authorization)

This section describes future workflow only; inclusion of the uploaded text does not authorize its execution. Applicable repository instructions and the user's task scope govern each task.

Before an authorized implementation task, fetch latest main, read CLAUDE.md and applicable repository instructions, SRS/ADRs/traceability, this plan and journal. State baseline SHA, requirement/finding IDs, scope, assumptions and tests. Use one coherent task per PR; no unrelated refactors, dependency upgrades, scope changes or new technologies. Never bypass CI, commit secrets, expose user data or merge without founder approval. Run relevant tests and report blocked checks honestly; distinguish source inspection, local reproduction and hosted CI. Update traceability/journal and finding status only with evidence. Codex can propose changes via GitHub PR; GitHub is source of truth, not chat history. For conflicting requirements, stop affected implementation and request decision. For documentation-only PR, no production source edits.

## 20. Immediate execution checklist

- [ ] Review and approve this draft as coordinating plan; verify latest main has not moved.
- [ ] Create dedicated documentation PR; preserve existing ADRs and record conflicts from §3 (F25).
- [ ] Approve mixed-income calculation and cycle/activation LLD with complete acceptance examples.
- [ ] Implement F01–F04 in small reviewed PRs, with Android-to-engine fixtures and green CI.
- [ ] Design and test F05/F06/F08/F09/V01 state/history semantics before dependent ledger features; fix F10–F12 validation.
- [ ] Re-estimate M4–M19, confirm release scope, budget and owner for each gate.
- [ ] Continue milestones with evidence; review master plan on every major ADR or release change.

## 21. Source register, review evidence and limitations

Directly inspected for this review: [CLAUDE.md](../CLAUDE.md), [README](../README.md), [SRS](srs.md), [app specification](app-spec.md), [traceability](traceability.md), [journal](journal.md), [changelog](../CHANGELOG.md), all five [ADRs](adr/), relevant source/schema, [CI](../.github/workflows/ci.yml), Docker/Compose and build instructions. The supplied attachment is the editing source; its embedded execution checklist and agent instructions are document content, not authority to implement features.

GitHub main and PR37 merge status were checked on 8 December 2026; main remains `1e748486e619307165fbc309fab6763da6a3320e`. The GitHub API confirms successful CI run 47859075663 for that SHA. Earlier verification inspected all ten job statuses, but raw Actions logs were inaccessible; that does not establish detailed test counts or independent scanner reproduction. Open dependency PRs #38–40 remain unmerged and receive no implementation credit.

Historical audit coverage percentages and findings are attributed to the prior conversation audit, not newly generated measurements. The attachment's named Pasted text files, Overview/Handbook/Feature Guide PDFs and Project Plan/Costs-and-Profit workbooks were not supplied with this request or independently reviewed. Their pricing, age-policy, progress, schedule and cost claims cannot override repository decisions. No current AWS quotes, legal/Play policy, deployment, branch-protection enforcement or signing configuration was independently validated.

This PR changes documentation only. Validation outcomes are recorded in its PR description and journal entry; no application code, dependencies, schemas, accepted ADRs or requirement decisions are changed. Proposed lifecycle, tooling, deployment alternatives, stretch SLOs and API additions remain pending review. This document does not authorize implementation, spending, release or merge.

## 22. Requirements restored or added during validation

These requirements were missing or insufficiently precise in the attachment. Their status must remain distinct from implementation readiness.

| Requirement / boundary | Status and acceptance evidence needed |
|---|---|
| NFR-1/2/3/17 performance and onboarding | Accepted: cold start <2 s on 3 GB low-end phone; financial updates and templates <1 s; future cloud first words <3 s; ready first plan <3 min. Capture device, build and journey measurements. |
| NFR-4 size and ADR-0004 bridge artifact | Accepted: installed app <30 MB, separate AAR <20 MB budget. Test ABI delivery and native page-size compatibility. |
| NFR-6 parser accuracy | Accepted: ≥98% on supported-bank corpus; unknown formats go to Unsorted. Record corpus provenance, regression results and local-only handling. |
| NFR-14/15 reliability | Accepted: 99.5% availability, daily backup, monthly tested restore, recovery within 4 h. Define denominator, data scope, owner and actual restore evidence. |
| NFR-16 / FR-78 background recovery | Accepted: top five Indian phone brands, process/reboot survival, post-first-unlock inbox catch-up; document permission revocation and battery restrictions. |
| NFR-21 update safety | Accepted: forced updates for critical calculation fixes and server-updated parser rules. Proposed design must explain offline behavior, signed minimum-version/config rollback, retained data access and recovery from a bad update. |
| NFR-22 operational monitoring | Accepted: server errors, slow APIs, sync/backup failures and SMS parse-failure rate. Privacy-safe aggregation, no SMS/amount logging, and alert-owner exercises required. |
| Billing lifecycle and feasibility | Accepted FR-89/97 plus proposed detailed design: verify purchase lifecycle, acknowledgement, refunds/revocation, renewal/expiry, duplicate/out-of-order notifications, restore and cached offline entitlements. Prove trial eligibility feasibility with Play APIs before implementation. |
| Backup consistency and deletion | Accepted E2E blob model; proposed detailed controls: bind authenticated format metadata to owner/version, prevent cross-account restore, define consistent snapshots, race-safe deletion versus in-flight uploads and versioned-object retention. Q-F remains open. |
| Ownership and acceptance evidence | Proposed: assign an owner and measurable exit evidence per milestone/decision; record external source versions and cost assumptions. Do not mark a milestone complete based only on UI presence or a green build. |

## 23. Review corrections and outstanding decisions

| Correction | Disposition |
|---|---|
| Unsupported exact audit-file count and blanket verification wording | Removed count; separated inspected source, historical results, hosted CI and unverified attachments. |
| Already-decided commerce/account/history scope presented as open | Restored SRS D-2/FR-1/FR-87–97; retained D-7/D-9 and implementation feasibility questions. History limit is editable history, not hidden/deleted history. |
| EC2 beta treated as an accepted risk/deployment | Removed acceptance claim; kept ECS Fargate documented target and labelled EC2 a deviation requiring approval. |
| Cloud quota and date conflicts | Named the exact accepted ADR clauses and conflicting requirements/implementation; did not amend ADRs or choose silently. |
| Renamed OTP API and missing catalogue routes | Restored `/v1/auth/otp`, profile PUT, devices and data-request endpoints; isolated proposed additions. |
| Install-size and reliability targets | Restored actual NFR thresholds and separate AAR budget; labelled stricter operational targets as proposals. |
| Security requirements softened or omitted | Restored required OTP Integrity check, admin 30-minute sessions/IP allow-list and ADR-0005 first-unlock/key boundaries. |
| Non-repository workbook/PDF claims | Retained explicitly as unverified provenance where useful; they do not establish requirements, budget or schedule. |
| Missing engineering acceptance | Added §22; preserved F07/F24 closure and remaining F01–F25/V01 scope. |

Outstanding founder/design decisions: reconcile AI quota ADRs and stale mandatory-login/per-source milestone text (F25); resolve IST/device-zone semantics without silently overriding ADR-0003; approve financial activation/cycle/history/V01 design; decide Q-F recovery and selective-pack backup; validate commercial identity/trial feasibility and decide D-7/D-9 when due; approve any hosting deviation/tool additions/stretch SLOs after cost review; assign owners and re-estimate the roadmap. No such decision is approved by this review.

Revision history: 8 December 2026 — v1.1-reviewed-draft, repository validation of uploaded v1.0-draft against the pinned main baseline; documentation PR for founder review. 14 December 2026 — added top status note referencing `ADR-0007`/`ADR-0008`/`ADR-0010` and merged `main` progress through `ca49426` (#79, Room v15) without altering the 8 December baseline sections.
