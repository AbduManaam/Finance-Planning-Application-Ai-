# PayPlan — Final App Spec (v1.1)

2026-11-30 · Abdu Manam

> v1.1 (2026-11-30): name PayPlan; decisions D-1…D-6 and Q-A…Q-D applied (see `srs.md` §8); end-to-end encrypted backup replaces server-side sync; mid-month formula and rounding fixed to match the fixtures (`adr/0003-money-and-rounding.md`).

## 1. Overview

PayPlan is an Android money-planning app for India. It splits each income by a rule after fixed costs, plans goals with dates, tracks spending from bank SMS, and answers "can I afford this?" with an AI assistant. This is the build reference for v1; v2 items are marked.

**Who it is for:** salaried people, freshers, freelancers and students in India who get money on a known day and want to know what is safe to spend.

**Core principles**

- **Never holds or moves money.** The app only plans and records. Payments happen in the user's own UPI or bank app.

- **Not investment advice.** "Invest" is just a bucket name. The assistant never recommends stocks, funds or products.

- **Fixed costs first, then a rule on what is left.**

- **Every rupee has a place.** Rounding leftovers go to Save.

- **Plans are never locked.** The user can change a rule, a cost or a goal at any time; the app re-plans and shows the effect first.

- **Privacy by default.** SMS are read on the phone; only amount, merchant, date and bank tag are saved.

**Example user (used in the walkthrough):** Arjun, 24, Kochi, fresher. Salary ₹45,000 on the 1st; freelance irregular, ₹5,000 minimum. Fixed costs: Rent ₹12,000, EMI ₹4,000, Bills ₹2,000. Goal: Manali trip ₹40,000.

## 2. Features

v1 ships everything below except the rows marked v2. Rows marked **New** were added in this version of the spec.

| Area                | Feature                                                                                                                                               | Release      |
|---------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------|--------------|
| Login               | Phone + OTP (SMS auto-fill), English / മലയാളം                                                                                                         | v1           |
| Onboarding          | Age, occupation, income sources (salary, freelance, pension, rent, pocket money…), amount, frequency, pay day, minimum for irregular income           | v1           |
| Fixed costs         | Preset chips (Rent, EMI, Bills, Insurance, Phone & internet, School fees, Family support) **+ Custom fixed cost** (own name, amount, due day, repeat) | v1 · **New** |
| Goals               | Preset chips (Trip, Bike, Phone, Wedding, Course, Emergency fund) **+ Custom goal** (own name, target, optional date, priority)                       | v1 · **New** |
| Rules               | 50·30·20, 75·15·10, 80·20, 6 Jars, Custom (presets 70·15·15, 60·20·20), Zero-based (advanced)                                                         | v1           |
| Plan mode           | One plan for all income, or one plan per source; which income pays fixed costs                                                                        | v1           |
| Goal planning       | No date → app gives the ready-by date. Date set → app checks it and suggests a better split, a custom split, or a new date                            | v1 · **New** |
| Change plan         | Change from next month, or change now mid-month (re-plan the rest of the month)                                                                       | v1 · **New** |
| Home                | Safe to spend today, buckets, goals with ready-by date, recent spends                                                                                 | v1           |
| Tracking            | Bank / UPI SMS auto-capture with bucket question; voice entry; manual entry                                                                           | v1           |
| Alerts              | Salary day, near-limit (80% of a bucket), bill due, weekly summary                                                                                    | v1           |
| Assistant           | "Can I afford this?" in Pro or Buddy voice, with impact on goals; text + voice input                                                                  | v1           |
| Month end           | Review, unspent rolls to Save, one suggestion, share card with amounts hidden                                                                         | v1           |
| Quick Ask bubble    | Floating voice bubble over other apps; answers OK / not OK and adds the spend to a bucket                                                             | v2           |
| Scan & Pay hand-off | Scan QR, pick bucket, budget check, open the user's UPI app, match by SMS (Plus and trial)                                                            | v1           |

## 3. Fixed costs and goals: presets + custom

Every user has different fixed costs and goals, so both screens offer common presets and a **+ Add your own** option. A custom item behaves exactly like a preset item.

**Custom fixed cost fields**

| Field     | Rule                                                                     |
|-----------|--------------------------------------------------------------------------|
| Name      | Free text, 2–30 characters (e.g. "Gym", "Amma's medicine", "Hostel fee") |
| Icon      | Picked from a small set; default is a generic icon                       |
| Amount    | ₹1 to ₹10,00,000; "varies" allowed with an estimate                      |
| Due day   | 1–31 (31 = last day in short months)                                     |
| Repeats   | Monthly (default), every 2 / 3 / 6 months, yearly                        |
| Paid from | Which income pays it (when there is more than one)                       |
| Ends on   | Optional (e.g. the last EMI month)                                       |

Non-monthly costs (insurance yearly, school fees every 3 months) are set aside monthly: amount ÷ months between payments. Example: ₹12,000 yearly insurance → ₹1,000 a month set aside.

