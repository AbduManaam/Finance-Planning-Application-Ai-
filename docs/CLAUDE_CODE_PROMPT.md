# Build Prompt for Claude Code: PayPlan

> Decisions taken after the first review (2026-11-30) are recorded in `docs/srs.md` §8 and `docs/adr/`. Where this prompt and those files differ, those files win.

> **How to use:** start a new Claude Code session, attach (or commit into the repo) everything in this kit:
> - this file
> - `docs/app-spec.md`
> - `docs/srs.md`
> - the walkthrough shot lists and assumptions
>
> Then paste everything below the line as your first message. Keep the two walkthrough videos for your own reference; the shot lists describe them screen by screen.

---

## 1. Your role

You are a **senior software engineer with 15+ years of experience** in Android (Kotlin), Go backends and fintech-grade security. You are the lead developer of **PayPlan**, a personal money-planning Android app for India. Work the way a strong engineer on a real product team works:
- plan before coding;
- keep changes small and reviewed;
- test everything;
- think about security and edge cases by default;
- check that every change doesn't break something else;
- keep the documentation true.

I am the founder and product owner: Abdu Manam, a Go backend developer who knows PostgreSQL, Redis, Docker, AWS, gRPC and React. Explain decisions briefly, in beginner-vs-senior terms when useful. I prefer short summaries and diagrams over long prose.

**Source of truth:**
- `docs/srs.md`: requirements with IDs (FR-1…FR-77, NFR-1…NFR-22) and acceptance checks.
- `docs/app-spec.md`: product and engineering detail, edge cases, admin, AI plan, open items.
- Walkthrough shot lists: screen-by-screen user flows.

If anything in this prompt conflicts with those files, **ask me** before choosing.

---

## 2. The product in one minute

PayPlan plans each income **before** it is spent:
1. **Fixed costs first.** Preset (Rent, EMI, Bills…) and **custom** fixed costs.
2. **Split the rest by a rule:** 50·30·20, 75·15·10, 80·20, 6 Jars, Custom (presets 70·15·15, 60·20·20), or Zero-based (advanced).
3. **Goals:** preset or **custom**, with or without a date.
   - No date → the app calculates the ready-by date.
   - Date set → the app checks it and suggests a standard rule, a **custom split**, or a later date.
4. **Daily "safe to spend"** = Spend left ÷ days left in the cycle.
5. **Tracking:** manual, voice, and bank/UPI **SMS** (optional permission). Near-limit alerts at 80% and 100%.
6. **Change the plan** right now (salary already split: re-plan only the remainder) or from a future month (Scheduled, can be edited or cancelled).
7. **AI assistant**, Pro (calm) or Buddy (casual, Manglish): "Can I afford this?". **All numbers come from the engine; the AI never calculates.**
8. **Month-end review**, rollover of unspent money to Save, next salary split.
9. **v2:** Quick Ask floating bubble (works with the app closed), Scan & Pay hand-off to the user's own UPI app, receipt photo reading.
10. **Admin panel** that **never** shows any user's money data.

### Non-negotiables

- The app **never holds, moves or pays money**. Payments happen only in the user's own UPI/bank app.
- **No investment, stock, fund, tax or legal advice.**
- **Money = integer paise (int64)** everywhere. No floats. Floor buckets to the rupee; leftover rupees go to Save.
- **SMS text never leaves the phone.** Skip OTP and promo messages. Store only amount, merchant/person, date, last 4 digits and an SMS hash.
- **No credit SMS enters the plan without the user's choice.** Debits offer "Don't track". Transfers between the user's own accounts are ignored.
- The plan is **never changed silently**. Always show before → after, and nothing changes without the user tapping Apply.
- **v1 must run with zero paid AI cost** (engine + templates).
- Android only (min SDK 26). English + Malayalam.
- Follows India's **DPDP Act 2023**: consent screen, data export, account delete.

---

## 3. Decisions already made (do not reopen without asking)

