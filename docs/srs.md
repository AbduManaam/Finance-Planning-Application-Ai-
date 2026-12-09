# PayPlan — Software Requirements Specification (SRS) v2.2

2026-12-04 · Abdu Manam

> **v2.2 (2026-12-04)** merges the founder's SRS v2.1 (commercial model) into v1.1. The commercial model is now decided and changes real requirements: the app works with **no account at all** (login is needed only for backup and paid plans), there are **three plans** with a complete one-month trial, **plan packs** are a one-time purchase valid for **one year**, **Scan & Pay moves from v2 into v1** as a Plus feature, and **bill splitting is dropped**. Two additions come from the Kerala market rather than the business model: a **pay-day notification driven by the credit SMS** (FR-83 to FR-85) and **money from abroad as a named income type** (FR-80 to FR-82). Sections 1.2, 1.5, 2.2, 3, 4.1, 4.2, 4.8, 4.13, the new 4.14 and 4.15, 6.1 and 8 all changed.
>
> **Clarifications (2026-12-04):** FR-77 does not count rule choices made during onboarding (Q-N), and v1 plans all income in one combined view with one daily safe-to-spend number (Q-O), which also narrows FR-9 and FR-82. Sections 4.2, 4.5, 6.3 and 8 changed.
>
> **Numbering:** the new requirements from v2.1 are numbered **FR-80 onward**. FR-77, FR-78 and FR-79 keep the meaning they already have in this repository (rule change once a day, SMS catch-up after a restart, skippable onboarding); they are built, tested and referenced in merged pull requests, so they are never renumbered.
>
> v1.1 (2026-11-30): open decisions D-1…D-6 and review questions Q-A…Q-D decided (§8); review fixes C1–C13 and T1–T4 applied. Rounding and formulas: `docs/adr/0003-money-and-rounding.md`.

## 1. Introduction

This document states what PayPlan must do and how well it must do it, so that the founder, developers, testers and designers build and check the same product.

### 1.1 Purpose

PayPlan is an Android app for people in India that plans each income before it is spent. It pays fixed costs first, splits the rest by a chosen rule, plans goals with dates, tracks spending, and answers "Can I afford this?". This SRS is the agreed reference for building and testing v1, and for planning v1.5 and v2.

### 1.2 Scope

**In scope:** onboarding without an account, optional phone OTP or Google login (ADR-0006), fixed costs and goals (preset and custom), money-split rules, daily safe-to-spend, the home-screen widget, spend tracking (bank SMS, voice, manual), alerts, plan changes, month-end review, the AI assistant (Pro and Buddy), the Scan & Pay hand-off, cloud backup, bill and receipt storage, the three commercial plans with billing and a one-month trial, plan packs, the Quick Ask bubble (v2), and an admin panel.

**Out of scope (by decision):**

- Holding, moving or paying money. Payments happen only in the user's own UPI or bank app.

- Investment, stock, fund, tax or legal advice.

- iPhone and web versions (Android only for now).

- **Splitting bills with other people.** Dropped deliberately: it is a shared-expense product rather than a personal planner, it only works if the other people also install PayPlan, and a feature of that quality sitting in the Free plan removes the reason to subscribe.

- **A travel pack.** A trip is one date and one total, which the Free plan already handles. A pack must do something Free genuinely cannot.

### 1.3 Audience

| Reader                  | Uses this document to                                        |
|-------------------------|--------------------------------------------------------------|
| Founder / product owner | Agree what is built and in which version                     |
| Developers              | Know exactly what to build and its limits                    |
| Testers                 | Write test cases from each requirement's acceptance criteria |
| Designers               | Know every screen, state and message needed                  |

### 1.4 How to read the requirements

- Each requirement has an ID: **FR** = functional (what it does), **NFR** = non-functional (how well).

- **Priority:** Must (v1 cannot ship without it), Should (v1 if time allows), Later (v1.5 or v2).

- **Acceptance:** the check a tester runs to pass the requirement.

- The words "shall" and "must" mean required.

### 1.5 Definitions