**Custom goal fields**

| Field         | Rule                                                      |
|---------------|-----------------------------------------------------------|
| Name          | Free text (e.g. "Laptop", "Sister's wedding gift")        |
| Target        | ₹ amount                                                  |
| Already saved | Optional starting amount                                  |
| Target date   | Optional (see section 4)                                  |
| Priority      | Order among goals; the emergency fund is first by default |

The emergency fund is suggested automatically: 3 × monthly fixed costs. The user can change the amount or remove it.

## 4. Goal planning: with or without a date

If the user gives no date, the app calculates the ready-by date from the plan. If the user gives a date, the app checks it and, when the current rule cannot reach it, suggests a fix, including a custom split when no standard rule fits.

**Case A: no date.** Simulate month by month: savings fill goals in priority order. Show "Ready by Sep 2027". The date updates whenever income, costs or the plan changes.

**Case B: date set.** Needed per month = (target − saved) ÷ months left. Compare it with what the plan saves each month.

1.  **On track:** the plan already saves enough. Show "On track for Mar 2027".

2.  **Short, but a standard rule fixes it:** suggest the rule that reaches the date while keeping the most to spend (e.g. 75·15·10 → 70·15·15).

3.  **Short, and no standard rule fixes it:** suggest a **custom split** that moves only the gap from Spend to Save. Example: Arjun wants Manali by Jun 2027. The emergency fund (₹54,000) comes first, so both goals (₹94,000) must fill in 7 months: ₹13,430 a month against ₹8,750 today. The best standard rule, 60·20·20, saves ₹12,800, still short. Gap ₹4,680 a month → custom split about 58·15·27 (Spend ₹15,570 · ₹519 a day). The suggested split is stored as exact amounts (57.67·15·27.33); whole percents would leave it ₹90 a month short.

4.  **Not possible safely:** if the custom split leaves daily spend below a floor (default ₹200 a day, user-editable), do not suggest it. Offer instead: a later date, a smaller target, or pausing another goal.

Only invest and save bucket kinds count toward goals (bucket kinds per rule: `srs.md` §4.5).

Every suggestion shows before → after: Spend per day, each goal's date. The user taps Apply, Edit, or Keep my plan. The app never changes the plan without a tap.

**Formula used for the check**

``` latex
\text{gap per month} = \frac{\text{target} - \text{saved}}{\text{months left}} - \text{plan savings per month}
```

## 5. Changing the plan

The user can change the plan at any time from **Plan → Change plan**, choosing **From next month** or **Now (rest of this month)**. Before saving, the app always shows before → after: daily spend and every goal's date.

What can change: the rule or custom percentages, income amounts, fixed costs (add, edit, end), goals (add, edit, pause, delete), plan mode, and which income pays fixed costs.

**A. From next month (or any chosen future month)**

1.  User picks a start month (next month by default, up to 12 months ahead).

