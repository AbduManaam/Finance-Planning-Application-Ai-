# CLAUDE.md — PayPlan project rules

Rules for every Claude Code session in this repo. Sources of truth, in order: `docs/srs.md` (FR/NFR IDs and acceptance), `docs/adr/*`, `docs/app-spec.md`, walkthrough notes. If they conflict, **ask the founder** (Abdu Manam) before choosing.

## Product non-negotiables

- PayPlan **never holds, moves or pays money**. Payments happen only in the user's own UPI/bank app. All purchases happen inside Google Play; the app never stores a card.
- **The app works with no account.** Login (OTP) is only for cloud backup, restore and paid plans (FR-1).
- **Entitlements are verified server-side** against the Google Play Developer API; the phone's claim is never trusted alone (FR-97).
- **No investment, stock, fund, tax or legal advice.** "Invest" is only a bucket name.
- **Money = integer paise (int64 / Long)** everywhere. No floats, no `BigDecimal` in money paths. Rounding rules: ADR-0003.
- **SMS text never leaves the phone.** Skip OTP and promo SMS. Store only amount, merchant/person, date, last 4 digits, SMS hash.
- **No credit SMS enters the plan without the user's choice.** Debits offer "Don't track". Own-account transfers are ignored.
- **Never change the plan silently.** Show before → after; nothing changes without the user tapping Apply.
- **v1 has zero paid AI cost.** All assistant numbers come from the engine; the AI never calculates.
- **Backup is end-to-end encrypted.** The server never stores readable money data (ADR-0001).
- **Admins never see a single user's money data.** No `/admin/v1` endpoint returns transactions, buckets or goals.
- Android only, min SDK 26. English + Malayalam; Hindi after launch (keep every string in resources).
- DPDP Act 2023: consent, export, delete within 30 days.

## Decisions (do not reopen without asking)

Name **PayPlan**, application ID `in.payplan.app` (only in `android/gradle.properties`; Kotlin packages use `app.payplan` because `in` is a Kotlin keyword). **Free + one-time packs + PayPlan Plus** (D-2): Free forever; packs ₹49–99 once, active 1 year then read-only; Plus ₹59/month or ₹499/year with every pack; every new install gets a complete 30-day trial, cloud AI excluded. Billing, Scan & Pay and bill storage are **v1**. Cloud AI (v2) is Plus-only, 100 questions a month. Invest and Save count toward goals (config flag). MSG91 for OTP. Spend floor ₹200/day. Bucket kinds per rule: `docs/srs.md` §4.5. Full list: `docs/srs.md` §8.

## Repository

```
engine/      Go money engine: pure, deterministic, no I/O, no time.Now(), no maps in output order
backend/     Go API (chi, sqlc + pgx, asynq), /v1 and /admin/v1
android/     Kotlin + Compose (app, core-ui, core-data, engine-bridge; later feature-*). Room schemas in core-data/schemas are committed
admin-web/   React + TypeScript strict
website/     Official static site (landing, /privacy, /terms, /delete-account); legal text from docs/legal, colours from design/tokens.json, no tracking
design/      tokens.json → generated Tokens.kt and tokens.css (never edit generated files)
docs/        srs.md, app-spec.md, adr/, traceability.md, journal.md (phases, problems, fixes: add an entry per PR)
```

## Commands

```bash
make check            # everything that runs without the Android SDK
make engine-test      # go test -race ./... in engine/
make backend-test
make lint             # golangci-lint (engine, backend) + eslint
make tokens           # regenerate design tokens; CI fails if output differs
make up / make down   # local Postgres 16 + Redis (docker compose)
make engine-aar       # build the engine AAR into android/.engine-repo (needs the NDK); required before any Android build
cd android && ./gradlew check   # needs the Android SDK (CI has it)
cd android && ./gradlew connectedDebugAndroidTest   # device tests, incl. the engine golden replay
cd android && ./gradlew resolveAndLockAll --write-locks   # refresh gradle.lockfile after dependency changes
```

Android dependencies are locked (`android/*/gradle.lockfile`). Dependabot updates the lockfiles in its own PRs. After a manual dependency change, refresh them locally or with the manual **Gradle lockfiles** workflow (Actions tab) and commit them; otherwise CI fails on the mismatch. AGP, the Gradle wrapper, Kotlin and Compose move together (one `android-toolchain` Dependabot group).