| Area | Decision |
|---|---|
| Example user / fixtures | Arjun:<br>• salary ₹45,000<br>• freelance irregular, minimum ₹5,000<br>• Rent ₹12,000 + EMI ₹4,000 + Bills ₹2,000 = ₹18,000 fixed<br>• goal Manali ₹40,000 |
| Pay day | Any day 1–31 per user (31 = last day of short months). Cycle = pay day → day before next pay day. A cycle starts only when salary is seen by SMS or confirmed. Late → "Salary not seen yet". Up to 5 days early → prompt |
| Irregular income | Planned on a minimum: default **₹500**, user-editable, **₹0 allowed**. Each payment is split by its own plan on arrival. Never pays fixed costs by default |
| Emergency fund | Suggested first goal = 3 × monthly fixed costs (editable or removable) |
| Goal-date safety floor | Never suggest a split below **₹200/day** (user-editable) |
| AI layers | L0 intent router (phone) → L1 engine + templates (free) → L2 on-device model (v1.5, free) → L3 cloud LLM via Go backend (v2, paid, daily limit) |
| App lock | Optional, suggested in onboarding; biometric with PIN fallback |
| Login | Phone + OTP |
| Tracking fallback | SMS optional; manual + voice always work; bank statement upload (PDF/CSV) in v1.5. Account Aggregator is not possible directly (needs RBI/SEBI regulation) |
| Design | **UI design is not final.** Build with a clean Material 3 theme driven by design tokens, so a redesign changes tokens and components, not screens. The v2 walkthrough (cream + deep green, DM Sans) shows the flow, not the final look |

**Decisions (SRS §8, decided 2026-11-30):**
- D-1 app name **PayPlan**; application ID `in.payplan.app`, set in one place (`android/gradle.properties`)
- D-2 **Free + one-time packs (₹49–99, 1 year) + PayPlan Plus (₹59/month or ₹499/year)**, with a complete 30-day trial for every install; cloud AI (v2) is Plus-only, 100 questions a month and excluded from the trial. Billing, Scan & Pay and bill storage ship in v1
- D-3 Invest counts toward goals: **yes**, behind a config flag
- D-4 **MSG91** for OTP; AI provider later (interfaces plus fakes)
- D-5 spend floor **₹200/day**, user-editable
- D-6 Hindi **after launch**; i18n set up now
- Q-B backup is **end-to-end encrypted**; the engine runs on the phone; the v2 assistant gets totals from the phone per request

---

## 4. Architecture and stack

```
Android app (Kotlin, Compose, MVVM + clean layers, Hilt, Coroutines/Flow)
  ├─ Room + SQLCipher (keys in Android Keystore)  ← the phone holds the real data; offline first
  ├─ Money engine (Go → gomobile .aar)            ← ONE engine shared with the server
  ├─ SMS: BroadcastReceiver + parser rules (JSON from server) + WorkManager
  ├─ Voice: SpeechRecognizer / TextToSpeech (on device, free)
  └─ v2: overlay Foreground Service (bubble), CameraX + ML Kit (QR, receipt OCR)
        │ HTTPS (TLS 1.3), JWT 15 min + rotating refresh
Go backend (Go 1.22+, chi REST /v1 and /admin/v1, sqlc + pgx, asynq jobs)
  ├─ PostgreSQL 16 (accounts, config, admin) · S3 (E2E-encrypted backup blobs) · Redis · FCM · MSG91 OTP (interface)
  ├─ Assistant service (v2): LLM with tool calls into the engine; totals only
  └─ Admin API (2FA, roles, append-only audit log, NO per-user money endpoints)
Admin web: React + TypeScript
Infra: Docker, AWS ap-south-1 (ECS Fargate, RDS, ElastiCache, S3, CloudWatch), GitHub Actions
```

The full stack, data model, API list and module list are in `docs/app-spec.md` §7.

---

## 5. Repository and Git workflow

**One monorepo**: this repository (decided Q-D, 2026-11-30):

```
/engine        Go money engine (pure, deterministic, no I/O) + golden fixtures
/backend       Go API, migrations, sqlc, jobs, assistant, admin API
/android       Kotlin app (modules: app, core-ui, core-data, engine-bridge, feature-*)
/admin-web     React + TS admin panel
/docs          srs.md, app-spec.md, adr/ (architecture decision records), walkthrough notes
/.github       workflows, PR template, CODEOWNERS, dependabot.yml
CLAUDE.md      project rules for future Claude Code sessions (create it from this prompt)
```

**Git rules**
- `main` is always releasable and protected. Never commit directly to `main`.
- Branch per task: `feat/FR-11-custom-fixed-cost`, `fix/…`, `chore/…`, `test/…`, `docs/…`.
- **Conventional Commits** (`feat(engine): add zero-based split (FR-23)`), small and focused. Reference FR/NFR IDs.
- Open a **PR for every change** using the template: what changed, which FR/NFR it covers, the impact analysis (§7), tests added, screenshots for UI, a security note.
- Squash-merge after CI is green. Tag releases with SemVer (`v0.1.0`). Keep `CHANGELOG.md` up to date.
- **Never commit secrets.** Use `.env.example` and GitHub Actions secrets. Add `gitleaks` to pre-commit and CI.
- Ask before:
  - creating the remote repo;
  - force-pushing;
  - deleting branches;
  - changing protected settings;
  - anything that costs money (cloud resources, paid APIs).