2.  The app saves a new plan version with `effective_from` = the start of the first cycle that begins in that month (the user's pay day, not the 1st). The current cycle is untouched.

3.  Home shows a small note: "New plan starts 1 Jan". It can be edited or cancelled until that day.

4.  On salary day, the new version is used for the split.

**B. Now, after this month's salary is already split**

1.  Money already spent stays where it was recorded. Nothing is undone.

2.  Each bucket moves by (new % − old %) × to plan × days left ÷ days in the cycle, floored to the rupee. Days left include today. Spend left after the change = Spend left − amount moved out of Spend.

3.  Amounts already set aside in Invest / Save stay set aside unless the user moves them.

4.  If a bucket is already over its new limit, the app shows it and offers: take the excess from Save, or carry it into next month.

5.  Safe-to-spend per day and goal dates are recalculated right away.

Example (engine fixture): on 10 Dec (22 of 31 days left, ₹6,550 spent) Arjun switches from 75·15·10 to 70·15·15. 5% × ₹27,000 × 22 ÷ 31 = ₹958 moves from Spend to Save; Spend left ₹13,700 → ₹12,742; daily spend ₹622 → ₹579; Manali Nov → Oct 2027.

**Rules for every change**

- Each change creates a new `plan_version`; old versions are kept for history and month-end review.

- Up to one rule change a day (prevents jitter, FR-77); fixed costs and goals can change any time.

- The assistant can propose a change ("switch to 70·15·15 for 3 months?") but only the user applies it.

## 5A. Pay day, irregular income and SMS choices

The plan month follows each user's own pay day, irregular income can be planned from ₹0, and no SMS credit enters the plan without the user's choice.

**Pay day and the plan cycle**

- Onboarding asks the pay day for every regular income: any day from 1 to 31 (31 = last day in short months).

- The plan cycle runs **from pay day to the day before the next pay day**, not from the 1st to the 31st. Salary on the 7th → cycle 7 Dec – 6 Jan; safe-to-spend uses the days in that cycle.

- **Late salary:** if no salary credit is seen on the expected day, the new cycle does not start. Home shows "Salary not seen yet" and the old cycle keeps running, using the money left.

- **Early salary** (e.g. paid on the 30th before a holiday): a matching credit up to 5 days early triggers "Is this your salary? Start the new month?"

- The user can also start the cycle by hand ("My salary came") or change the pay day at any time.

**Irregular income (freelance, gig, tuition, commission)**

- The minimum field defaults to **₹500** and the user can set any amount, **including ₹0**.

- The plan only counts on the minimum. With ₹0, nothing is planned until money actually arrives.

- Each payment is split by that income's own plan when it arrives; anything above the minimum is split too.

- Irregular income never pays fixed costs by default.

**SMS credits and debits: the user decides what counts**

Rule: the app never adds a credit to the plan by itself; it always asks.

| SMS                                      | What the app does                                                                                                                 |
|------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------|
| Credit (money in)                        | Asks "₹8,000 received from RAHUL K. What is it?" → an income source (e.g. Freelance) / **Not part of my plan** / **Ask me later** |
| Debit (money out)                        | Suggests a bucket; also offers **Don't track** (money paid back to a friend, paid for someone else, etc.)                         |
| Transfer between the user's own accounts | Ignored automatically                                                                                                             |
| Refund                                   | Returned to the bucket the original spend came from                                                                               |
| Salary credit near pay day               | Matched to the salary income (confirm once, then automatic)                                                                       |

**Optional SMS history import**

With tracking and SMS permission enabled, Settings → Bank SMS tracking offers a manual scan of 30, 60 or 90 local calendar days including today. The user can scan again without resetting the automatic catch-up position. Preview shows new transactions, duplicates, ignored bank alerts and other messages. Raw text stays on the device and is never saved by PayPlan.

The user selects up to 200 items and confirms the import. PayPlan checks the inbox and duplicate rules again, then queues eligible items for Bank SMS review. Review keeps the original date. Earlier-cycle spending leaves this cycle’s budget unchanged. A previous cycle’s salary cannot start a new cycle. Scanning alone cannot post spending, move cash or reverse existing transactions.

Keeping it light for the user:

- **Always ignore from this person or merchant:** saved as a rule; no more questions from that sender.

- **Choose accounts:** the user picks which bank accounts to track (e.g. only the salary account ending XX21).

- **Unsorted list:** "Ask me later" items wait there; a weekly nudge to clear them.

- Ignored items are kept as hidden records (amount, date, sender) so the user can undo, but they never affect buckets, safe-to-spend or goals.

**Data model changes**

- income_sources: pay_day applies to regular income; min_paise default 50000 (₹500), 0 allowed.

- cycles: start_date set by the salary credit or by hand, not by the calendar; status (waiting_salary / active / closed).

- transactions: status adds ignored, unsorted and cancelled (failed / reversed payment); direction (credit / debit).

- New table sms_rules: id, user_id, match (sender or payee name), action (ignore / income_source_id / bucket_id), created_at.

- New table tracked_accounts: id, user_id, bank, last4, tracked (bool).

## 6. Money engine

The engine is one pure, deterministic Go package used by the server and compiled for the app, so both always give the same numbers. All amounts are integer **paise** (int64); no floats.

| Step                 | Rule                                                                                                                               |
|----------------------|------------------------------------------------------------------------------------------------------------------------------------|
| 1\. Fixed first      | to_plan = income − monthly fixed (non-monthly costs prorated)                                                                      |
| 2\. Split            | each bucket = floor(to_plan × percent / 100) to the rupee; leftover rupees → Save. Percents are held in basis points (1% = 100)       |
| 3\. Irregular income | planned on the stated minimum (default ₹500, can be ₹0); each payment is split by its own plan when it arrives                     |
| 4\. Safe to spend    | floor(Spend left ÷ days left) to the rupee, days left including today (cycle = the user's own pay day to the next; starts only when the salary is seen or confirmed) |
| 5\. Near-limit       | alert once at 80% of a bucket used; again at 100%                                                                                  |
| 6\. Goals            | month-by-month simulation, goals filled in priority order; emergency fund = 3 × fixed                                              |
| 7\. Goal check       | gap per month (section 4); suggest rule → custom split → new date                                                                  |
| 8\. Afford check     | Not now if price > Spend left; Tight if daily after < floor; else OK. If it must come from Save, show each goal's new date |
| 9\. Month end        | unspent Spend rolls to Save (default) or to next month's Spend (user choice)                                                       |
| 10\. Re-plan         | move (new % − old %) × to_plan × days left ÷ days in cycle per bucket, floored (section 5)                                         |

Test fixture (must always pass): ₹45,000 − ₹18,000 = ₹27,000; 75·15·10 → ₹20,250 / ₹4,050 / ₹2,700; ₹675 a day in a 30-day month; with ₹2,000 freelance save, emergency ₹54,000 by May 2027 and Manali by Sep 2027 (Invest counts toward goals: decided D-3, config flag). Full list: `CLAUDE.md`.

## 6A. Edge cases

Every case below must have a defined behaviour and an engine or UI test before v1 ships. The general rule: show the effect, ask once, never change the plan silently.

**Income**

| Case                                                                  | Handling                                                                                      |
|-----------------------------------------------------------------------|-----------------------------------------------------------------------------------------------|
| Salary partly paid or lower than usual (bonus cut, leave without pay) | Ask "₹38,000 came, you expected ₹45,000"; re-split on the real amount, fixed costs first      |
| Bonus or arrears on top of salary                                     | Treat as extra income; ask how to use it (goals / Spend / ignore)                             |
| Salary paid in two parts                                              | Wait for the expected total, or let the user start the month with what came                   |
| Job loss, or a month with no salary                                   | "No income" mode: pause the split, run on savings, emergency fund shown first                 |
| Income less than fixed costs                                          | Clear warning (no rule can split a negative amount); offer to cut a fixed cost or use savings |

**Fixed costs**

| Case                                          | Handling                                                      |
|-----------------------------------------------|---------------------------------------------------------------|
| EMI ends                                      | Uses the "ends on" date; ask where the freed amount should go |
| Amount changes (power bill ₹2,300 this month) | Match the bill SMS; take the difference from Spend            |
| Bill paid twice, or paid late                 | Detect the duplicate and ask; a late bill stays shown as due  |
| Due day 31 in a 30-day month                  | Use the last day of the month                                 |

**Spending and buckets**

| Case                                   | Handling                                                                                  |
|----------------------------------------|-------------------------------------------------------------------------------------------|
| Spend runs out before month end        | Safe-to-spend shows ₹0; offer to take from Save (goal effect shown) or let it go negative (only on the user's choice; planned amounts are never negative) |
| One spend bigger than the whole bucket | Ask before recording: split across buckets or take from Save                              |
| Cash withdrawn at an ATM               | Not counted as spent; moves to a cash wallet; each cash spend is counted                  |
| Credit card spends                     | Counted on the swipe date, not when the card bill is paid (no double count)               |
| Same spend from SMS and by voice       | Match by amount and time (±2 hours) and merge                                             |
| Refund, failed or reversed UPI         | A "failed" or "reversed" SMS cancels the record; refunds return to the original bucket    |

**Goals**

| Case                                          | Handling                                                                 |
|-----------------------------------------------|--------------------------------------------------------------------------|
| Goal reached early                            | Celebrate; ask whether to move the money to the next goal                |
| Goal money used for an emergency              | Allow it; show the new ready-by date, no lecture                         |
| Target date passes before the goal is reached | Ask: extend the date, lower the amount, or close the goal                |
| Too many goals for the savings                | Fill in priority order; show which goals miss their date and by how much |

**SMS and permissions**

| Case                               | Handling                                                                   |
|------------------------------------|----------------------------------------------------------------------------|
| SMS permission denied              | App works fully with manual and voice entry; weekly reminder to log spends |
| Bank changes its SMS format        | Unknown formats go to Unsorted; parser rules updated from the server       |
| SMS arrives while the phone is off | Catch up by reading new SMS when the app opens                             |
| Fake or spam "credited" SMS        | Accept only known bank sender IDs                                          |

**Devices and data**

| Case                               | Handling                                                                              |
|------------------------------------|---------------------------------------------------------------------------------------|
| New phone or reinstall             | Restore from the end-to-end encrypted backup after OTP login and key recovery (ADR-0001). Automatic SMS catch-up covers the current cycle. Older messages require a manual import under §5A. |
| Offline for days                   | Everything works on the phone; sync when back online                                  |
| Phone date or time changed by hand | Use server time when online; flag records with odd dates                              |
| Account delete                     | Wipe phone and server data (DPDP Act)                                                 |

**Assistant**

| Case                                | Handling                                                           |
|-------------------------------------|--------------------------------------------------------------------|
| Off-topic question ("write a poem") | Politely say it only answers money questions about the user's plan |
| Asks for stock or fund tips         | No investment advice; can only say how much is free to invest      |
| Voice unclear or amount ambiguous   | Repeat back ("₹1,200, right?") before checking the plan            |

## 6B. Admin panel

Admins run the system but **never see any user's money data**: no amounts, merchants, buckets or goals. They see account status and totals across all users only. This protects users and keeps the app within the DPDP Act.

**What admins can do**

| Area                | Admin can                                                                                                                            |
|---------------------|--------------------------------------------------------------------------------------------------------------------------------------|
| Dashboard           | See signups, daily active users, retention, crash rate, and which rules people pick (counts only)                                    |
| Users               | Search by phone (matched by HMAC) or user ID; see status, app version, last active; block, unblock, force logout, delete on request. No financial data |
| SMS parser rules    | Add or update bank and UPI sender IDs and SMS formats; push them to apps without a new release                                       |
| Rules and presets   | Edit rule text, fixed-cost and goal preset chips, the default ₹500 minimum, and the daily spend floor                                |
| Assistant           | Edit Pro and Buddy prompts and guardrails; see refusal and error rates; set daily AI limits per user                                 |
| Notifications       | Send announcements; manage templates in English and Malayalam                                                                        |
| Feature flags       | Turn features on or off for a share of users (e.g. the v2 bubble for 10% first)                                                      |
| Support             | View tickets, in-app feedback and store ratings                                                                                      |
| Data requests       | Handle DPDP rights: data export and account deletion, with proof each was completed                                                  |
| Audit log           | Every admin action recorded: who, what, when, from where                                                                             |

**Roles**

| Role        | Access                                              |
|-------------|-----------------------------------------------------|
| Super admin | Everything, including managing admins               |
| Support     | Users, tickets, data requests                       |
| Content     | Rules and presets, notifications, assistant prompts |

**Tech**

- Frontend: React web app on a separate admin domain.

- Backend: same Go API, routes under /admin/v1, with a role check on every route.

- Security: admin login with 2FA, IP allow-list, 30-minute sessions, no admin access from the mobile app.

- New tables: admins, admin_roles, audit_log (append-only), feature_flags, parser_rules, app_config, support_tickets, data_requests.

- The admin API has no endpoint that returns transactions, buckets or goals for a single user.

## 6C. Open items: not yet planned

17 gaps found in review. Items 1–5 change the architecture, so decide them before building; 6–12 must ship before launch; 13–17 drive growth.

**Decide before building**

| \#  | Missing piece                                  | Why it matters                                                                                                                                                                                                                                                                                                                                              |
|-----|------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1   | Business model: **decided** freemium, cloud AI ₹49/month later, 3 free cloud questions a day | Decides which features are paid. The AI costs money on every question, so free unlimited AI can sink the app                                                                                                                                                                                                                                                |
| 2   | App lock (PIN, fingerprint, face)              | It's a money app. If someone picks up an unlocked phone, all the user's finances are visible. Optional but suggested in onboarding; uses the phone's biometrics with a PIN fallback                                                                                                                                                                         |
| 3   | Backup plan if SMS reading is blocked          | "SMS-based money management" is on Google Play's allowed list, but approval is case by case via the declaration form. Keep SMS optional; tracking must also work by manual entry, voice and bank statement upload (PDF/CSV). Account Aggregator is only possible later through a partner, because data users must be regulated by RBI, SEBI, IRDAI or PFRDA |
| 4   | Legal pages                                    | Privacy policy, terms of use, a "not financial advice" disclaimer, and DPDP consent text. Play Store won't publish without a privacy policy                                                                                                                                                                                                                 |
| 5   | Cost control for the AI                        | Daily question limit per user, caching of common answers, a cheaper model for simple questions, a monthly budget alert. v1 uses free engine + template answers; on-device or open models and the paid API come later                                                                                                                                        |

**Must have before launch**

| \#  | Missing piece                    | Why it matters                                                                                         |
|-----|----------------------------------|--------------------------------------------------------------------------------------------------------|
| 6   | Monitoring and alerts            | Server errors, slow APIs, sync failures and SMS parse failure rate. You find out before users complain |
| 7   | Forced update and app versioning | When a money-calculation bug is fixed, old versions must be made to update                             |
| 8   | Database backups and recovery    | Daily backups, a tested restore, and a target for how fast you recover                                 |
| 9   | Notification settings            | Users choose which alerts they get and set quiet hours. Too many alerts and they uninstall             |
| 10  | Data export                      | The user can download their data as CSV/PDF. Users expect it and the DPDP Act requires it              |
| 11  | Help and support inside the app  | FAQ, "report a wrong SMS", contact support. These connect to the admin panel                           |
| 12  | Low-end phone performance        | Many Indian users have ₹8–10k phones with 3 GB RAM. Targets: app opens in under 2 s, size under 30 MB  |

**Important for growth**

| \#  | Missing piece            | Why it matters                                                                                                                 |
|-----|--------------------------|--------------------------------------------------------------------------------------------------------------------------------|
| 13  | More languages           | Decided: Hindi after launch; i18n set up in v1. Hindi first, then Tamil and others. Only English and Malayalam today limits the app to Kerala                                  |
| 14  | Accessibility            | Big text, screen reader labels, colour that isn't the only signal. Good for older users and parents                            |
| 15  | Product analytics        | Where users drop off in onboarding, and which features they use. No money data, only events                                    |
| 16  | Launch plan              | Play Store listing, screenshots, beta testers, a referral idea                                                                 |
| 17  | Name and trademark check | Name decided: "PayPlan" (`in.payplan.app`). The founder checks Play Store and India's trademark registry before launch |

## 7. Engineering

Native Android app (Kotlin) that works offline first, a Go backend for sync, auth and the assistant, and one shared Go money engine so the numbers match everywhere.

### 7.1 Stack

| Layer               | Choice                                                                                                     | Why                                                                 |
|---------------------|------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------|
| Android app         | Kotlin, Jetpack Compose, Material 3, min SDK 26                                                            | SMS reading, overlay bubble and background work need native Android |
| App architecture    | MVVM + clean layers (UI → ViewModel → UseCase → Repository), Hilt DI, Coroutines + Flow                    | testable, standard                                                  |
| Local database      | Room (SQLite) encrypted with SQLCipher; keys in Android Keystore                                           | offline first, data safe on device                                  |
| Background work     | WorkManager (backup, salary-day, bill reminders, alerts), BroadcastReceiver for SMS                        | survives app close                                                  |
| Money engine        | Go package, built for Android with gomobile (.aar) and used by the server                                  | one source of truth for all math                                    |
| Backend             | Go 1.22+, chi (REST), sqlc, pgx. No gRPC until there is a second internal service (ADR-0001)               | your stack                                                          |
| Server database     | PostgreSQL 16                                                                                              | relational data, plan versions, ledger                              |
| Cache / jobs        | Redis (sessions, rate limits, OTP throttle, job queue with asynq)                                          | fast, simple                                                        |
| Auth                | Phone OTP via MSG91 (decided D-4; data stays in India); JWT access (15 min) + rotating refresh tokens       | India phone-first login                                             |
| Push                | Firebase Cloud Messaging                                                                                   | announcements and config refresh; money alerts are local            |
| AI assistant        | LLM API behind the backend, with tool calls into the money engine                                          | LLM explains; the engine does the numbers                           |
| Voice               | Add by voice requests English and Malayalam switching on compatible Android 14+ recognizers. Older phones use their speech settings. Review the editable draft before adding it. | PayPlan does not store audio. The phone’s speech service may use the network. |
| Infra               | Docker, AWS (ECS Fargate, RDS Postgres, ElastiCache Redis, S3, CloudWatch), Mumbai region ap-south-1       | data stays in India                                                 |
| CI/CD               | GitHub Actions: lint, tests, build AAB, deploy backend; Play Console internal → closed → production tracks |                                                                     |
| Analytics / crashes | Firebase Crashlytics; privacy-safe product events (no amounts, no merchants)                               |                                                                     |

### 7.2 Architecture

The phone holds the real data and works offline; the server keeps an end-to-end encrypted backup it cannot read, serves parser rules and config, sends announcements and (v2) runs the assistant on totals the phone sends. SMS text never leaves the phone.

```
┌──────────── Android phone (Kotlin) ────────────┐        ┌────── AWS ap-south-1 (Mumbai) ──────┐
│ App UI · Jetpack Compose                        │  TLS   │ API · Go, REST /v1 (chi)             │
│ Money engine · Go via gomobile   ◄── same code ──┼───────►│ PostgreSQL 16 (RDS) · accounts/config│
│ Room + SQLCipher · local data                   │        │ Redis · sessions, rate limits, jobs  │
│ WorkManager · backup, reminders                 │        │ S3 · encrypted backup blobs          │
│ SMS parser · stays on device                    │        │ Assistant · LLM + engine tools       │
└───────▲──────────────────────▲──────────────────┘        └──────────┬───────────────┬───────────┘
        │ Bank SMS             │ UPI intent                          │ totals only    │
   Bank / UPI SMS       User's UPI app                            LLM API        FCM push
```

Only the server talks to the LLM, and it sends bucket totals, never SMS text.

### 7.3 Main modules (app)

| Module       | Does                                                                                                     |
|--------------|----------------------------------------------------------------------------------------------------------|
| onboarding   | login, profile, incomes, fixed costs (preset + custom), goals (preset + custom)                          |
| plan         | rules, custom split, plan versions, change plan (next month / now)                                       |
| engine       | Go money engine via gomobile                                                                             |
| tracking     | SMS parser (bank + UPI sender list, regex per bank, OTP filter), voice and manual entry, bucket matching |
| home         | safe to spend, buckets, goals, recent                                                                    |
| alerts       | near-limit, bill due, salary day, weekly summary                                                         |
| assistant    | chat UI, Pro / Buddy persona, voice in/out                                                               |
| review       | month end, rollover, share card                                                                          |
| bubble (v2)  | overlay service (SYSTEM_ALERT_WINDOW), Quick Ask                                                         |
| scanpay      | Google code scanner (no camera permission), UPI intent hand-off, SMS match (ADR-0010)                    |
| backup       | WorkManager: encrypt on the phone, upload/restore the backup blob (ADR-0001)                             |

### 7.4 Database

The phone (Room + SQLCipher) holds all money data. The server (PostgreSQL) holds only accounts, config and admin data, because the backup is end-to-end encrypted (decided Q-B).

**Phone (Room)**

| Table              | Key columns                                                                                                                                                    |
|--------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| profile            | language, persona (pro/buddy), age_band, occupation, safe_daily_floor, app_lock                                                                                |
| income_sources     | id, type, name, amount_paise, min_paise, frequency, pay_day, is_irregular                                                                                      |
| fixed_costs        | id, name, icon, is_custom, amount_paise, due_day, repeat_months, paid_from_income_id, ends_on                                                                  |
| goals              | id, name, icon, is_custom, target_paise, saved_paise, target_date (nullable), priority, status                                                                 |
| plans              | id, income_source_id (null = all), mode                                                                                                                        |
| plan_versions      | id, plan_id, rule (r50/r75/r80/jars/custom/zero), split_json (basis points or exact amounts), effective_from, created_reason (onboarding/next_month/future_month/mid_month/goal_fix) |
| cycles             | id, start_date, end_date, status (waiting_salary/active/closed), plan_version_id, income_paise                                                                 |
| buckets            | id, cycle_id, kind (spend/invest/save), name, planned_paise, used_paise                                                                                        |
| transactions       | id, cycle_id, bucket_id, amount_paise, direction, merchant, category, source (sms/voice/manual/bubble/scan), sms_ref_hash, status (pending/matched/ignored/unsorted/cancelled), occurred_at |
| goal_contributions | id, goal_id, cycle_id, amount_paise                                                                                                                            |
| sms_rules          | id, match, action (ignore / income_source_id / bucket_id), created_at                                                                                          |
| tracked_accounts   | id, bank, last4, tracked                                                                                                                                       |
| suggestions        | id, type, payload_json, status (shown/applied/dismissed)                                                                                                       |

**Server (PostgreSQL)**

| Table                  | Key columns                                                                    |
|------------------------|--------------------------------------------------------------------------------|
| users                  | id, phone_hmac, language, status, created_at, deleted_at                       |
| devices                | id, user_id, fcm_token, app_version, last_seen_at                              |
| refresh_tokens         | id, user_id, device_id, token_hash, family_id, expires_at, revoked_at          |
| backups                | user_id, version, object_key (S3), size_bytes, sha256, created_at              |
| parser_rules, app_config, feature_flags | versioned JSON, updated_by, updated_at                        |
| admins, admin_roles, audit_log (append-only), support_tickets, data_requests | see section 6B |
| assistant_usage (v2)   | user_id, day, cloud_questions                                                  |

Rules: all money in paise (BIGINT / Long); soft delete with deleted_at; plan_versions are never edited, only added; no server table holds amounts, merchants, buckets or goals.

### 7.5 API (REST, JSON, /v1)

| Endpoint                                              | Purpose                                                         |
|-------------------------------------------------------|-----------------------------------------------------------------|
| POST /auth/otp, POST /auth/verify, POST /auth/refresh | login (MSG91 behind an interface)                               |
| GET/PUT /me                                           | language, persona; DELETE /me deletes account and backup        |
| PUT /backup, GET /backup                              | upload / download the encrypted backup blob (opaque to server)  |
| GET /config                                           | parser rules, presets, defaults, feature flags (versioned)      |
| POST /devices                                         | FCM token                                                       |
| POST /data-requests                                   | DPDP export / delete request tracking                           |
| POST /assistant/ask (v2)                              | question + totals snapshot from the phone → answer, impact card |

Plan preview and goal checks run in the engine on the phone; there are no server endpoints for them.

### 7.6 AI assistant

- The LLM never calculates. It calls engine tools: get_plan_snapshot, afford_check(amount, when), goal_impact(change), propose_plan_change.

- Two personas share one system prompt; only tone differs (Pro: clear and calm; Buddy: casual, Manglish allowed).

- Guardrails: refuses stock, fund or product picks; never says a payment was made; every answer shows the numbers it used.

- Only a minimal snapshot is sent (bucket totals, goal targets and dates), computed by the engine on the phone for each request; never SMS text or merchant history. The server runs the same engine on that snapshot for tool calls.

**AI plan by version (cost-first)**

Use the cheapest layer that can answer; pay for AI only when nothing cheaper works. The engine always does the maths.

| Layer                 | What it is                                                                      | Cost                |
|-----------------------|---------------------------------------------------------------------------------|---------------------|
| L0 Intent router      | On the phone; matches common questions ("can I buy ₹X", "how much today")       | Free                |
| L1 Engine + templates | Exact numbers from the Go engine, Pro/Buddy wording from templates              | Free                |
| L2 On-device AI       | Small open model (Gemma-class) on phones with 6 GB+ RAM                         | Free                |
| L3 Cloud LLM          | Via the Go backend with engine tools; paid users and a few free questions a day | ~₹0.06 per question |

| Version       | What the assistant can do                                                                                                                                                                                              | Cost                                                  |
|---------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------|
| v1            | Afford check; today's spend; goal date; what-if ("if I wait 1 month?"); Pro/Buddy replies in English and Malayalam; voice question and spoken reply (Android, on phone); quick chips; suggestions; plan-change preview | Free                                                  |
| v1.5          | Free-form questions, more natural replies, offline — on supported phones only                                                                                                                                          | Free                                                  |
| v2            | Free-form questions on any phone; better Malayalam and Manglish; follow-up chat; streaming and Stop button                                                                                                             | ~₹0.06 per question                                   |
| v2            | Quick Ask bubble from any screen                                                                                                                                                                                       | Free via templates; paid only when cloud AI is needed |
| v2            | Bill or receipt photo reading (ML Kit text recognition on phone)                                                                                                                                                       | Free                                                  |
| v2 (optional) | Realistic premium Buddy voice                                                                                                                                                                                          | Paid voice service                                    |

Cost controls: router sends most questions to L1; daily cloud limit per user; short prompts with totals only; prompt caching; Redis cache for common answers; model switchable from the admin panel; monthly budget alert and hard limit; fall back to L1 when the AI fails or the limit is hit. Example: 10,000 users, 20% paid asking 2 cloud questions a day ≈ ₹7,000 a month in AI against ₹98,000 from 2,000 users at ₹49.

### 7.6.1 What the assistant can do, by version

Everything in v1 is free; only cloud AI for free-form chat and a premium realistic voice cost money.

**v1: free (templates + Go engine)**

| What it can do                | Example                                                          | Cost |
|-------------------------------|------------------------------------------------------------------|------|
| Afford check                  | "Can I buy a ₹1,200 shirt?" → OK / Not now, plus effect on goals | Free |
| Today's spend                 | "How much can I spend today?" → ₹675                             | Free |
| Goal date                     | "When will Manali be ready?" → Sep 2027                          | Free |
| What-if                       | "If I wait 1 month?" → new goal date                             | Free |
| Pro / Buddy reply style       | Same numbers, two tones (English + Malayalam)                    | Free |
| Voice question + spoken reply | Android speech on the phone                                      | Free |
| Quick chips                   | Wait · Buy anyway · Ask Buddy                                    | Free |
| Suggestions                   | "Food delivery was ₹2,100; halving it brings Manali back to Oct" | Free |
| Plan-change preview           | Before → after numbers when changing the rule                    | Free |

**v1.5: free (on-device AI, newer phones only)**

| What it can do       | Example                                                              | Cost            |
|----------------------|----------------------------------------------------------------------|-----------------|
| Free-form questions  | "My sister's birthday is next week, how much can I spend on a gift?" | Free (on phone) |
| More natural replies | Less template-like wording                                           | Free            |
| Works offline        | No internet needed                                                   | Free            |

**v2: paid (cloud AI)**

| What it can do                     | Example                                | Cost                                                    |
|------------------------------------|----------------------------------------|---------------------------------------------------------|
| Free-form questions on any phone   | Same as v1.5, for older phones too     | ~₹0.06 / question                                       |
| Better Malayalam and Manglish      | Natural Buddy talk in Malayalam        | ~₹0.06 / question                                       |
| Multi-step chat                    | "And if I also skip Goa?" (follow-ups) | ~₹0.06 / question                                       |
| Streaming reply + Stop button      | Words appear live                      | Part of the above                                       |
| Quick Ask bubble (from any screen) | Voice question while shopping          | Free if answered by template; paid if it needs cloud AI |
| Bill / receipt photo reading       | Photo → amount + shop → bucket         | Free (ML Kit on phone)                                  |
| Realistic Buddy voice (optional)   | Human-like voice                       | Paid (ElevenLabs-type service)                          |

**Summary**

- **Free forever:** everything in v1, on-device AI on supported phones, voice, chips and photo reading.

- **Costs money:** only cloud AI for free-form chat, and a premium realistic voice. Both are paid features or have a daily limit.

### 7.7 Security and privacy

- SMS read and parsed on device; only amount, merchant, date and a hash of the SMS are stored; OTP messages skipped.

- Encryption: SQLCipher on device; TLS 1.3 in transit (TLS 1.2 with strong AEAD ciphers on API 26–28); end-to-end encrypted backup; RDS encryption at rest; phone numbers stored as HMAC-SHA256 with a server-held key.

- Follow India's DPDP Act 2023: consent screen, data export, delete account.

- Google Play: READ_SMS / RECEIVE_SMS are restricted permissions; SMS-based money management is a listed exception but needs the Permissions Declaration Form. Check current policy before submission.

- Overlay (v2) needs "Display over other apps"; Scan & Pay uses the standard UPI intent, so the app never touches PINs or money.

### 7.8 Testing

- Engine: table-driven Go tests for every rule, rounding, custom split, mid-month re-plan and goal dates (fixtures in section 6).

- SMS parser: a corpus of anonymised bank and UPI formats per bank, plus OTP and promo messages that must be ignored.

- App: ViewModel unit tests, Compose UI tests for onboarding and change plan, Room migration tests.

- Backend: integration tests with testcontainers (Postgres, Redis); auth tests that admin routes cannot reach money data.

### 7.9 Build order

1.  Money engine + tests

2.  Onboarding with custom fixed costs and goals

3.  Rules, custom split, goal check

4.  Home, manual and voice entry, alerts

5.  SMS auto-tracking

6.  Change plan (next month and now)

7.  Assistant (Pro / Buddy)

8.  Month-end review, backup, backend hardening

9.  v2: Quick Ask bubble, Scan & Pay