The cloud dev container cannot reach `dl.google.com`, so Android is built and tested only in GitHub Actions.

## Git workflow

- `main` is protected. Never commit to `main`. Branch per task: `feat/FR-11-custom-fixed-cost`, `fix/…`, `chore/…`, `test/…`, `docs/…`.
- Conventional Commits with IDs: `feat(engine): add zero-based split (FR-23)`.
- PR for every change using `.github/pull_request_template.md`. Squash-merge on green CI. SemVer tags per milestone; update `CHANGELOG.md`.
- Never commit secrets (`.env.example` only; gitleaks runs in pre-commit and CI).
- Ask before: creating repos, force-pushing, deleting branches, changing protection, anything that costs money.

## Definition of Done (every task)

1. Read the FR/NFR + spec section; state the acceptance check.
2. Plan: files to touch, risks.
3. Tests first where practical (engine golden fixtures, parser corpus, ViewModel tests).
4. Small commits, production quality, no dead code, no TODO without an issue.
5. Run full checks for every affected module. All green; never skip or fake a test.
6. Self-review (`/code-review`, `/security-review`); fix findings.
7. Update docs, ADRs, `CHANGELOG.md`, and `docs/traceability.md`.
8. PR + report in ≤ 5 lines: what, why, tests, risks, next.

## Change-impact protocol

- Find all usages of changed functions, types, DB columns, API fields, strings; list affected modules in the PR.
- **Engine:** full golden + property suite. Any change to a money number needs founder approval.
- **DB:** forward-only migrations; Room migration test per version; `plan_versions` are append-only.
- **API:** additive only within `/v1`; breaking → `/v2` + approval; run contract tests.
- **Shared UI:** screenshot/UI tests for every screen using it.
- **SMS parser rules:** full corpus; accuracy must stay ≥ 98% (NFR-6).
- **Permissions / background work:** re-test API 26, 30, 33, 34+.
- Run the whole test suite before the PR.

## Must-pass engine fixtures (Arjun)

Salary ₹45,000; freelance min ₹5,000; fixed Rent ₹12,000 + EMI ₹4,000 + Bills ₹2,000 = ₹18,000; goal Manali ₹40,000; emergency fund 3 × fixed = ₹54,000.

- ₹45,000 − ₹18,000 = ₹27,000 to plan.
- 75·15·10 → ₹20,250 / ₹4,050 / ₹2,700; ₹675/day (30-day cycle); week ₹4,725 / ₹1,575.
- 50·30·20 → ₹13,500 / ₹8,100 / ₹5,400. 6 Jars → ₹14,850 / ₹2,700 ×4 / ₹1,350.
- Freelance zero-based on ₹5,000: Course ₹2,000 · Emergency ₹2,000 · Eating out ₹1,000.
- ₹8,750/month to goals → emergency **May 2027**, Manali **Sep 2027**. Salary only: Jun 2027 / Dec 2027.
- Manali by Jun 2027 needs ₹13,430/month; best standard rule 60·20·20 saves ₹12,800 → custom ≈ 58·15·27 (exact amounts), Spend ₹15,570, **₹519/day**. A target month's own contribution does not count (Q-E, ADR-0003 §6).
- Phone fund ₹6,000/month Dec–Feb → Manali **Nov 2027**.
- 10 Dec change to 70·15·15 (22 of 31 days left, ₹6,550 spent): **₹958** to Save; Spend left ₹13,700 → ₹12,742; **₹622 → ₹579/day**; Manali → **Oct 2027**.
- From 1 Mar 2027 to 65·15·20: Spend ₹18,900 → ₹17,550; ₹609 → ₹566/day; Manali → **Sep 2027**.
- December: 75·15·10 + ₹310 November rollover (counted once, in November's ₹9,060); ₹653/day over 31 days.

## Security gates (CI on every PR)

Go: golangci-lint (staticcheck, gosec), govulncheck, `go vet`, `-race`. Android: Lint, detekt, ktlint, R8 on release. Web: ESLint, `tsc` strict, `npm audit`. Repo: gitleaks; OSV-Scanner (dependencies) and Grype (backend image), pinned and checksum-verified. Follow OWASP MASVS/MASTG and API Top 10; threat model in ADR-0002. Never log PII or money data.