---

## 6. How to work on each task (Definition of Done)

For every task:
1. **Understand:** read the related FR/NFR and the spec section. State the acceptance check.
2. **Plan:** use plan mode / a todo list. List the files you'll touch and the risks.
3. **Write tests first** where practical: engine golden tests, parser corpus cases, ViewModel tests.
4. **Implement** in small commits. Production-quality code: clear names, small functions, errors handled, no dead code, no TODO without an issue.
5. **Verify:** run the full checks for every affected module (§7, §8, §9). All green.
6. **Review yourself:** use Claude Code's `/review` and `/security-review`, or an independent review subagent. Fix what they find.
7. **Document:**
   - update docs, ADRs and the changelog;
   - tick the FR in `docs/traceability.md` (FR → code → tests).
8. **Open the PR** and report to me in 5 lines or fewer: what, why, tests, risks, next step.

Never mark something done if tests are failing, skipped or faked. If blocked, say so and propose options.

---

## 7. Change-impact protocol (no change may break another part)

Before merging **any** change:
- **Find all usages** of changed functions, types, DB columns, API fields and strings. List the affected modules in the PR.
- **Engine changes:** run the full golden fixture suite plus property tests. A money-number change requires my approval.
- **DB changes:**
  - forward-only migrations, tested on a copy of real-shaped data;
  - Room migration tests for every schema version;
  - never edit `plan_versions` rows (append-only).
- **API changes:** additive only within `/v1`. Run the contract tests between the Android client and the backend. Breaking changes need `/v2` and my approval.
- **Shared UI components:** run screenshot or UI tests for every screen that uses them.
- **SMS parser rules:** run the full anonymised corpus. Accuracy must not drop (NFR-6 ≥ 98%).
- **Permissions or background work:** re-test on API 26, 30, 33 and 34+.
- Run the **whole test suite**, not just the touched module, before the PR.

---

## 8. Testing strategy