| Term             | Meaning                                                                                     |
|------------------|---------------------------------------------------------------------------------------------|
| Fixed cost       | A payment due every period no matter what (rent, EMI, bills, or the user's own custom cost) |
| To plan          | Income minus fixed costs: the amount the rule splits                                        |
| Rule             | A way to split "to plan" into buckets (e.g. 75·15·10 = Spend, Invest, Save)                 |
| Bucket           | A part of the split with its own limit (Spend, Invest, Save, a Jar, a Zero-based job)       |
| Bucket kind      | spend, invest or save. Only invest and save kinds count toward goals (D-3, config flag)     |
| Cycle            | The plan month: from the user's pay day to the day before the next pay day                  |
| Safe to spend    | Spend left ÷ days left in the cycle                                                         |
| Goal             | A target amount, with or without a target date                                              |
| Irregular income | Income with no fixed date or amount (freelance, gig); planned on a minimum                  |
| Engine           | The app's own calculation code; all numbers come from it                                    |
| Pro / Buddy      | The assistant's two reply styles: clear and calm, or casual and friendly                    |
| v1 / v1.5 / v2   | Planned release versions (section 3)                                                        |
| Free             | The no-cost plan: the complete planner, limited to 1 goal + emergency fund, 2 months of history, no backup, no scan and pay, no bill storage |
| Plan pack        | A one-time purchase (₹49–99) that plans one big event or answers one big decision; active 365 days, read-only after |
| PayPlan Plus     | The subscription (₹59/month or ₹499/year): every Free feature with no limits, every pack, backup, scan and pay, bill storage, insights |
| Trial            | The first 30 days after install: every Plus feature and every pack, free, except cloud AI |
| Entitlement      | The server's record of what a user has paid for; the phone's own claim is never trusted alone |

### 1.6 References

- PayPlan — Final App Spec (v1.0): full product and engineering details.

- Walkthrough videos v1 and v2: screen-by-screen demo of the user journey.

- India's Digital Personal Data Protection Act, 2023 (DPDP Act).

- Google Play policy: SMS and Call Log permissions; foreground services.

## 2. Overall description

PayPlan is a new, standalone Android app with a small backend. It plans and records money; it never holds, moves or pays it.

### 2.1 Product perspective

```
 User ──────────────┐
                    ▼
 Bank / UPI SMS ──► PayPlan Android app ◄──TLS──► Backend (Go API) ◄── Admin panel (web)
 (read on phone)    (plans, tracks,                     │
                     engine on phone)                   ├──► OTP gateway
 User's UPI app ◄──►    ▲                               ├──► Push (FCM)
 (v2; UPI intent,                                       └──► AI model (v2)
  PIN stays there)
 Money never moves through the app. Admins see totals only, never a user's money data.
```

The phone holds the user's data and runs all calculations, so the app works offline. The backend handles login, an **end-to-end encrypted backup** (encrypted on the phone; the server stores a blob it cannot read), parser rules and app config, announcements, the admin panel and (in v2) the cloud assistant. Money alerts (near-limit, salary day, bill due, weekly summary) are computed and shown on the phone.

### 2.2 User classes

| User                          | Description                                           | Needs most                                      |
|-------------------------------|-------------------------------------------------------|-------------------------------------------------|
| Salaried first-jobbers (main) | Age 21–30, fixed monthly salary, first EMIs and goals | Simple split, safe-to-spend, goal dates         |
| Freelancers and gig workers   | Irregular income                                      | Planning on a minimum; split when money arrives |
| Families                      | Several fixed costs, school fees, family support      | Custom fixed costs, emergency fund              |
| Students                      | Pocket money or part-time income                      | Small budgets, simple rules                     |
| Retired users                 | Pension, care costs                                   | Big text, Malayalam, voice                      |
| Admins (internal)             | Support, content and super admin                      | Manage system without seeing user money data    |

Commercially the same people fall into four groups, and the difference matters because only three of them cost anything to serve:

| Group           | What they have                                        | Cost to serve, per user per month |
|-----------------|-------------------------------------------------------|-----------------------------------|
| Free user       | The planner, limited (FR-92). No account needed       | ₹0.00 — nothing leaves the phone  |
| Trial user      | Every Plus feature for 30 days, except cloud AI       | ₹0.33, once                       |
| Pack buyer      | Free, plus one event pack for 365 days                | ₹0.03 + ₹0.30 once                |
| Plus subscriber | Everything                                            | ₹0.18 (₹9.18 once cloud AI is live) |

### 2.3 Operating environment

- Android 8.0 (API 26) and newer, including low-end phones with 3 GB RAM.

- Works offline; needs internet only for login, backup, push alerts and cloud AI.

- Backend hosted in India (AWS Mumbai region).

### 2.4 Constraints

- The app shall never hold, move or pay money, and shall not give investment, tax or legal advice.

- Reading SMS needs Google Play approval (use case: SMS-based money management) and must stay optional.

- Personal data handling follows India's DPDP Act 2023.

- v1 must run with no paid AI service.

### 2.5 Assumptions and dependencies

- Most Indian banks send a transaction SMS for each debit and credit.

- Users pay through their own UPI or bank apps.

- Android's built-in speech recognition and text-to-speech support English and Malayalam on target phones.

- An OTP SMS provider (MSG91, data stays in India) and, for v2, an AI model provider are available.

## 3. Release scope

v1 is a complete money planner **and the full commercial product**: the three plans, the one-month trial, packs and billing all ship in v1, because an app with no way to pay cannot be tested against its own business model. v1.5 adds free on-device AI; v2 adds the paid cloud assistant, the Quick Ask bubble and receipt auto-fill.

| Area                                                      | v1       | v1.5 | v2       |
|-----------------------------------------------------------|----------|------|----------|
| Onboarding and app lock, **usable with no account**       | ✓        |      |          |
| OTP login — only for backup and paid plans                | ✓        |      |          |
| Fixed costs and goals (preset + custom)                   | ✓        |      |          |
| Rules, custom split, goal-date check                      | ✓        |      |          |
| Home, safe to spend, home-screen widget, alerts           | ✓        |      |          |
| Tracking: manual, voice, bank SMS                         | ✓        |      |          |
| Bank statement upload (PDF/CSV)                           |          | ✓    |          |
| Change plan (now / future month)                          | ✓        |      |          |
| Month-end review, share card                              | ✓        |      |          |
| Assistant: engine + templates (fixed questions)           | ✓        |      |          |
| **Three plans, 30-day trial, Google Play Billing**        | ✓        |      |          |
| **Plan packs (Wedding first), 365-day validity**          | ✓        |      |          |
| **Cloud backup and restore — Plus**                       | ✓        |      |          |
| **Scan & Pay hand-off to UPI app — Plus** (moved from v2) | ✓        |      |          |
| **Bill and receipt storage and search — packs, Plus**     | ✓        |      |          |
| **Insights, subscription detector, forecasting — Plus**   | ✓        |      |          |
| Assistant: on-device AI (free-form, supported phones)     |          | ✓    |          |
| Assistant: cloud AI (free-form, any phone, Plus only)     |          |      | ✓        |
| Quick Ask floating bubble                                 |          |      | ✓        |
| Receipt OCR auto-fill (amount and shop from a photo)      |          |      | ✓        |
| Admin panel                                               | ✓ (core) |      | ✓ (full) |

## 4. Functional requirements

Each requirement below is one testable behaviour. All money values are stored as whole paise; all screens show rupees.

### 4.1 Account, login and security

| ID   | Requirement                                                                                                   | Priority | Acceptance                                                                     |
|------|---------------------------------------------------------------------------------------------------------------|----------|--------------------------------------------------------------------------------|
| FR-1 | The app shall be fully usable **without any account**. Sign-up and login with either a mobile number and a one-time password (OTP) sent by SMS, or Google (ADR-0006), shall be required **only** to turn on cloud backup, restore on a new phone, or use a paid plan. | Must     | A new user completes onboarding and uses the planner with no login; a valid OTP logs in; a wrong OTP shows an error; 5 wrong tries lock for 15 min |
| FR-2 | The app shall auto-fill the OTP from the SMS when possible.                                                   | Should   | OTP fills without typing on a supported phone                                  |
| FR-3 | The app shall offer an app lock using the phone's fingerprint/face unlock with a PIN fallback.                | Must     | With lock on, reopening the app asks for unlock; turning it off needs unlock   |
| FR-4 | The app shall support English and Malayalam, chosen at first open and changeable later.                       | Must     | Every screen shows in the chosen language                                      |
| FR-5 | The user shall be able to export their data (CSV/PDF) and delete their account.                               | Must     | Export file contains all records; delete removes phone data, the server account and the encrypted backup |

### 4.2 Onboarding and income

| ID   | Requirement                                                                                                                 | Priority | Acceptance                                                      |
|------|-----------------------------------------------------------------------------------------------------------------------------|----------|-----------------------------------------------------------------|
| FR-6 | Onboarding shall ask age band and occupation (student, first job, salaried, freelancer, family, retired, etc.).             | Must     | Values saved; used only to suggest a rule                       |
| FR-7 | The user shall add one or more income sources with type, amount, frequency and pay day (1–31).                              | Must     | Salary ₹45,000 on the 7th saves and starts cycles on the 7th    |
| FR-8 | For irregular income, the app shall ask an estimate and a minimum; the minimum defaults to ₹500 and may be ₹0.              | Must     | With minimum ₹0, nothing is planned from it until money arrives |
| FR-9 | The user shall say which income pays fixed costs (salary suggested). All income is planned **together, in one combined view with one daily safe-to-spend number** (Q-O, decided 2026-12-04); salary and irregular income keep separate engine treatment. One plan per income source is a Plus feature after v1. | Must     | Choice of paying income saved and shown in the plan summary; one daily number on Home however many incomes exist |
| FR-80 | The income types offered shall include **money from abroad** (family or own earnings sent from outside India), named explicitly in both English and Malayalam. | Must | "Money from abroad" / "വിദേശത്തുനിന്നുള്ള പണം" appears in the income type list |
| FR-81 | Money from abroad shall be planned as irregular income (FR-8) by default, with its own estimate and minimum, and shall not be assumed to arrive on a fixed date. | Must | Nothing is planned from it until money actually arrives, unless the user sets a minimum |
| FR-82 | Where a household receives both a local salary and money from abroad, both shall be planned in the one combined view under FR-9, the salary driving the regular budget and the money from abroad treated as irregular income (FR-8). Planning each source under its own plan is Plus after v1. | Must | Two sources, one combined plan, one daily safe-to-spend; nothing planned from the money from abroad above its minimum until it arrives |
| FR-79 | Optional onboarding steps (age band and occupation, goals) may be skipped; skipped steps appear in a "Finish setup" list on Home until done. Fixed costs cannot be skipped but accept "I have no fixed costs". | Must | Skipping goals reaches Home with "Add a goal" in Finish setup; "I have no fixed costs" plans the whole income with no warning |

### 4.3 Fixed costs

| ID    | Requirement                                                                                                                                                 | Priority | Acceptance                                                 |
|-------|-------------------------------------------------------------------------------------------------------------------------------------------------------------|----------|------------------------------------------------------------|
| FR-10 | The app shall offer preset fixed costs (Rent, EMI, Bills, Insurance, Phone & internet, School fees, Family support).                                        | Must     | Tapping a preset adds a row to fill                        |
| FR-11 | The user shall add a custom fixed cost with name, amount, due day, repeat (monthly / every 2, 3 or 6 months / yearly), paying income and optional end date. | Must     | "Gym ₹1,500, due 20th, monthly" saves and counts in totals |
| FR-12 | Non-monthly costs shall be set aside monthly as amount ÷ months between payments.                                                                           | Must     | ₹12,000 yearly shows ₹1,000 a month                        |
| FR-13 | A cost with an end date shall stop on that date and the app shall ask where the freed money goes.                                                           | Should   | After the last EMI, a prompt appears                       |

### 4.4 Goals

| ID    | Requirement                                                                                                                                                                                                | Priority | Acceptance                                                      |
|-------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------|-----------------------------------------------------------------|
| FR-14 | The app shall offer preset goals and a custom goal with name, target, amount already saved, optional target date and priority.                                                                             | Must     | "Manali trip ₹40,000" saves with or without a date              |
| FR-15 | The app shall suggest an emergency fund of 3 × monthly fixed costs as the first goal; the user may edit or remove it.                                                                                      | Must     | Fixed ₹18,000 suggests ₹54,000                                  |
| FR-16 | With no target date, the app shall calculate a ready-by month by month-by-month simulation, filling goals in priority order.                                                                               | Must     | Fixture: ₹8,750/month → emergency May 2027, Manali Sep 2027     |
| FR-17 | With a target date, the app shall check it and, if missed, suggest in order: a standard rule that reaches it, a custom split that moves only the gap from Spend to Save, or a later date / smaller target. | Must     | Manali by Jun 2027 shows custom 58·15·27 (₹519/day) or Sep 2027 |
| FR-18 | The app shall not suggest a split that leaves daily spend below a floor (default ₹200/day, user-editable).                                                                                                 | Must     | A suggestion under the floor is replaced by a later-date option |

### 4.5 Rules and the split

| ID    | Requirement                                                                                                                  | Priority | Acceptance                                                               |
|-------|------------------------------------------------------------------------------------------------------------------------------|----------|--------------------------------------------------------------------------|
| FR-19 | The app shall offer rules: 50·30·20, 75·15·10, 80·20, 6 Jars, Custom (presets 70·15·15, 60·20·20) and Zero-based (advanced). | Must     | All six appear with a short explanation, who it suits, and the trade-off |
| FR-20 | Each rule screen shall show the user's own amounts per month, week and day, and the goal dates it gives.                     | Must     | 75·15·10 on ₹27,000 shows ₹20,250 / ₹4,050 / ₹2,700 and ₹675/day         |
| FR-21 | The app shall recommend one rule from the user's profile without locking the others: irregular income → Zero-based; first job / salaried / other → 75·15·10; student / retired → 80·20; family → 50·30·20 (confirmed 2026-11-30). | Must     | Recommended badge shown; any rule can be chosen                          |
| FR-22 | Custom shall only save when parts total 100%.                                                                                | Must     | 105% shows an error and a fix suggestion                                 |
| FR-23 | Zero-based shall let the user give every rupee a named job until ₹0 is left.                                                 | Must     | Save enabled only at ₹0 left                                             |
| FR-24 | The split shall pay fixed costs first, floor each bucket to the rupee and put leftover rupees into Save.                     | Must     | Engine fixtures pass with no rupee lost                                  |
| FR-77 | The rule or its percentages may change at most once a day; fixed costs and goals may change any time. The limit starts only once onboarding has committed the plan: choosing and re-choosing a rule **during** onboarding is not a change (Q-N, decided 2026-12-04). | Should   | A second rule change on the same day is blocked with a message; a user who re-chose the rule three times in onboarding may still make one change the day the plan is activated |

**Bucket kinds per rule** (decided Q-A). Only invest and save kinds count toward goals.

| Rule                                   | Buckets (kind)                                                                                                   |
|----------------------------------------|------------------------------------------------------------------------------------------------------------------|
| 75·15·10, 70·15·15, 60·20·20, Custom   | Spend (spend) · Invest (invest) · Save (save)                                                                    |
| 50·30·20                               | Needs (spend) · Wants (spend) · Savings (save)                                                                   |
| 80·20                                  | Spend (spend) · Save (save)                                                                                      |
| 6 Jars 55·10·10·10·10·5                | Necessities (spend) · Play (spend) · Education (spend) · Long-term savings (save) · Financial freedom (invest) · Give (spend) |
| Zero-based                             | Each job is given a kind by the user (spend or save)                                                             |

On Arjun's ₹27,000 (plus ₹2,000 freelance to savings), standard rules save per month: 50·30·20, 80·20 and 6 Jars ₹7,400; 75·15·10 ₹8,750; 70·15·15 ₹10,100; 60·20·20 ₹12,800. The best standard rule (60·20·20) is short of the ₹13,430 needed for Manali by Jun 2027, so FR-17 offers the custom split.

### 4.6 Spend tracking

| ID    | Requirement                                                                                                                                                                                        | Priority | Acceptance                                                                                       |
|-------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------|--------------------------------------------------------------------------------------------------|
| FR-25 | The user shall add a spend manually (amount, bucket, category, note).                                                                                                                              | Must     | Saved spend reduces the bucket and safe-to-spend at once                                         |
| FR-26 | The user shall add a spend by voice ("Spent 200 on tea"); the app shall show the parsed amount, item, bucket and cash/UPI for confirmation.                                                        | Must     | Parsed card shown; nothing saved until Save                                                      |
| FR-27 | With the user's permission, the app shall read new bank and UPI SMS on the phone and create a pending transaction. SMS permission shall be optional.                                               | Must     | A debit SMS creates a "which bucket?" notification; with permission off, all other features work |
| FR-28 | The SMS reader shall accept only known bank/UPI sender IDs and shall skip OTP and promotional messages.                                                                                            | Must     | OTP and promo test messages are never stored                                                     |
| FR-29 | Only amount, merchant/person, date, account last 4 digits and an SMS hash shall be stored; SMS text shall never leave the phone.                                                                   | Must     | Network logs show no SMS text                                                                    |
| FR-30 | A credit SMS shall never enter the plan without the user's choice: an income source, "Not part of my plan", or "Ask me later".                                                                     | Must     | An unknown ₹8,000 credit waits for a choice                                                      |
| FR-31 | A debit shall offer "Don't track"; transfers between the user's own accounts shall be ignored automatically; refunds return to the original bucket; failed or reversed payments cancel the record (status cancelled). | Must     | Test SMS set gives the expected result for each case                                             |
| FR-32 | The user shall set "Always ignore" for a sender or person and choose which bank accounts are tracked.                                                                                              | Must     | Ignored sender creates no further prompts                                                        |
| FR-33 | Unsorted items shall wait in a list with a weekly reminder.                                                                                                                                        | Should   | Items appear in Unsorted; reminder fires weekly                                                  |
| FR-34 | The same spend from SMS and voice within ±2 hours and the same amount shall merge.                                                                                                                 | Should   | Duplicate test merges to one record                                                              |
| FR-35 | ATM withdrawals shall move to a cash wallet, not count as spent; credit card spends count on the swipe date.                                                                                       | Should   | No double counting in tests                                                                      |
| FR-78 | SMS received after a phone restart and before the first unlock shall be captured after the first unlock by reading the SMS inbox (catch-up), deduplicated by SMS hash. Nothing is stored before the first unlock. | Must     | Reboot test: SMS sent before first unlock appear once after unlock |

### 4.7 Cycle and salary day

| ID    | Requirement                                                                                                                                                        | Priority | Acceptance                                     |
|-------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------|------------------------------------------------|
| FR-36 | The cycle shall run from the user's pay day to the day before the next pay day.                                                                                    | Must     | Salary on the 7th → cycle 7 Dec – 6 Jan        |
| FR-37 | A new cycle shall start only when the salary is seen (SMS) or confirmed by the user; if late, the app shows "Salary not seen yet" and keeps the old cycle running. | Must     | No split happens before salary                 |
| FR-38 | A salary-like credit up to 5 days early shall prompt "Is this your salary? Start the new month?"                                                                   | Should   | Early credit prompts once                      |
| FR-39 | If salary is lower or higher than expected, the app shall re-split on the real amount (fixed costs first) and ask how to use bonuses.                              | Should   | ₹38,000 instead of ₹45,000 re-splits correctly |
| FR-40 | If income is less than fixed costs, the app shall warn and offer to cut a cost or use savings.                                                                     | Must     | Warning appears; no negative split             |

### 4.8 Home and alerts

| ID    | Requirement                                                                                                                 | Priority | Acceptance                                          |
|-------|-----------------------------------------------------------------------------------------------------------------------------|----------|-----------------------------------------------------|
| FR-41 | Home shall show safe to spend today, each bucket's left/used, goals with ready-by dates, freelance plan, and recent spends. | Must     | Values match engine fixtures                        |
| FR-42 | The app shall alert when a bucket reaches 80% and 100% used.                                                                | Must     | Spend at 80% sends one alert                        |
| FR-43 | The app shall send salary-day, bill-due and weekly-summary alerts.                                                          | Must     | Each fires on its trigger                           |
| FR-44 | The user shall choose which alerts to receive and set quiet hours.                                                          | Must     | Disabled alerts never fire; none during quiet hours |
| FR-83 | When a **credit** matching a known income source is detected in a bank SMS, the app shall notify the user within one minute with the amount and a single action that opens the plan flow for that income. | Must | A ₹45,000 salary credit SMS produces "₹45,000 received — plan it?" and the tap opens the split screen with the amount filled |
| FR-84 | FR-83 shall fire from the SMS itself, not from the calendar date, so that early, late or part-paid income is still caught. On the pay day, if no credit has been detected by 20:00 local time, the app shall send a quieter reminder instead. | Must | Salary paid on the 5th instead of the 7th still notifies on the 5th; no credit by the 7th at 20:00 sends the reminder |
| FR-85 | FR-83 and FR-84 shall run entirely on the phone and shall send no push notification from the server. | Must | Works in airplane mode after the SMS arrives; no network call in the trace |

### 4.9 Changing the plan

| ID    | Requirement                                                                                                       | Priority | Acceptance                                                               |
|-------|-------------------------------------------------------------------------------------------------------------------|----------|--------------------------------------------------------------------------|
| FR-45 | The user shall change the plan (rule, percentages, incomes, fixed costs, goals) from the Plan screen at any time. | Must     | Change plan button always available                                      |
| FR-46 | The user shall choose when the change starts: right now, next month, or a picked month up to 12 months ahead.     | Must     | All three options work                                                   |
| FR-47 | Before saving, the app shall show before → after: spend left, daily spend, extra saved, and each goal's date.     | Must     | Preview always shown; nothing changes without Apply                      |
| FR-48 | A change "right now" shall keep money already spent and apply the new rule only to the remaining amount and days: each bucket moves by (new % − old %) × to plan × days left ÷ days in cycle, floored to the rupee (ADR-0003). | Must     | 10 Dec to 70·15·15: ₹958 to Save; ₹622 → ₹579/day; Manali Nov → Oct 2027 |
| FR-49 | A future change shall show as Scheduled with Edit and Cancel until it starts.                                     | Must     | Scheduled card visible; cancel restores the current plan                 |
| FR-50 | Every change shall create a new plan version; old versions are kept for history.                                  | Must     | History lists versions with dates                                        |

### 4.10 Month end

| ID    | Requirement                                                                                                              | Priority | Acceptance                                   |
|-------|--------------------------------------------------------------------------------------------------------------------------|----------|----------------------------------------------|
| FR-51 | At cycle end the app shall show a review: saved vs plan, top spending categories, goal-date changes, and one suggestion. | Must     | Review notification opens the summary        |
| FR-52 | Unspent Spend shall roll to Save by default (or to next month's Spend if the user chooses).                              | Must     | ₹310 unspent moves to Save                   |
| FR-53 | The user shall share a summary card with amounts hidden.                                                                 | Should   | Share card shows % of plan, no rupee amounts |

### 4.11 AI assistant

| ID    | Requirement                                                                                                                      | Priority     | Acceptance                                                                  |
|-------|----------------------------------------------------------------------------------------------------------------------------------|--------------|-----------------------------------------------------------------------------|
| FR-54 | The assistant shall answer "Can I afford ₹X?" with a verdict (OK / Not now / Tight), the effect on Spend and goals, and options. Not now: price is more than Spend left. Tight: daily spend after the purchase falls below the floor (FR-18). OK: otherwise (FR-65: ₹514 → ₹342/day is OK). | Must         | ₹18,000 phone on 22 Nov → Not now; phone fund option; Manali Sep → Nov 2027 |
| FR-55 | All numbers in any answer shall come from the engine; the AI shall never calculate.                                              | Must         | Answers match engine output in the test set                                 |
| FR-56 | The user shall choose Pro (clear, calm) or Buddy (casual, Manglish allowed) style.                                               | Must         | Same numbers, different wording                                             |
| FR-57 | v1 shall answer fixed questions (afford check, today's spend, goal date, what-if) with engine + templates, at no AI cost.        | Must         | Works offline; no external AI call                                          |
| FR-58 | Answers shall offer quick chips (e.g. Wait, Buy anyway, Ask Buddy).                                                              | Must         | Tapping a chip acts or asks the next question                               |
| FR-59 | The assistant shall accept voice input and speak replies using the phone's built-in speech.                                      | Must         | Voice works without sending audio to a server                               |
| FR-60 | The assistant shall refuse off-topic requests and any investment, tax or legal advice, politely.                                 | Must         | Refusal test set passes                                                     |
| FR-61 | On supported phones, free-form questions shall be answered by an on-device model.                                                | Later (v1.5) | Works offline on a supported phone                                          |
| FR-62 | Free-form questions on any phone shall use a cloud model through the backend, with streaming, a Stop button and a monthly limit: **PayPlan Plus only, 100 questions a month** (FR-99), excluded from the free trial (FR-88, D-2). The phone sends engine totals with each request. | Later (v2)   | Limit reached → template answer + upgrade message                           |
| FR-63 | If the AI fails or times out, the assistant shall fall back to the engine/template answer.                                       | Must         | Simulated failure still returns an answer                                   |

### 4.12 Quick Ask bubble (v2)

| ID    | Requirement                                                                                                   | Priority   | Acceptance                                                                         |
|-------|---------------------------------------------------------------------------------------------------------------|------------|------------------------------------------------------------------------------------|
| FR-64 | The user may turn on a floating bubble that stays on screen after the app is closed; it is off by default.    | Later (v2) | Bubble appears only after the user enables it and grants "Display over other apps" |
| FR-65 | Tapping the bubble shall listen to a question, check the plan and reply on screen and by voice.               | Later (v2) | "Will this ₹1,200 shirt hurt my plan?" → OK, ₹342/day after                        |
| FR-66 | After an OK answer, the user may add the spend to a bucket in one tap; it is matched later with the bank SMS. | Later (v2) | Spend ₹3,600 → ₹2,400; SMS later marks it matched                                  |
| FR-67 | The bubble can be hidden by dragging to × and turned off in Settings.                                         | Later (v2) | Hidden bubble stays hidden until re-enabled                                        |

### 4.13 Scan & Pay hand-off (v1 — PayPlan Plus only)

| ID    | Requirement                                                                                                            | Priority   | Acceptance                                    |
|-------|------------------------------------------------------------------------------------------------------------------------|------------|-----------------------------------------------|
| FR-68 | A **Plus subscriber or trial user** may scan a UPI QR, type the amount, pick a bucket and see a budget check before paying. On Free this shall show an upgrade prompt instead. | Must | Fresh Mart ₹540 → Spend ₹2,400 → ₹1,860 shown; a Free user sees the upgrade prompt |
| FR-69 | "Pay with UPI app" shall open the user's own UPI app through the standard UPI intent; the app shall never see the PIN. | Must | Payment completes only in the UPI app, verified on real phones with GPay, PhonePe and Paytm |
| FR-70 | The payment shall be confirmed by matching the bank SMS.                                                               | Must | Pending record becomes Matched on SMS         |
| FR-71 | The user may photograph a bill or receipt; the app reads amount and shop on the phone and suggests a bucket.           | Later (v2) | Clear receipt photo fills amount and shop. Storing and searching bills is v1 (FR-106, FR-110); only auto-fill is v2 |

### 4.14 Plans, trial, entitlement and billing

| ID    | Requirement | Priority | Acceptance |
|-------|-------------|----------|------------|
| FR-86 | The app shall support three plans — Free, Plan pack and PayPlan Plus — and shall show the active plan, and its expiry where one applies, in Settings. | Must | Settings names the plan and the expiry date for a pack |
| FR-87 | Every new install shall receive PayPlan Plus free for 30 days, with no payment method and no card required. | Must | A fresh install has Plus features on day 1 and still on day 30 |
| FR-88 | The trial shall include **every** Plus feature and **every** pack, with one exception: the cloud AI assistant (FR-62) is excluded. | Must | Backup, scan and pay, bill storage, all packs work; cloud AI shows an upgrade message |
| FR-89 | The trial shall be bound to the Google Play account, not to the app install. Reinstalling shall not grant a second trial. | Must | Uninstall and reinstall on the same account leaves the plan and remaining days unchanged |
| FR-90 | On day 28 the app shall show the user their own month — amount tracked, number of payments, bills stored, backups taken — and then name exactly what Free loses. | Must | Screen lists the user's real figures, then the named losses, not a generic feature list |
| FR-91 | When the trial ends with no purchase the account shall move to Free **without deleting anything**. Data beyond the Free limits becomes read-only. | Must | Month 3 of history is visible and exportable but not editable; no record is removed |
| FR-92 | The Free plan shall **not** include scan and pay, cloud backup, bill and receipt storage, more than one goal besides the emergency fund, or more than two months of editable history. | Must | Each is either absent or shows an upgrade prompt on Free |
| FR-93 | A plan pack shall be a one-time purchase, priced ₹49–99, active for **365 days** from the moment of purchase. | Must | Purchase date + 365 is shown as the expiry on the pack screen |
| FR-94 | When a pack expires it shall become **read-only**: every number stays visible, the PDF stays exportable and stored bills stay downloadable; adding and editing are blocked. | Must | Day 366 — open, read and export succeed; "add payment" is blocked and offers a renewal |
| FR-95 | The user may extend an expiring or expired pack by a further 365 days with a one-time purchase. | Should | Extension moves the expiry forward 365 days from the previous expiry |
| FR-96 | PayPlan Plus shall be sold at ₹59/month or ₹499/year through Google Play Billing, and shall include every pack with no expiry while the subscription is active. | Must | Both products purchasable; a Plus subscriber's packs show no expiry date |
| FR-97 | Every entitlement shall be verified server-side against the Google Play Developer API. The phone's own claim shall never be trusted on its own. | Must | A locally tampered entitlement is rejected by the backend |
| FR-98 | Entitlements shall stay valid offline for up to 14 days from the last successful check, then fall back to Free with a clear, non-accusing message. | Must | Airplane mode on day 13 keeps Plus; day 15 explains why and how to restore |
| FR-99 | Cloud AI shall be limited to 100 questions per subscriber per month, counted **server-side**, with a global monthly spend ceiling that disables the feature rather than exceeding it. | Must (v2) | Question 101 returns a template answer; reaching the ceiling disables cloud AI for everyone |
| FR-100 | A purchase shall restore on any phone the user signs in to, and the restore path shall be reachable without contacting support. | Must | Sign in on a new phone restores the plan within one minute |
| FR-101 | The app shall never make a payment, hold money, or store a card. All purchases happen inside Google Play. | Must | No card field exists anywhere in the app |

### 4.15 Plan packs

A pack plans one big **event** — with one exception: the loan / EMI payoff simulator is a **decision tool**, not an event, and has no vendors, contributions or checklist.

| ID     | Requirement | Priority | Acceptance |
|--------|-------------|----------|------------|
| FR-102 | A pack shall split an event budget into six or more parts, each with its own amount and due date. These parts shall **not** count toward the Free goal limit (FR-92). | Must | A Free user with a Wedding pack still has their own goal plus the emergency fund |
| FR-103 | The pack shall compute the monthly amount needed so each part is funded by **its own** date, rather than all parts by the final date. | Must | A venue advance due in month 3 is funded by month 3 |
| FR-104 | The pack shall keep a vendor list with the advance paid and the balance due per vendor, and a running total still owed. | Must | Adding a ₹20,000 advance to a ₹60,000 vendor leaves ₹40,000 due and updates the total |
| FR-105 | The pack shall record contributions from other people, and reduce the user's own monthly target as contributions arrive. | Must | A ₹25,000 contribution lowers the monthly target on the next recalculation |
| FR-106 | The user may photograph a bill or receipt and attach it to a specific payment within the pack. Photos shall be compressed on the phone before any upload. | Must | Attached photo opens from that payment; stored file is under 200 KB |
| FR-107 | A what-if shall show the new monthly amount when the event date or any part's budget changes, **before** the change is applied. | Must | Moving the date three months later shows the new amount with an explicit Apply step |
| FR-108 | The pack shall provide a month-by-month checklist with a reminder before each milestone. | Must | A reminder fires ahead of each checklist date |
| FR-109 | The user may export and share the whole pack plan as a PDF. | Must | PDF contains parts, timeline, vendors, contributions and totals |
| FR-110 | The pack and its bills shall be backed up for pack buyers. Backup of **all other** data shall remain a Plus feature. | Must | A pack buyer's wedding data restores on a new phone; their daily history does not |
| FR-111 | When a detected payment could belong to an active pack, the app shall ask the user whether it belongs to the pack or the normal plan **before** applying it. | Must | A ₹20,000 debit while a Wedding pack is active prompts the choice and applies only after it |

### 4.16 Admin panel

| ID    | Requirement                                                                                                                                       | Priority | Acceptance                                     |
|-------|---------------------------------------------------------------------------------------------------------------------------------------------------|----------|------------------------------------------------|
| FR-72 | Admins shall never see any user's money data (amounts, merchants, buckets, goals).                                                                | Must     | No admin API returns per-user financial data   |
| FR-73 | Admins shall see totals (signups, active users, retention, rule popularity from privacy-safe events with no amounts) and manage accounts (search, block, force logout, delete on request). | Must     | Each action works and is logged                |
| FR-74 | Admins shall update SMS parser rules, presets, defaults, assistant prompts and feature flags without an app release.                              | Must     | A new bank format reaches apps within 24 h     |
| FR-75 | Admins shall handle support tickets and data export/deletion requests with proof of completion.                                                   | Must     | Request status tracked to Done                 |
| FR-76 | Every admin action shall be written to an append-only audit log; roles are Super admin, Support and Content; login uses 2FA.                      | Must     | Unauthorised role gets 403; all actions logged |

## 5. Non-functional requirements

These set how fast, safe and reliable the app must be; each has a number a tester can measure.

| ID     | Area            | Requirement                                             | Target / acceptance                                                                      |
|--------|-----------------|---------------------------------------------------------|------------------------------------------------------------------------------------------|
| NFR-1  | Performance     | App opens to Home quickly on a low-end phone (3 GB RAM) | Cold start under 2 s                                                                     |
| NFR-2  | Performance     | Safe-to-spend updates after an SMS or entry             | Under 1 s                                                                                |
| NFR-3  | Performance     | Template assistant answer                               | Under 1 s; cloud AI first words under 3 s                                                |
| NFR-4  | Size            | Install size                                            | Under 30 MB (on-device AI model downloaded only on request)                              |
| NFR-5  | Accuracy        | Money engine results                                    | 100% match on all engine fixtures; integer paise only                                    |
| NFR-6  | Accuracy        | SMS parsing on the test set                             | ≥ 98% correct for supported banks; unknown formats go to Unsorted                        |
| NFR-7  | Offline         | Core features without internet                          | Home, entries, plan, templates all work offline; sync when online                        |
| NFR-8  | Security        | Data on the phone                                       | Encrypted database; keys in Android Keystore. The key works while the phone is locked (background SMS capture, FR-27) but not before the first unlock after a restart (FR-78); decided 2026-12-01, ADR-0005                                             |
| NFR-9  | Security        | Data in transit and at rest                             | TLS 1.3 (API 26–28: TLS 1.2 with strong AEAD ciphers only); server database encrypted; backups end-to-end encrypted; phone numbers stored as HMAC-SHA256 with a server-held key |
| NFR-10 | Security        | Sessions                                                | Access token 15 min, refresh token rotated; admin 2FA, 30-min admin sessions             |
| NFR-11 | Privacy         | SMS handling                                            | Read on phone only; OTPs skipped; SMS text never uploaded                                |
| NFR-12 | Privacy         | AI requests                                             | Only bucket totals and goal dates, computed on the phone per request; never SMS text or merchant history |
| NFR-13 | Privacy / legal | DPDP Act 2023                                           | Consent screen, data export, account delete within 30 days                               |
| NFR-14 | Reliability     | Backend availability                                    | 99.5% monthly                                                                            |
| NFR-15 | Reliability     | Backups                                                 | Daily database backup; restore tested monthly; recovery within 4 h                       |
| NFR-16 | Reliability     | Background work                                         | SMS capture and alerts survive app close and phone restart on top 5 Indian phone brands  |
| NFR-17 | Usability       | First plan                                              | New user reaches a ready plan in under 3 minutes                                         |
| NFR-18 | Usability       | Languages and accessibility                             | English + Malayalam (i18n ready; Hindi after launch, D-6); scalable text; screen-reader labels; colour never the only signal |
| NFR-19 | Compatibility   | Android versions                                        | Android 8.0 (API 26) and newer                                                           |
| NFR-20 | Cost            | AI spend                                                | Monthly AI budget alert and hard limit; v1 needs no paid AI                              |
| NFR-21 | Maintainability | Updates                                                 | Forced update for critical money-calculation fixes; parser rules updated from the server |
| NFR-22 | Observability   | Monitoring                                              | Alerts on server errors, slow APIs, sync failures and SMS parse-failure rate             |

## 6. External interfaces and data

The app talks to six outside systems; all stored money data belongs to the user and stays on the phone unless backup is on.

### 6.1 External interfaces

| Interface                               | Direction          | Used for                      | Notes                                                             |
|-----------------------------------------|--------------------|-------------------------------|-------------------------------------------------------------------|
| Bank / UPI SMS                          | In (phone only)    | Auto-tracking                 | Optional permission; Play declaration: SMS-based money management |
| User's UPI app                          | Out (UPI intent)   | Scan & Pay hand-off (v2)      | App never sees the PIN or moves money                             |
| OTP SMS gateway                         | Out                | Login codes                   | MSG91 (D-4), behind an interface; fake provider in development    |
| Push service (Firebase Cloud Messaging) | Out                | Announcements, config refresh | Money alerts are computed on the phone and work without it        |
| AI model provider                       | Out (backend only) | Cloud assistant (v2)          | Chosen later (D-4); interface + fake now; API key held on server  |
| Google Play Billing                     | Out                | Purchases and subscriptions   | Verified server-side against the Google Play Developer API (FR-97); the app never stores a card |
| Android speech, text-to-speech, ML Kit  | On phone           | Voice in/out, receipt reading | Free; no audio or images leave the phone                          |

### 6.2 User interface

- Bottom navigation: Home, Plan, Ask, Goals.

- Every money change shows before → after before it is applied.

- Light, flat design; minimum touch target 48 dp; text scales with system font size.

### 6.3 Main data entities

| Entity          | Key fields                                                                                                                          |
|-----------------|-------------------------------------------------------------------------------------------------------------------------------------|
| User            | id, phone (HMAC), language, assistant style, app-lock setting                                                                       |
| Income source   | type, name, amount, minimum, frequency, pay day, irregular flag                                                                     |
| Fixed cost      | name, preset/custom, amount, due day, repeat months, paying income, end date                                                        |
| Goal            | name, preset/custom, target, saved, target date (optional), priority, status                                                        |
| Plan            | income source (null in the combined view), mode (`combined` in v1; `per_source` reserved for Plus, Q-O)                              |
| Plan version    | rule, split, start date (first cycle that starts in the chosen month), reason (onboarding / next_month / future_month / mid_month / goal_fix) |
| Cycle           | start, end, status (waiting_salary / active / closed), plan version                                                                 |
| Bucket          | cycle, kind (spend / invest / save), name, planned, used                                                                            |
| Transaction     | amount, direction, merchant, bucket, source (SMS / voice / manual / bubble / scan), status (pending / matched / ignored / unsorted / cancelled) |
| SMS rule        | match (sender or person), action (ignore / income / bucket)                                                                         |
| Tracked account | bank, last 4 digits, tracked flag                                                                                                   |
| Entitlement     | plan (free / pack / plus), product id, purchase token, start, expiry, last server check, trial flag                                 |
| Pack            | kind (wedding / home / big purchase / loan simulator / festival), event date, parts (name, amount, due date), vendors, contributions, expiry |

### 6.4 Data rules

- Money is stored as whole paise (64-bit integers); no decimals. Bucket amounts and daily amounts are floored to the rupee; leftover rupees go to Save.

- Planned amounts are never negative. A bucket's "left" may go negative only after the user chooses "let it go negative".

- The backup is encrypted on the phone before upload; the server cannot read it.

- Plan versions are never edited, only added.

- Ignored transactions are kept hidden for undo but never affect buckets or goals.

- Deleted accounts are wiped from phone and server; audit records keep no money data.

## 7. Key use cases

Five journeys cover most of the product; each lists the normal path and what happens when things differ.

### UC-1 First-time setup

**Actor:** new user (example: Arjun, salary ₹45,000, freelance min ₹5,000, fixed costs ₹18,000, goal Manali ₹40,000).

1.  User picks a language. **No account and no login** (FR-1); OTP is asked for only if they later turn on backup or buy a plan.

2.  Enters age, occupation, incomes, fixed costs (Rent, EMI + one custom cost) and a goal with an optional date.

3.  Picks a rule for each income (recommended: 75·15·10 for salary, Zero-based for freelance).

4.  App checks the goal date and shows options; user confirms.

5.  User allows notifications and, optionally, SMS tracking. Home shows ₹675 safe to spend.

**Alternate:** SMS permission denied → tracking by voice and manual entry. Goal date unreachable → custom split or new date offered (FR-17).

### UC-2 Everyday spending

1.  A bank debit SMS arrives (₹450 at Zudio).

2.  App asks "Which bucket?" in a notification; user taps Shopping (Spend).

3.  Safe to spend updates to ₹660.

**Alternate:** cash spend → user says "Spent 200 on tea" → confirms. Credit from a friend → "Not part of my plan". Bucket reaches 80% → near-limit alert.

### UC-3 Afford check

1.  User asks "Can I buy an ₹18,000 phone this week?" (text, voice or bubble).

2.  Engine checks Spend left (₹4,050 for 9 days) and goals.

3.  Assistant answers "Not this week" with an option: phone fund ₹6,000/month, buy Feb 2027; Manali moves to Nov 2027.

4.  User taps Wait; the phone fund is created.

**Alternate:** AI unavailable → template answer with the same numbers.

### UC-4 Change the plan

1.  User opens Plan → Change plan.

2.  Chooses when: right now, next month, or a picked month.

3.  Picks a new rule or custom split.

4.  App shows before → after; user taps Apply or Schedule.

**Alternate:** change "now" after salary is split → spent money stays; only the remainder is re-split (FR-48). Scheduled change cancelled → current plan stays.

### UC-5 Month end and new salary

1.  At cycle end the user gets the review: saved vs plan, top spending, one suggestion.

2.  Unspent Spend rolls into Save.

3.  Salary SMS arrives on pay day; app asks to split; user taps Split it.

**Alternate:** salary late → "Salary not seen yet"; old cycle continues. Salary lower than usual → re-split on the real amount.

## 8. Open decisions and approval

Decided by the product owner on 2026-11-30.

| \#  | Decision                                   | Decided                                                                                                  | Affects                    |
|-----|--------------------------------------------|----------------------------------------------------------------------------------------------------------|----------------------------|
| D-1 | App name                                   | **PayPlan**; application ID `in.payplan.app`, set in one place. Play Store and trademark check by the founder before launch | Branding, store listing    |
| D-2 | Business model                             | **Free + one-time packs + PayPlan Plus** (decided 2026-12-04): Free forever; packs ₹49–99 once, active 1 year then read-only; Plus ₹59/month or ₹499/year including every pack; a complete 30-day trial for every new install, with cloud AI excluded. Cloud AI (v2) is Plus-only, 100 questions a month | FR-86 to FR-111, FR-62, AI cost |
| D-3 | Does the Invest bucket count toward goals? | **Yes**, behind a config flag                                                                            | Goal dates in FR-16, FR-17 |
| D-4 | OTP SMS provider and AI provider           | **MSG91** for OTP; AI provider later (interfaces + fakes)                                                | FR-1, FR-62                |
| D-5 | Default daily spend floor                  | **₹200/day**, user-editable                                                                              | FR-18                      |
| D-6 | Hindi as the third language                | **After launch**; i18n set up now                                                                        | NFR-18                     |
| Q-A | Bucket kinds per rule                      | Table in §4.5; invest and save kinds count toward goals                                                 | FR-16, FR-17, FR-19        |
| Q-B | Backup and sync model                      | **End-to-end encrypted backup**; engine runs on the phone; the v2 assistant gets totals from the phone per request | Architecture, FR-5, FR-62  |
| Q-C | Sharing unknown SMS formats with admins    | **Dropped for v1**                                                                                       | FR-74, NFR-11              |
| Q-E | Does a target date "Jun 2027" count June's own contribution? | **No**: the goal must be ready before June's cycle starts (ADR-0003 §6); ₹13,430/month and ≈ 58·15·27 stand | FR-17 fixture              |
| Q-G | App language after the user resets it to "phone default" in Android settings | **Restore the saved language** (decided 2026-12-01): the phone may use a language PayPlan does not ship. Known cost: the user's reset is undone | FR-4 |
| Q-H | App lock details | **1-minute grace** in the background; **screenshots blocked** (`FLAG_SECURE`) while the lock is on; **phone PIN/pattern/password only**, no separate app PIN (decided 2026-12-02) | FR-3, ADR-0002 T-3 |
| Q-I | Minimum age | **18+ only in v1** (decided 2026-12-02): the DPDP Act 2023 needs verifiable parental consent for under-18s. Onboarding has no under-18 band; a user who says they are under 18 is told PayPlan is for 18+ for now | FR-6, DPDP |
| Q-J | Income frequency in v1 | **Monthly and irregular only** (decided 2026-12-02): the engine plans in monthly pay-day cycles; weekly or daily pay needs engine work and fixtures (later) | FR-7, FR-8 |
| Q-K | Age bands | **18–24, 25–34, 35–44, 45–59, 60+** (decided 2026-12-02); used only to suggest a rule | FR-6 |
| Q-L | Skipping onboarding steps | **Skippable:** age band and occupation, goals, notifications, SMS, app lock. **Not skippable:** language, login, at least one income. **Fixed costs:** no skip, but a one-tap "I have no fixed costs" (option B, decided 2026-12-02), because a skipped fixed cost would inflate safe-to-spend | FR-79 |
| Q-N | Does choosing a rule during onboarding use up that day's one change? | **No** (decided 2026-12-04): the once-a-day limit starts only when onboarding commits the plan. The first choice and any re-choices inside onboarding are stored with reason `onboarding` and are not counted, so the first change after activation has the whole day's allowance | FR-77 |
| Q-O | One plan for all income, or one per income source? | **One combined plan in v1** (decided 2026-12-04): Free shows one combined budget view and exactly one daily safe-to-spend number. Salary and irregular income still get separate engine treatment — salary drives the regular budget, irregular income is planned at its conservative minimum and tops its buckets up only when money actually arrives (FR-8). Fully independent per-income plans are a Plus feature after v1; the plan row carries `mode` (`combined`, with `per_source` reserved) so the data model does not have to change for it | FR-9, FR-82, FR-19 to FR-24 |
| Q-M | Money input precision | **Whole rupees** when typed (decided 2026-12-03); stored as paise, so amounts from bank SMS keep their paise (M6) | FR-7, FR-11, FR-14 |

| D-8 | Is cloud AI ever offered in the trial?     | **No** (decided 2026-12-04): it is the only feature with a real per-question cost, and giving it to every new install turns the best case from profit into loss | FR-88, FR-99 |

**Still open** (decide before M10):

| \#  | Question                                                                                                  | Affects       |
|-----|-----------------------------------------------------------------------------------------------------------|---------------|
| Q-F | How is the backup key recovered on a new phone? See ADR-0001 §5.                                         | FR-5, restore |
| D-7 | Yearly price for PayPlan Plus: ₹499 (30% off monthly) or ₹624 (₹52/month, 12% off). Decide with a real test in the first paid month, not by guessing. | FR-96, revenue per subscriber |
| D-9 | Pack extension price: ₹29, ₹49, or no extension offered.                                                 | FR-95         |

### Approval

| Role          | Name | Decision | Date |
|---------------|------|----------|------|
| Product owner |      |          |      |
| Tech lead     |      |          |      |
| QA lead       |      |          |      |

### Authentication addition (2026-12-09)

Google sign-in is an optional alternative under FR-1; MSG91 (D-4), account-free planning and NFR-10 remain unchanged. See ADR-0006 and `auth-setup.md`. Provider linking is not implicit. Backend authentication code is now implemented pending provider configuration and release verification; M10 is the historical milestone, not a permanent requirement to refuse login.