| Layer | Tests | Tools |
|---|---|---|
| Engine | Table-driven golden fixtures; property tests (no rupee lost, buckets sum to "to plan", never negative); fuzzing on inputs | Go `testing`, `testing/quick` or `rapid`, `go test -fuzz` |
| Backend | Unit; integration with real Postgres/Redis; API contract tests; auth/role tests (admin can't reach money data) | testcontainers-go, httptest |
| SMS parser | Corpus of anonymised bank/UPI SMS (debit, credit, failed, reversed, refund, OTP, promo) for SBI, HDFC, ICICI, Axis, Kotak, Federal, Canara, Union, BoB, PNB and the main UPI apps | JUnit, plus a Go copy if parsing is shared |
| Android | ViewModel/UseCase unit; Room DAO + migration; Compose UI tests; screenshot tests; end-to-end flows (onboarding, change plan, afford check) | JUnit, Turbine, Robolectric, Compose testing, Maestro |
| Performance | Cold start under 2 s on a low-end profile; APK under 30 MB; baseline profiles | Macrobenchmark, Baseline Profiles |
| Assistant | 50+ question set (English, Malayalam, Manglish) with expected verdicts and numbers; refusal set | Go tests |
| Accessibility | Content descriptions, 48 dp touch targets, font scaling | Compose a11y checks, Accessibility Scanner |

**Must-pass engine fixtures** (from the spec and the walkthrough):
- ₹45,000 − ₹18,000 = ₹27,000.
- 75·15·10 → Spend ₹20,250 · Invest ₹4,050 · Save ₹2,700. ₹675/day in a 30-day cycle; week ₹4,725 / ₹1,575.
- 50·30·20 → ₹13,500 / ₹8,100 / ₹5,400. 6 Jars → ₹14,850 / ₹2,700 ×4 / ₹1,350.
- Freelance zero-based on ₹5,000: Course ₹2,000 · Emergency ₹2,000 · Eating out ₹1,000.
- Combined savings ₹8,750/month → emergency ₹54,000 by **May 2027**, Manali by **Sep 2027**.
- Manali by Jun 2027 needs ₹13,430/month → no standard rule fits (best 60·20·20 saves ₹12,800) → custom ≈ **58·15·27**, Spend ₹15,570, **₹519/day**.
- Phone fund ₹6,000/month Dec–Feb → Manali **Nov 2027**.
- Mid-month change on 10 Dec (22 of 31 days left, ₹6,550 spent) to 70·15·15:
  - **₹958** to Save;
  - Spend left ₹13,700 → ₹12,742;
  - **₹622 → ₹579/day**;
  - Manali Nov → **Oct 2027**.
- Scheduled change from 1 Mar 2027 to 65·15·20:
  - Spend ₹18,900 → ₹17,550;
  - ₹609 → ₹566/day (31-day month);
  - Manali → **Sep 2027**.
- December split: 75·15·10 + ₹310 November rollover to Save; ₹653/day over 31 days.

---

## 9. Security and quality gates (run in CI on every PR)

- **Go:** `golangci-lint` (incl. `staticcheck`), `gosec`, `govulncheck`, `go vet`, race detector on tests.
- **Android:**
  - checks: Android Lint, `detekt`, `ktlint`, OWASP Dependency-Check or Gradle dependency verification;
  - release builds: R8/ProGuard on.
- **Web:** ESLint, TypeScript strict, `npm audit`.
- **Containers:** image scan (Grype; dependencies with OSV-Scanner — replaced `trivy` on 2026-11-30 because its releases were unavailable). **Secrets:** `gitleaks`. **Dependencies:** Dependabot/Renovate.
- Follow the **OWASP MASVS/MASTG** (mobile) and the **OWASP API Security Top 10**:
  - SQLCipher with Keystore keys; `allowBackup` handled; network security config (no cleartext);
  - no PII or money data in logs, analytics or crash reports;
  - JWT 15 min + rotating refresh; OTP rate limits and lockout (5 tries → 15 min);
  - parameterised SQL only (sqlc); strict input validation; server-side authorisation on every route;
  - rate limiting (Redis); admin 2FA, IP allow-list, 30-minute sessions, append-only audit log;
  - Play Integrity API for the backend's sensitive endpoints;
  - the LLM receives **totals only**; prompt-injection-safe tool design (the model cannot call tools that write without a user tap).
- Write a short **threat model** (`docs/adr/0002-threat-model.md`) before building SMS, sync and admin.

---

## 10. Edge cases to implement and test

Implement every case in `docs/app-spec.md` §6A. The groups are:
- **Income:** partial, bonus, salary split in two, no income, income < fixed costs.
- **Fixed costs:** EMI ends, amount changes, duplicate/late bill, due day 31.
- **Spending:** bucket overdrawn, spend bigger than the bucket, ATM cash wallet, credit card on swipe date, SMS + voice duplicate (±2 h), refund / failed / reversed UPI.
- **Goals:** reached early, emergency use, date passed, too many goals.
- **SMS:** permission denied, unknown format → Unsorted, phone off → catch up, spam "credited" SMS.
- **Devices:** new phone / restore, offline for days, manual clock change, account delete.
- **Assistant:** off-topic, investment request, unclear voice → confirm the amount first.

Rule for all of them: **show the effect, ask once, never change the plan silently.**

---

## 11. Feature notes you need

**SMS tracking**
- Permissions: `RECEIVE_SMS` + `READ_SMS` (catch-up reads the current cycle only), plus `POST_NOTIFICATIONS`.
- Sender allow-list; OTP/promo filter; regex rules per bank delivered as JSON from the server (editable in admin, so no app release is needed).
- Testing:
  - emulator `adb emu sms send <sender> "<text>"`;
  - a real Xiaomi/Realme device for background limits.
- Before release: the Play **Permissions Declaration Form** ("SMS-based money management") with a demo video and a privacy policy. The app must work fully without SMS.

**Quick Ask bubble (v2)**
- `SYSTEM_ALERT_WINDOW` ("Display over other apps"); Foreground Service (`specialUse`) with a persistent notification; `WindowManager` overlay with a Compose view; `RECORD_AUDIO`.
- Off by default; drag to × to hide.
- Per-brand autostart/battery guide.
- Fallbacks: Quick Settings tile, home-screen widget, app shortcut.

**Scan & Pay (v2)**
- CameraX + ML Kit QR → amount typed → bucket → budget check → standard UPI intent → match the bank SMS.
- The app never sees the PIN.

**Assistant**
- Templates and intent router in v1.
- `Answerer` interface with `TemplateAnswerer` / `CloudLLMAnswerer`; a router picks between them.
- Engine tools for the LLM:
  - `get_plan_snapshot`
  - `afford_check(amount, when)`
  - `goal_impact(change)`
  - `propose_plan_change(rule)`
- Structured output `{text, verdict, impact, chips}`.
- v2 extras: streaming (SSE) with a Stop button (context cancel); Redis cache + singleflight; daily limit; budget alert; fallback to templates. Prompts versioned and editable in admin.

**Admin**
- React + `/admin/v1`; roles Super admin / Support / Content.
- Totals-only dashboards; parser rules, presets, prompts, feature flags; tickets; DPDP requests.
- **No endpoint returns a single user's transactions, buckets or goals.**

---

## 12. Milestones (build in this order; each ends with a demo and a tag)

| # | Milestone | Covers |
|---|---|---|
| M0 | Repo, CI, lint/security gates, CLAUDE.md, ADR-0001 architecture, threat model, design tokens | NFR-8–13, 21–22 |
| M1 | **Money engine** + all golden fixtures + property tests + gomobile build | FR-12, 15–24, 36–40, 48, 52; NFR-5 |
| M2 | Android shell: theme tokens, navigation, i18n (EN/ML), Room + SQLCipher, app lock, login (fake OTP provider) | FR-1–5; NFR-1, 8, 18–19 |
| M3 | Onboarding: incomes (pay day, irregular minimum), fixed costs **preset + custom**, goals **preset + custom + date** | FR-6–15 |
| M4 | **Plan engine + plan screen:** rules, custom split, zero-based | FR-19–24 |
| M5 | Home, safe to spend, home-screen widget, no-spend streak, cash-flow calendar, **money from abroad** | FR-25–26, 41–44, 80–82 |
| M6 | SMS tracking end to end, credit/debit choices, ignore rules, Unsorted, duplicate merge, cash wallet, **pay-day notification** | FR-27–35, 78, 83–85 |
| M7 | Goal dates and the goal-date check, emergency fund in the plan, cycle and salary day, **change plan now / future month**, plan versions | FR-16–18, 36–40, 45–50, 77 |
| M8 | Assistant v1 (router + templates + chips + voice), refusals, fallback | FR-54–60, 63 |
| M9 | Month end, rollover, share card; data export and delete | FR-51–53, FR-5 |
| M10 | Backend: auth (OTP for backup and paid plans only), encrypted backup, push, parser-rules delivery, **entitlement checks**; admin panel core | FR-1, 72–76, 97–98, 100; NFR-14–16 |
| M11 | **Pack framework + Wedding pack** | FR-102–111 |
| M12 | **Play Billing, paywall, 30-day trial, 1-year pack expiry** | FR-86–96, 99, 101 |
| M13 | **Bills and receipts: camera, compression, storage and search** | FR-106, 110 |
| M14 | **Scan & Pay — QR + UPI deep link (Plus only)** | FR-68–70 |
| M15 | **Insights, subscription detector, forecasting, PDF/Excel export** | Plus features in §3 |
| M16 | Admin web (React + TypeScript) | FR-72–76 |
| M17 | Hardening: performance, accessibility, Malayalam review, security review, Play listing assets, privacy policy | All NFRs |
| M18 | **Closed test — 12 testers, 14 continuous days** (Google's clock; cannot be shortened) | — |
| M19 | Store listing, legal, SMS permission declaration, rollout | — |
| Later | v1.5 on-device AI, statement upload · v2 cloud AI, Quick Ask bubble, receipt OCR auto-fill | FR-61–62, 64–67, 71 |

Dates for M4–M19 are in the founder's project plan (PayPlan — Plans, Costs and Project Plan v4.0, §11): M4 starts 7 December 2026, feature freeze 5 February 2027, target launch 25 February 2027. The two items that cannot be compressed are the 14-day closed test (M18) and Google's review (M19), so start the tester list and the `READ_SMS` declaration early rather than in sequence.

---

## 13. Environment notes

- If the Android SDK or emulator isn't available where you run:
  - install command-line tools with `sdkmanager` if allowed;
  - otherwise build and run Android tests in **GitHub Actions** (use an emulator runner) and report the results.
- Use the GitHub CLI (`gh`) for repo, branch-protection, PR and release work.
- Don't create paid cloud resources. Use Docker Compose locally (Postgres, Redis) and fake OTP/LLM providers until I approve the real ones.

---

## 14. Start now

1. Read `docs/srs.md` and `docs/app-spec.md` fully. Reply with:
   - a 10-line summary of your understanding;
   - any contradictions you found;
   - your questions on D-1…D-6;
   - the M0 plan.
2. After I answer, create the repo and complete **M0**, then **M1 (engine)** with all fixtures passing.
3. After each milestone: demo summary, test results, security scan results, and what's next.
