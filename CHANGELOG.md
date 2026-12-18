# Changelog

## Unreleased — Home layout & navigation refinement (Task 10)

- **Visual hierarchy & recovery (`HomeScreen.tsx`, `HomeCalendar.tsx`, `CalendarScreen.tsx`):** Moved **Add by voice** directly under `HomeActions` and surfaced **Goals** ahead of the transaction feed without altering financial formulas; added an upcoming bill/payday line (`home-next-event`) to `HomeCalendar` with explicit EN/ML distinction between scheduled bill due dates and payment confirmation; added header Settings access and **Try again** recovery when `home.failed` is true (never showing stale numbers); ensured `anchors.current.activity` lays out even with zero logged spends.
- **Navigation accessibility & font-scale hardening (`MintKit.tsx`, `HomeActions.tsx`, `en.ts`, `ml.ts`):** Added explicit `accessibilityLabel` + font-scale downscaling on footer tabs and quick actions, 44dp `minHeight` on the profile-name prompt pill, explicit logging-streak copy clarifications, and regression coverage in `features/plan/homeNav.test.tsx`.

## Unreleased — Month-end, previews, Ask, goal checks & Insights alignment (Task 08)

- **Enhanced Insights parity (`engine/insights.go`, `domain/insights.ts`, `useInsights.ts`, `InsightsScreen.tsx`, `ForecastScreen.tsx`, `AppRoot.tsx`):** Excluded `OutsideSpend` from comparable Spend totals and category trends; added additive `FutureGoalsPerMonth`, `GoalSchedule`, `PreviousSpendBudget`, and `PreviousGoalsPerMonth` so active Month 0 caps/bonuses keep `SavingsRatePct` accurate while future 6-month forecasts (`start.AddMonths(1)`) use ongoing savings and `SimulateGoals` (`start`) matches Home/GoalCheck/Roadmap; added stale-request cancellation, stopped inventing 30-day lookbacks before the first cycle, enforced equivalent complete-cycle checks for `AtPreviousPace`, and clearly distinguished in-progress vs completed cycles and forecast horizons.
- **Month-End actuals, Ask & async race hardening (`useMonthEnd.ts`, `MonthEndScreen.tsx`, `usePlan.tsx`, `useHome.ts`, `useAsk.ts`, `more.ts`, `GoalsOverviewScreen.tsx`):** Surfaced actual recorded vs planned goal contributions and missed shortfall (`₹5k recorded of ₹9.5k planned → ₹4.5k remaining`), qualified missing historical bill/income snapshots cleanly, guarded against duplicate close/rollover taps, aligned `useMonthEnd` multi-segment schedules and `Ask` Q18 `whatIfDate` with `firstMonthPool`, and guarded `usePlan`/`useHome`/`useInsights` against stale async overwrites.
- **Widget privacy & live data (`AppRoot.tsx:WidgetRoute`, `WidgetPreviewScreen.tsx`, `useWidgetPreview.ts`, `useLocalData.ts`):** Replaced hardcoded `WidgetRoute` fixture numbers with live unlocked `useHome` data; masked amounts and cleared OS widgets whenever App Lock is active, plan load is not ready, or local data is erased.

## Unreleased — Cross-feature financial calculation audit & unification (Task 07)

- **Shared cycle plan & Month-End parity (`domain/cycleAccounting.ts`, `useHome`, `useMonthEnd`):** Extracted `resolveCyclePlan` so both Home and Month-End Review resolve cycle base plan, mid-month changes, rollover carry-in, `actualIncomePaise`, `bonusChoice`, and `coverShortfallFromSavings` identically (`useMonthEnd` also subscribes to `'ledger'` updates and handles shortfall bases cleanly).
- **Consistent Goal Check, Change Plan, Ask & Insights (`firstMonthPoolForCycle`, `GoalCheckScreen`, `useChangePlan`, `useAsk`, `answer.ts`, `more.ts`, `useInsights`, `AppRoot`):** Propagated `firstMonthPoolForCycle` into `GoalCheckScreen` identically to `HomeScreen`; aligned `useChangePlan` Month 0 `goalsBefore`/`goalsAfter` and safe shortfall failure handling with Funded/variable cycles; passed active cycle Month 0 schedule and shortfall context cleanly into `Ask`; aligned `Forecast`, `Subscriptions`, and `Insights` via shared `insightsPlanContext` with readiness gating (`ready: !plan.loading && !home.loading`) so Insights never initializes on zeroed loading state or ignores confirmed cycle income.
- **Unified exports (`domain/exportSnapshot.ts`, `useLocalData`, `useToolsData`):** Shared `collectExportSnapshot` and `shareExportSnapshot` so both Settings and Mint Reports export identical CSV and Excel workbooks (including `goal_contributions` and `balance_snapshots`). Added cross-feature integration suite (`features/plan/parity.test.tsx`).

## Unreleased — Available-money accounting & shared cycle calculation (ADR-0011, Task 06)

- **Go engine (`engine/funded.go`, `engine/goalcheck.go`, `engine/mobile/mobile.go`):** Added `FundedSpendStatus` (`fundedCycleStatus` mobile bridge handler) and optional `FirstMonthPool` on `CheckGoalDate` in integer paise. Reconciles budget ceiling vs user-reported liquid funds (`bank_plus_cash`, `bank_only`, `cash_only`), distinguishes `nil` (Estimated mode) from confirmed `₹0` (Funded mode), clamps overspend and deductions cleanly without double counting pre-snapshot spends, paid bills, ATM transfers, post-snapshot refunds, credit-card liabilities, or `goal_contributions` by `cashImpact`, and computes `AffordableGoalCommitment` cleanly.
- **Encrypted Room v18 & Store (`PayPlanDatabase`, `MIGRATION_17_18`, `PayPlanStore`):** Added `balance_snapshots` and `snapshot_bill_items` tables, `CycleEntity.{cycleState, waitingForRest}`, `SpendEntity.includedInSnapshotId`, `GoalContributionEntity.cashImpact`, and `PaymentMethod.CreditCard` (`credit_card`) with forward-only `MIGRATION_17_18` and committed `schemas/.../18.json`. Added `cycle.snapshot`, `cycle.snapshots`, `cycle.saveSnapshot`, `cycle.clearSnapshot`, `cycle.markBillPaid`, and `ledger.markSpendIncludedInSnapshot` with automatic expiry to Estimated mode on new salary cycle start.
- **Onboarding, Home & consistent consumers (`domain/cycleAccounting.ts`, `AvailableMoneySheet`, `PlanReadyScreen`, `HomeScreen`, `AddExpenseScreen`, `AskScreen`, `ScanCheckScreen`, `alertsSync`, `exportCsv`, `exportWorkbook`):** Added optional mid-cycle / post-onboarding **Available money** check with skip → Estimated fallback, explicit user-reported scope/staleness cues, live before → after preview, unpaid bill tracking, cash-capped safe-to-spend propagation across Home, Add Spend preview, Ask, Scan & Pay, Goal Check, Goal Roadmap, CSV/XLSX export, and per-cycle `low_funded` alert scheduling.

## Unreleased — Authoritative goal savings, withdrawals & ledger history (FR-14, FR-52, Task 04)

- **Room schema v17 (`goal_contributions` & `MIGRATION_16_17`):** Added an append-only SQLCipher-encrypted audit ledger (`opening`, `contribution`, `withdrawal`, `correction`, `rollover` in integer paise) backing `goals.savedPaise` atomically inside `db.withTransaction`, with unique `idempotencyKey` deduplication and explicit migration of prior v16 `savedPaise` without inventing historical dates (`occurredAtEpochMs = NULL`).
- **Coherent goal write paths & founder policies:** Goal metadata edits (`inputs.saveGoal`, `GoalScreen`) preserve ledger-backed balances and enforce `SavedAboveTarget` on over-target entries and target cuts; deleting a goal with ledger history soft-archives it (`status = 'archived'`, freeing active v1 slots while keeping audit history); `goals.recordSaving`, `goals.recordWithdrawal`, `goals.reverseContribution`, `goals.contributions`, and `goals.currentCycleSaved` power Free-tier Goal details and Home Roadmap recording with explicit external-transfer instructions and reactive store refreshes across Home, roadmap, Ask, Insights, and Goal check.
- **Confirmed Month-End rollover (`FR-52`):** Closing a month with Save rollover no longer equates unspent Spend budget automatically with real savings — an explicit confirmation ("I set aside ₹X externally for \<Goal\>") writes an idempotent `rollover` ledger entry once; otherwise the month review closes without mutating `Goal.savedPaise`. CSV/workbook exports include `goal_contributions`.

## Unreleased — Per-goal monthly allocation breakdown & roadmap (FR-16)

- **Go engine (`engine/goals.go`, `simulateGoalsBreakdown` mobile bridge):** Added `SimulateGoalsBreakdown` (with shared deterministic priority-ordered simulation used by `SimulateGoals` so existing `GoalDate` outputs and golden fixtures remain unchanged), returning versioned per-month allocations (`goalId`, validated `goalIndex`, `openingSaved`, `plannedContribution`, `projectedClosing`, `remaining`, `unallocatedPool`), deterministic ordering, and overflow/horizon validation.
- **Per-goal roadmap UI (`GoalDates`, `GoalRoadmapSheet`, `useHome`):** Tapping a goal or **View allocation breakdown** on Home opens `GoalRoadmapSheet` (available within Free limits, distinct from paid Insights), labelling all future figures as projected, keeping actual saved balances unchanged, explaining higher-priority goal ordering, and surfacing forecast assumptions (including assuming full first-cycle savings when partial-cycle capacity is unknown).

## Unreleased — Home and local data controls

- Home now shows a cycle logging streak and a calendar of bills and paydays. The Android widget displays the latest Safe-to-Spend value and hides it when app lock is enabled.
- Settings now offers CSV sharing and local data erasure, each with a confirmation. Erasure applies only to PayPlan data stored on this phone.
- Insights includes a separate savings estimate based on the last full cycle’s logged spending.

## Unreleased — Bill & Receipt Photo Storage (FR-106, M13)

- **Private bill photos and encrypted receipt metadata (`M13`, `FR-106`):** Added `receipts` Room schema v16 (`AutoMigration(from = 15, to = 16)`, `ReceiptEntity`, `ReceiptDao`, `ReceiptRepository`), store handlers (`receipts.list`, `receipts.search`, `receipts.forSpend`, `receipts.save`, `receipts.delete`), and `PayPlanReceiptModule` to capture camera photos (`CAMERA` permission) or pick gallery images, downsample (`<= 1600px`) and JPEG-compress to under 200,000 bytes on-device inside app-private `filesDir/receipts/`, share via `FileProvider`, and delete physical files cleanly.
- **Bills & receipts vault UI:** Added `ReceiptsScreen` (search by title/merchant/category/note, warranty expiry metadata, share & delete sheets, Plus/trial entitlement gate) reachable from Home (`Bills & receipts`) and individual recent spends (`Attach bill`). Receipt OCR auto-fill remains deferred to v2.

## Unreleased — Insights, Recurring Detector & 6-Month Forecasting (M15)

- **Go engine (`engine/insights.go`, `"insights"` mobile bridge):** Added `ComputeInsights` computing cycle-over-cycle spending comparison (`currentTotal`, `previousTotal`, `totalDelta`, `totalChangePct`), `savingsRatePct`, category breakdown (`sharePct`, `changePct`), repeated merchant/amount subscription detection (`recurring`), 6-month savings trajectory (`forecast` with Go-calculated `progressPct`), and goal ready-date projection (`goals`) strictly in integer paise.
- **Insights & forecast UI (`features/insights`):** Added `InsightsScreen` and `useInsights` (Plus/trial entitlement gate, recorded Go golden contract in `arjunEngine.json`, bilingual `en`/`ml` strings) reachable from Home (**Insights & forecast**).

## Unreleased — Variable Salary & Fixed-Cost Shortfall (FR-39, FR-40)

- **Variable salary confirmation & adjustment (`FR-39`):** Added `ResolveCycleIncome` (`engine/cycle_income.go`, `cycleIncome` mobile handler), `cycles` schema v15 (`actualIncomePaise`, `bonusChoice`, `coverShortfallFromSavings` via `AutoMigration(14→15)`), `cycle.updateIncome`, and `SalaryConfirmSheet` (opened on pay-day confirmation, **Adjust this month’s salary** on Home, or salary SMS review). Extra salary offers **Goals (Save)** / **Spend** / **Ignore** with separate Spend, Invest, Save, and **To goals (`Invest + Save`)** totals; partial/lower salary offers **Wait for the rest** (never treating part 1 as a pay cut) or **Start with what came** without modifying the user’s usual salary in `income_sources`.
- **Fixed-cost shortfall recovery (`FR-40`):** When actual or usual income is below fixed costs, Home and `SalaryConfirmSheet` display the exact gap, state clearly that PayPlan never moves money or marks fixed costs as paid, and offer **Edit fixed costs**, **Update income**, **Wait for the rest** (on pay day), or **Use your own savings** (running the cycle at ₹0/day while covering the gap externally). Full **"No income" mode** remains deferred to a separate PR.

## Unreleased — Goal-Date Correction & Daily Comfort Floor (FR-17, FR-18)

- Added `GoalCheckCard` and `useGoalCheck` (`domain/goalCheck.ts`) backed by Go engine `checkGoalDate` on `RuleDetailScreen`, `CustomSplitScreen`, and `HomeScreen`: whenever a goal has a target date that the current plan misses, PayPlan guides the user in order through (1) switching to a qualifying standard rule, (2) applying an exact-amount gap-filling Custom split (or prefilling `CustomSplitScreen` sliders), or (3) choosing a later date / editing the goal when faster splits would breach the daily spend comfort floor.
- Added user-editable **Daily spend comfort floor** (default ₹200/day, D-5) in **Settings → Your plan** wired end-to-end through `ProfileRepository.setDailyFloor`, `PayPlanStore` (`profile.setDailyFloor`), and `PlanProvider`, plus an inline warning on `CustomSplitScreen` whenever daily spend drops below the floor.

## Unreleased — Non-monthly bill reminders & alert delivery-state fix (FR-42, FR-43)

- **Non-monthly bill reminders (FR-43):** Fixed costs repeating every 2, 3, 6, or 12 months can now store their next due month (`nextDueYearMonth`, Room schema v14 `AutoMigration(from = 13, to = 14)`) via `FixedCostSheet`'s month picker and schedule 9 AM day-before reminders in `billDueDays`.
- **Alert delivery-state fix (FR-42):** `useAlertsSync` now commits 80%/100% limit alerts to `memory.sent` only when notifications are permitted and `device.show` succeeds (and `useAlertSettings` replans automatically when notification permission is granted after returning from phone Settings), preventing critical limit alerts from being marked "sent" and lost while notifications are disabled.

## Unreleased — Bank SMS Duplicate Merge, ATM Cash Wallet, Credit Cards & Weekly Unsorted Reminder (FR-33, FR-34, FR-35)

- **Duplicate Merge (FR-34):** Manual or voice non-cash spends within ±2 hours (`±7,200,000 ms`) of a bank debit SMS for the exact same paise amount automatically merge bi-directionally (manual/voice first or SMS first) into a single spend without double counting. Explicit `cash` spends and ATM withdrawals never auto-merge, and undoing an SMS item preserves the original manual spend.
- **ATM Cash Wallet & Credit Cards (FR-35):** `sms-parser` (`SmsParser`, `SmsRules`) now classifies ATM withdrawals (`instrument = "atm"`) and Credit Card swipes (`"credit_card"`), while skipping Credit Card bill payments as `OwnTransfer`. ATM withdrawals move to the Cash Wallet (`status = "wallet"`), keeping Spend untouched until Cash spends reduce it; Home displays the Cash Wallet card computed by the Go engine (`math.spendStatus`) with a quick `+ Cash spend` action, while `SmsItemCard` tags Credit Card and ATM SMS clearly.
- **Weekly Unsorted Reminder (FR-33):** Unreadable bank SMS (`unsorted`) now appear in an Unsorted list in `SmsReviewScreen` with a **Done** dismiss button (`sms.unsorted`, `sms.dismissUnsorted`), and a local Sunday 7 PM reminder (`sms_unsorted`) checks live in `AlertReceiver` so it only notifies when SMS tracking is enabled and unresolved/unsorted items remain (deep-linking to `payplan://sms`). Room schema bumped to v13 (`AutoMigration(from = 12, to = 13)`, `sms_transactions.instrument`).

## Unreleased — Cash / UPI payment method on spends (FR-26)

- Added optional `paymentMethod` (`cash` / `upi` / `null`) to spends across the encrypted database (`SpendEntity`, Room schema v12 auto-migration), native store JSON bridge (`StoreJson`), and TypeScript models.
- Updated `parseSpokenSpend` to recognize Cash and UPI phrases in English and Malayalam (and strip them from the item note), prefilling **Paid with** (`Cash` / `UPI`) chips on the Add spend sheet and showing the chosen method in Recent spends.
- Scan & Pay confirmed spends automatically record `paymentMethod = 'upi'`.

## Unreleased — emergency fund + 1 personal goal in v1 (FR-15, FR-92)

- Updated `GoalScreen` so `emergency_fund` does not consume the v1 personal goal slot (`MAX_GOALS_V1 = 1`): users can now keep **Emergency fund + 1 personal goal** (e.g. Manali) in either order while still capping personal goals at 1 in v1 (5 in v2).

## Unreleased — reliable voice input with live feedback & error messages (FR-26, FR-59)

- Added a shared **Voice listening sheet** (`VoiceListeningSheet`) for both **Add by voice** (Home) and **Speak** (Ask), showing live partial words (`onPartial`), a **Use what I said** stop button, and a **Cancel** button.
- Surfaced specific voice errors (microphone off with **Open phone settings**, nothing heard, network/speech pack missing, unavailable) instead of silently failing.
- Updated `PayPlanSpeechModule` to try Android 12+ on-device recognition first and automatically fall back to standard Android `SpeechRecognizer` when an offline speech pack or on-device recognizer fails.

## Unreleased — edit income, fixed costs and goal after onboarding; 1-goal v1 limit

- **Settings → Your plan**: added rows for **Income**, **Fixed costs**, and **Goal**, reusing `IncomeScreen`, `FixedCostsScreen`, and `GoalScreen` in `finishing` mode so onboarding step stays `'done'`.
- **`PlanProvider` auto-refresh & `RuleListScreen` ₹0 guard**: `PlanProvider` subscribes to `onStoreChanged` for `'inputs'`, `'profile'`, and `'plan'` so Home, rules, Change plan, and alerts update immediately after editing inputs; `RuleListScreen` shows `Income − Fixed costs = Left to plan` and edit links when ₹0 or shortfall occurs (and `HomeScreen` keeps Settings accessible on shortfall).
- **1-goal limit in v1**: `GoalScreen` now enforces 1 goal at a time in PayPlan v1 (with v2 planned for up to 5) and explains why when a goal is set.

## Unreleased — Scan & Pay in-app CameraX scanner (FR-68)

- Replaced Play services' external `play-services-code-scanner` (`barcode_ui`) with a built-in native `QrScannerActivity` backed by **CameraX** (`camera-core`, `camera-camera2`, `camera-lifecycle`, `camera-view`) and **bundled ML Kit** (`com.google.mlkit:barcode-scanning`), eliminating Play services dynamic module crashes on sideloaded preview APKs.
- Added standard `android.permission.CAMERA` permission in `AndroidManifest.xml` (requested when tapping **Scan a UPI QR**), flashlight toggle, live QR viewfinder overlay, and an **Open phone settings** action when camera access is off. ADR-0010.
- Added **Choose QR from gallery** on Scan & Pay and **From gallery** inside the camera scanner using Android's permission-free photo/document picker (`QrPickerIntent` + `QrImageScanner`) decoded on-device via ML Kit, so saved screenshots/QR photos work even without camera permission.

## Unreleased — add a spend by voice (FR-26)

- Home has **Add by voice** on phones with an on-device recogniser (Android 12+). Say "Spent 200 on tea" or "ചായയ്ക്ക് 30 രൂപ": the Add spend sheet opens with the amount, what it was for, a category, and the bucket ("from savings" picks Save). Nothing is saved until **Add** is tapped; the sheet says "Check what we heard, then tap Add." Nothing heard shows a short "try again or type" line. Audio stays on the phone (same `PayPlanSpeech` module as Ask).

## Unreleased — money alerts and quiet hours (FR-42, FR-43, FR-44, FR-84)

- **Spend 80% and 100% used** (FR-42): one alert each a month, the moment a spend takes Spend past the line, with what is left and today's amount. If it happens in quiet hours it waits until they end.
- **Pay day** (FR-43, FR-84): at 8 PM on the pay day, a quiet reminder if no salary has been seen. It stays silent when a bank SMS credit came in from 5 days before (an early salary counts) or the new month was started.
- **Bills due** (FR-43): at 9 AM the day before each monthly fixed cost is due, with its name and amount. Costs that repeat every few months are not reminded yet, because the app does not know which months they fall in.
- **Weekly summary** (FR-43): Sunday at 7 PM, what was spent from Spend that week, what is left and the amount a day.
- **Settings → Alerts** (FR-44): turn each alert on or off and set quiet hours (10 PM to 7 AM by default, in half-hour steps). A turned-off alert is removed from the phone's schedule at once. Android's notification prompt is shown once when the first plan is ready; the screen says when notifications are off and opens the phone's settings.
- Everything runs on the phone (FR-85): a new `PayPlanAlerts` module keeps the schedule in an app-private file encrypted with its own Android Keystore key, sets inexact alarms (no exact-alarm permission), sets them again after a restart or an update, and shows alerts missed in the last 6 hours. Every amount in an alert comes from the engine.

## Unreleased — M14: Scan & Pay (FR-68, FR-69, FR-70)

- Home has a **Scan & Pay** button (Plus; every install is in its 30-day trial until billing arrives, and Free would see an upgrade prompt). Scan a shop's UPI QR, check the amount, pick the bucket, and see the budget check before paying: Fresh Mart ₹540 takes Spend left from ₹2,400 to ₹1,860, with today's safe amount before and after, all from the engine.
- **Pay with UPI app** opens the user's own UPI app (GPay, PhonePe, Paytm or a bank app) through the standard UPI intent. PayPlan never sees the PIN and never moves money. A QR with a fixed amount is passed on unchanged.
- Back in PayPlan the user says whether it went through. Only "Yes, I paid" adds the spend. When the bank SMS arrives it confirms the payment by itself (Waiting for bank SMS → Confirmed by SMS), without asking which bucket again. Unanswered payments wait in the Scan & Pay list.
- The QR is read by Google's code scanner in Play services, so PayPlan asks for no camera permission. Only the amount, payee name, bucket and status are kept (schema v11, `scan_payments`); never the QR text or the UPI ID. ADR-0010.
- Go toolchain 1.27.4 → 1.27.5 (engine, backend, backend image): OSV-Scanner flagged new standard-library advisories (GO-2026-7037, -7038, -7039, -7049, -7051, -7052).

## Unreleased — fonts, clearer bank SMS, month card and monthly report (FR-53, M9)

- A font step after the language, and the same choice in Settings: the phone's own font, **Inter**, **Plus Jakarta Sans** or **Source Serif** (all SIL Open Font License, bundled in `res/font`; licences in `assets/licenses/fonts`). Malayalam letters keep the phone's Malayalam font. Saved in the profile (schema v10, `profile.font`; new store call `profile.setFont`).
- Bank SMS: the "Always for …" switch is gone. **Don't track** answers one SMS; **Never track ZUDIO** (or **Never count money from …** for a credit) also remembers the sender. After a tap, the list says where the spend went and on which day ("Added to Spend · 26 November"), and adds that it counts in November when the SMS is from before this plan month.
- The first inbox read now starts at the current plan month instead of 35 days back. SMS already waiting from before it are grouped: "3 SMS are from before your plan started on 1 December" with **Don't track them**, at the user's tap only.
- Month-end review: **Share a card** draws a picture with the percent of Spend used and each goal's month, never a rupee amount (FR-53). **Monthly report (PDF)** writes the review's numbers (summary, where it went, goal dates, tip) as an A4 PDF. Both go through Android's share sheet from the app's cache (new `PayPlanShare` module, FileProvider limited to `cache/share`).

## Unreleased — M8: Ask assistant, all 30 questions, Pro/Buddy and voice (FR-56, FR-59)

- The assistant now answers all 30 questions in `docs/ask-question-templates.md`: a ₹X a day extra, a new EMI, paying into a goal, yesterday's spends, one category this month against last month, what was set aside, whether Invest is on track, fixed costs due so far and in total, saving more for goals, a goal by a chosen month (the engine goal-date check), the emergency fund, days to salary, last month, the under-the-limit streak, repeat payments, another rule, a different rent or EMI, a late salary, and "Am I over budget?". Every amount still comes from the engine; previews never change the plan.
- Reply style: **Pro** (clear, calm) or **Buddy** (casual; Manglish in Malayalam), with the same numbers. The choice is saved in the profile (new store call `profile.setPersona`).
- Voice: **Speak** listens once with the phone's on-device recogniser (Android 12+) and reads the reply aloud with the phone's own voice. Audio never leaves the phone; phones without an on-device recogniser say "Please type". New microphone permission, asked only when Speak is tapped.

## Unreleased — M8: Ask assistant, first ten questions (FR-54, FR-55, FR-57, FR-58, FR-60)

- Home has an **Ask** button. The assistant answers on the phone, with no AI and no network: a router matches the question (English, plus common Malayalam and Manglish words) and the engine works out every number.
- Answered now, from the founder's list in `docs/ask-question-templates.md`: can I afford ₹X today, can I afford a big one-off, what can I spend today, what's left this week, how much have I spent this month, how much is left in Spend, when will a goal be ready, how much more a goal needs, the next bill due, and when the salary comes. The other twenty questions are recognised and say "coming soon".
- "Not now" answers offer to save for it instead: the price over 3 months from goal money, with each goal's new date (new engine method `fundPurchase`, rounded up to ₹10; ₹18,000 → ₹6,000 a month).
- Every answer ends with quick chips: Wait, Buy anyway (adds the spend to the Spend bucket), Show more (asks the next question) and Change plan.
- Investment, tax, loan and legal questions get a polite refusal.

## Unreleased — M6: spends from bank SMS (FR-27–FR-31, FR-78, FR-83, FR-85)

- Optional bank SMS tracking. Home offers "Track spends from bank SMS"; PayPlan's own disclosure screen (what is read, what is kept, that SMS text never leaves the phone) comes before Android's permission prompt. "Not now" asks again after a week. Everything works without it.
- Each bank debit SMS raises a notification ("₹450 at ZUDIO: which bucket?") with **Don't track**. The new Bank SMS list adds a spend to a bucket with one tap, dated the day of the SMS. Nothing enters the plan without a tap.
- A credit asks "What is it?": an income source, **Not part of my plan**, or **Ask me later**. Marking a salary credit while the salary is due offers to start the new month.
- Refunds offer to put the money back in the original spend's bucket; a reversed or failed payment cancels an unanswered debit, or offers to remove a spend already added. Money between the user's own accounts is ignored.
- "Always for …" stops questions about one shop or person. Settings → Bank SMS tracking turns it off, picks which accounts are read and lists ignored senders. Recent answers can be undone.
- SMS are parsed on the phone by a new Kotlin module (`mobile/android/sms-parser`): only known bank and UPI senders, OTPs and adverts skipped. Only amount, shop or person, date, account last 4 digits and a hash are kept (schema v9: `sms_transactions`, `sms_rules`, `sms_accounts`, `sms_settings`). SMS that arrived while the phone was restarting are read from the inbox after unlock, once.
- Draft Google Play SMS permission declaration: `docs/play/sms-permission-declaration.md`.

## Unreleased — M8: month-end review (FR-51, FR-52, FR-53)

- When a pay month ends, Home shows "Your November review is ready". The review shows Spend used against the plan (with a percent), what was left over or overspent, the top three spending categories, goal dates before and after, and one tip for next month.
- Left-over Spend goes to Save by default, added to the first goal not yet reached; or, if the user picks it, to next month's Spend. Nothing is saved until "Close the month", and a month closes only once (schema v8, `month_reviews`). Arjun's November: ₹19,940 of ₹20,250 spent (98%), ₹310 to Save; with next month's Spend chosen, December's Spend becomes ₹20,560.
- Share sends a short text with percentages only, never rupee amounts.
- New engine methods: `byCategory` (spending per category, biggest first) and `percentOf` (whole percent, rounded down).

## Unreleased — M7: change the plan (FR-45–FR-50)

- Home has a **Change plan** button. Pick any rule (or set your own split), then choose when it starts: right now, next month, or a month up to a year ahead.
- Before anything is saved the app shows before → after, all from the engine: Spend left (or Spend a month), safe to spend a day, what moves between Spend, Invest and Save for the rest of this month, and each goal's ready month. Nothing changes until Apply (Arjun on 10 Dec to 70·15·15: ₹958 to Save, Spend left ₹13,700 → ₹12,742, ₹622 → ₹579 a day; from 1 Mar 2027 to 65·15·20: ₹18,900 → ₹17,550, ₹609 → ₹566 a day).
- A change right now keeps the money already spent and moves only the rest of the month; Home's Spend for the month becomes the month's plan plus the moves (engine `sum`). It needs a percentage plan on both sides; a zero-based plan changes from a month ahead.
- A change for later shows on Home as a saved change with Edit and Cancel. Cancelling keeps the plan in force and does not count as the day's one change (FR-77).
- Every change is a new plan version; Home lists the plan history.

## Unreleased — M5: pay-day months (FR-36, FR-37, FR-38)

- Home now runs on the real pay month: from the salary to the day before the next pay day (the salary that pays the fixed costs sets the day; irregular income only follows the calendar month). Months are saved in the encrypted database (schema v7, `cycles`).
- A plan chosen part-way through a pay month gets that month's Spend shared by the days left, so the daily amount matches a full month (founder decision 2026-12-10; engine `firstCycleBudget`: Arjun on 15 Nov with pay day 1 → ₹10,800 for 16 days, ₹675 a day).
- A new month starts only when the user confirms the salary: up to 5 days early ("Has it come already?") or late ("Salary not seen yet"; the old month keeps running and what is left is spread over up to 5 more days, never offered all on one day). An early start closes the old month the day before.

## Unreleased — M5: spends are saved (FR-25)

- Spends added on Home are now saved in the encrypted database (schema v6, new `spends` table) and stay after the app restarts. Each spend keeps its amount, the bucket it came from, an optional category (Food, Travel, Shopping, Bills, Health, Other) and an optional note.
- Safe to spend today and Spend left are worked out by the engine from every saved spend (new `spendStatus` engine method; Arjun on 10 December: ₹6,550 spent of ₹20,250 over 22 days left → ₹13,700 left, ₹622 a day). A spend from Save or Invest is recorded but does not change today's amount.
- A spend can be removed from the Recent list.
- Incomes, fixed costs and goals can now be changed after they are added: tap the card in onboarding (or Finish setup) and it opens filled in. A goal keeps its place in the order.
- CI now fails if the React Native app's Room schema changes without the exported schema being committed, as the Kotlin app's job already did.

## Unreleased — Real Google sign-in (FR-1)

- "Continue with Google" now uses Google's own sign-in sheet (Android Credential Manager) and gets a Google-signed ID token for PayPlan's web client, replacing the demo account chooser. Debug and preview builds use it; release builds keep sign-in off until the backend verifies the token (M10).
- Debug and preview builds are signed with a committed, non-secret `debug.keystore`, so their SHA-1 can be registered in Google Cloud. Setup steps and the values to register: `docs/google-sign-in-setup.md`.
- New messages when the phone has no Google account or Google sign-in fails.

## Unreleased — App icon

- Replace Android's default launcher icon with the PayPlan mark chosen by the founder: a green pie with the gold Save slice lifted out, on a warm cream background. Adaptive icon (any phone shape), round icon and themed (monochrome) icon for Android 13+; PNGs for every density.

## Unreleased — React Native migration, phase 4: Settings (FR-3, FR-4)

- Add Settings, opened from Home: language (English or Malayalam, applied at once) and the App lock switch. Turning the lock on needs a phone screen lock and one successful unlock; without a screen lock the switch explains and offers the phone's security settings; turning it off is always allowed.
- If the phone cannot open the saved data (lost key or a storage failure), the app now says so and offers Try again instead of starting onboarding over the data (ADR-0005).
- Add `docs/rn-test-parity.md`: every Kotlin ViewModel test mapped to the React Native app as covered by Jest, untested, or missing.

## Unreleased — MVP screens: light theme and Google account chooser (React Native)

- The app is light only, matching the design walkthrough, even when the phone is in dark mode. Light tokens moved closer to the walkthrough: background #F5F1EB, white cards, primary #1E6A4E, primary container #E1F1E5 (contrast checks pass).
- Demo and debug builds: "Continue with Google" opens Android's own account chooser listing the phone's Google accounts (new `PayPlanAccounts` TurboModule, no permission needed). It is not a real sign-in; release builds still report sign-in as unavailable.

## Unreleased — Privacy policy and terms of use (NFR-13)

- Rewrite `docs/legal/privacy-policy.md` and `docs/legal/terms-and-conditions.md` for the v1 launch build: account-free use, Google and phone OTP sign-in (MSG91), on-phone SMS reading, encrypted backup, Scan & Pay, bill storage, Google Play trial, packs and Plus, DPDP Act 2023 and Rules 2025 rights, grievance officer, retention periods. Both pages carry front matter so the website can publish them.
- Add `docs/legal/README.md`: placeholders to fill, the product promises each page makes and their build status, the regulatory basis, and draft Play Data safety answers.

## Unreleased — MVP screens, batch 3: Home and a demo APK (React Native)

- Add Home after a plan is chosen (FR-41): safe to spend today, Spend left this month, the plan's buckets and goal dates. "Add a spend" shows the engine's afford verdict and the new daily amount before the spend is added (FR-54). Spends are kept for the session only until spend storage lands.
- Reopening the app goes straight to Home once a plan is saved.
- Add a `preview` build type and CI artifact `payplan-rn-preview-apk`: JavaScript bundled, R8, debug-signed, demo sign-in (code 123456) on. Release builds are unchanged.

## Unreleased — React Native migration, phase 3: navigation and lock screen (FR-3, ADR-0007)

- Move every screen onto React Navigation 7 (native stack, `react-native-screens`). The plan screens share one PlanProvider in a nested stack; Android back and transitions come from the navigator; the app still reopens where the user left off.
- Add the lock screen (English and Malayalam): with App lock on, it covers the app at start and after a minute away, asks for the phone's unlock at once and again from its Unlock button. The app underneath stays mounted and is hidden from screen readers.

## Unreleased — React Native migration, phase 3: app lock (FR-3, ADR-0007)

- Add the `PayPlanLock` TurboModule: the phone's own unlock (fingerprint, face, PIN, pattern or password) and the process-wide lock state, which locks at start and after a minute in the background. The lock policy and its tests are ported unchanged from the Kotlin app.
- Add `src/core/lock` and the `useAppLock` hook in `src/features/lock`: the app is gated only when the lock is on and an unlock is due; turning it on needs a phone screen lock and one successful unlock; turning it off is always allowed. The lock screen itself comes with the navigation work.

## Unreleased — MVP screens, batch 2: choosing a plan (React Native)

- Add two engine methods (additive, no contract bump): `plannableIncome` adds up several incomes (monthly at their amount, irregular at their minimum) and `ruleSummary` returns a rule's buckets, month/week/day amounts and goal dates in one call. Two new golden files.
- Add the rule list with the recommended badge (FR-19, FR-21), a rule detail with the user's own amounts per month, week and day and goal-ready months (FR-20), a custom split that only opens Choose at 100% (FR-22), zero-based with named jobs until ₹0 is left (FR-23), a confirm dialog before saving, and a Plan ready screen.
- Onboarding suggests an emergency fund of 3 × fixed costs on the goal step; the old "all set" screen is replaced by the rule list.
- Every number on these screens comes from the engine; screen tests replay calls recorded from the real Go engine on the Arjun fixtures.

## Unreleased — MVP screens, batch 1: sign-in and onboarding (React Native)

- Add the shared design system for `mobile/`: `design/generate.mjs` now also emits `mobile/src/ui/theme/tokens.ts`; new bucket colours (Spend, Invest, Save) in `design/tokens.json`; `ui/components` (AppText, Button, Card, Chip, ChoiceRow, TextField, Sheet, Screen, AppMark) and string-only rupee formatting and parsing (`ui/format/money.ts`, no arithmetic on money).
- Add sign-in first (FR-1): Continue with Google, mobile number with a 6-digit OTP screen, and "Continue without an account". Screens only: release builds report sign-in as unavailable until the backend is wired; debug builds use a preview gateway (code 123456).
- Add onboarding after language choice: age, occupation, incomes (bottom sheet), fixed costs (presets or your own, or none), a goal with an optional target month, and which income pays fixed costs (2+ incomes only). Inputs are saved to the encrypted store and resume where the user left off. The per-income plan question stays hidden in v1 (FR-9).
- Add English and Malayalam strings for all of the above (`i18n/en.ts`, `i18n/ml.ts`, typed so no key can be missing). Malayalam is machine-drafted and needs a native review.

## Unreleased — React Native migration, phase 2: encrypted database (ADR-0005, ADR-0007)

- Carry `core-data` (Room on SQLCipher, Keystore-wrapped key, migrations 1 to 5) into the React Native app unchanged, so the new app opens the Kotlin app's data on update.
- Add the `PayPlanStore` TurboModule and the TypeScript `src/store` API for the profile, incomes, fixed costs, goals and plan versions, with change events and strict paise decoding. CI runs the store unit tests and the encrypted-database device tests for `mobile/`.

## Unreleased — React Native app folder structure (ADR-0008)

- Organise `mobile/src` by feature: `app/`, `features/`, `domain/`, `core/` (engine, store, native specs), `ui/`, `i18n/`. Existing code moved, no behaviour change.
- Enforce the import rules with `eslint-plugin-boundaries`; 15 tests prove each rule with real imports. ADR-0008 also records the backend's package-by-feature layout and the admin web layout.

## Unreleased — React Native migration, phase 1 (ADR-0007)

- Start the React Native (Community CLI) app in `mobile/`: New Architecture, Hermes, TypeScript; same application ID `in.payplan.app` (debug builds `.rn`).
- Add the `PayPlanEngine` TurboModule over the Go engine AAR, a JS envelope decoder that rejects non-safe-integer money, a startup contract check, and Jest replay of all engine golden files. CI builds debug and release (R8) APKs.

All notable changes to PayPlan. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer.

## [Unreleased]

### Fixed
- Repair the grouped Android update (PR #40): retain Kotlin 2.4.21 because Hilt 2.61 rejects Kotlin 2.5 metadata, defer incompatible Kotlin updates in Dependabot, and regenerate all module lockfiles.

### Security
- Update the admin web development dependency `minimatch` from 11.0.9 to 11.0.10 to address the vulnerability reported by the CI OSV scan.

### Added
- **Official website** (`website/`): landing page with features, how it works, pricing, privacy and contact; the privacy policy and terms rendered from `docs/legal`; and a `/delete-account` page that meets Google Play's account-deletion rule (FR-5, NFR-13). Static HTML and CSS with colours from `design/tokens.json`, a strict Content-Security-Policy, no cookies, tracking or third-party requests, and scroll animations that respect reduced motion. Contact and operator details live in `website/site.config.json`; the release build refuses to publish while any placeholder is unfilled. A `Website` workflow deploys to GitHub Pages once the `WEBSITE_DEPLOY` variable is set; CI builds and tests the site on every PR.
- FR-22: preview custom Spend, Invest and Save percentages offline. The chosen Custom badge now matches the stored configuration (F03).
- Reviewed engineering master plan (`docs/ENGINEERING_MASTER_PLAN.md`): pinned audit baseline, accepted-versus-proposed decisions, source conflicts, missing acceptance requirements and unresolved roadmap gates. Documentation only; no architecture or implementation changes.
- **One combined plan, written on the plan row** (FR-9, Q-O): schema v5 adds `plans.mode`, `combined` in v1 with `per_source` reserved for the Plus feature that plans each income separately, so that feature needs no migration. A new `onlyCombined` flag and its unique index keep the combined plan single: SQLite counts NULLs as distinct, so the v4 index on the income source allowed two plans with no income source at all.
- **The per-income plan question is hidden for v1** (FR-9, Q-O): all income is planned together, so the onboarding choice had nothing to switch. The column, the strings and the stored preference are kept; the choice returns at M12 with Plus.
- **Changing your mind during onboarding is free** (FR-77, Q-N): the once-a-day limit on rule changes starts only when onboarding commits the plan. Every choice and re-choice inside onboarding is stored as an onboarding version, which the day's count ignores, so the first change after the plan is activated still has the whole day.
- **Fixed costs: the monthly amount while typing** (FR-12): a cost paid every few months shows "₹12,000 · Every year = ₹1,000 each month" under the amount, from the engine, before it is saved.
- **The plan rules reach the app** (FR-19–FR-24): typed engine calls for the standard rules, the recommended rule, a percentage split, a zero-based plan and an amount per month/week/day. A split whose parts do not total 100% and a zero-based plan with money left over each come back as their own answer, so the plan screens can say what is wrong instead of showing an engine error.
- **The plan is stored, append-only** (FR-19–FR-24, FR-77): schema v4 adds `plans` and `plan_versions`. Choosing a rule writes a new version and never edits an old one, so the plan's history stays readable for month-end review. The split is kept exactly as the engine gave it, so a saved plan is replayed by handing the same bytes back. A second rule change on the same day is refused with the day the last change was made and the day the next one may be (FR-77); the first choice, in onboarding, is not a change, so the user may still change their mind that day. The day boundary is the phone's own, not UTC.
- **The rules screen** (FR-19–FR-21, FR-77): all six rules — 50·30·20, 75·15·10, 80·20, 6 Jars, Custom and Zero-based — each with a short explanation, who it suits and its trade-off. Every card shows the user's own amounts: Spend per month, week and day, and each bucket's amount when the card is opened. The rule the engine suggests for the user's occupation wears a Recommended badge and nothing else is locked. Choosing a rule saves a plan version; a second change on the same day is refused with the day of the last change and the day the next one is allowed. Reached from Home.

### Changed
- **SRS v2.2 clarifications** (`docs/srs.md`, decided 2026-12-04): FR-77's once-a-day limit starts only when onboarding commits the plan, so choosing and re-choosing a rule inside onboarding costs nothing (Q-N); and v1 plans all income in **one combined view with one daily safe-to-spend number**, with salary and irregular income keeping separate engine treatment and per-income plans deferred to Plus (Q-O). FR-9, FR-82 and the plan entity in §6.3 follow.
- **SRS v2.2** (`docs/srs.md`): the commercial model is decided and changes real requirements.
  - The app works **with no account**; OTP login is only for backup, restore and paid plans (FR-1).
  - Three plans: Free; plan packs ₹49–99 once, active 1 year then read-only; PayPlan Plus ₹59/month or ₹499/year with every pack. Every new install gets a complete 30-day trial, cloud AI excluded (FR-86–FR-101, D-2, D-8).
  - Plan packs plan one big event, with the loan/EMI simulator as the one exception: a decision tool, not an event (FR-102–FR-111).
  - Scan & Pay moves from v2 into **v1** as a Plus feature; bill and receipt storage is v1, only receipt auto-fill stays v2 (FR-68–FR-71).
  - **Bill splitting is dropped**, and so is a travel pack.
  - New: money from abroad as a named income type (FR-80–FR-82, M5) and a pay-day notification driven by the credit SMS (FR-83–FR-85, M6).
  - New requirements are numbered FR-80 onward: FR-77, FR-78 and FR-79 keep their built meaning and are never renumbered.
  - Still open: D-7 (₹499 vs ₹624 a year) and D-9 (pack extension price).
- **Milestones** (`docs/CLAUDE_CODE_PROMPT.md`): M4–M19 with the founder's dated project plan; launch target 25 February 2027.
- **CLAUDE.md:** business model, the no-account rule and server-side entitlement checks.
- **The app is used without an account** (FR-1): the language choice is followed by onboarding, not by a login. Signing in moved into Settings, where it is offered for backup, restore and the paid features; logging out keeps the app working. Nothing on any other screen waits for an account.

## [0.4.0] — M3: onboarding

### Added
- **Onboarding: goals** (M3.4, FR-14, FR-15):
  - Presets (Emergency fund, Trip, Bike, Phone, Wedding, Course) and custom goals, with target, amount already saved and an optional target month (next month or later).
  - Goals are in priority order: the first gets money first; ↑ and ↓ move a goal.
  - The emergency fund (3 × monthly fixed costs, from the engine) is suggested and goes first when added: Arjun's ₹18,000 suggests ₹54,000.
  - Skippable (FR-79): with no goals the button reads "Skip for now".
- **Home: Finish setup** (FR-79): lists what onboarding left open (about you, fixed costs, goals); each item reopens its step. "I have no fixed costs" counts as answered.
- **Onboarding: fixed costs** (M3.3, FR-10–12):
  - Presets (Rent, EMI, Bills, Insurance, Phone and internet, School fees, Family support) and custom costs, with amount, due day and how often (every 1, 2, 3 or 6 months, or yearly).
  - Which income pays each cost.
  - The monthly set-aside comes from the engine: ₹12,000 yearly shows ₹1,000 a month, and the total is shown.
  - No skip: "I have no fixed costs" instead (Q-L).
- **Onboarding UX** (founder's phone check):
  - Edit forms open in place of the tapped card, titled "Editing …" and scrolled into view.
  - Selected chips are filled with the primary colour, show a ✓ and give a light vibration.
  - Whole choice rows are tappable.
  - Forms, messages and onboarding steps animate (no fade around the app lock).
  - Typing updates the form synchronously, with no lag.
- **CI:** a `preview` APK (release optimisations, debug signing, fake login) for testing real smoothness on a phone.
- **`engine-bridge`:** a typed `toPlan` call (monthly fixed, to plan, emergency fund, shortfall), with JVM tests and a device test against the real Go engine.
- **SRS:** decision Q-M (money is typed in whole rupees).
- **Onboarding screens, part 1** (M3.2):
  - **About you** (FR-6): age band and occupation, skippable (FR-79). "Under 18" explains that PayPlan is 18+ for now and blocks onboarding (Q-I).
  - **Income** (FR-7–9): type (Allowance has a short explanation beside it), amount, every month on a pay day or irregular with an estimate and a minimum (default ₹500). Choose which income pays the fixed costs (the first income or a salary by default) and one plan for all income or one per source. Problems are shown beside their fields.
  - Onboarding resumes at the stored step after a restart.
  - Money is typed in whole rupees and shown with Indian grouping (₹1,00,000).
- **Onboarding data** (M3.1): database schema v3 with `income_sources`, `fixed_costs` and `goals`, and profile columns for age band, occupation, onboarding step, "I have no fixed costs" and plan mode.
  - Domain models with validation (pay day 1–31; irregular minimum ₹0–estimate, default ₹500; repeat every 1, 2, 3, 6 or 12 months; saved ≤ target; amounts up to ₹1,000 crore).
  - Repositories: one income pays the fixed costs (FR-9); deleting an income keeps its costs; new goals go last.
  - Migration v2 → v3, with device tests.
- **SRS:** FR-79 (skippable onboarding steps) and decisions Q-I (18+ only), Q-J (monthly and irregular income), Q-K (age bands) and Q-L (fixed costs: "I have none", no skip).

## [0.3.0] — M2: Android shell

### Added
- **Go engine on Android** (M2.1, ADR-0004): `engine-bridge` module with a Kotlin API over the gomobile AAR (`PayPlanEngine`, `EngineResult`, contract check). The 17 golden files are replayed on an emulator in CI. The R8 release build packages the native engine.
- **Encrypted on-device database** (M2.2, NFR-8, ADR-0005): Room on SQLCipher.
  - A random 256-bit key, wrapped by an Android Keystore AES-GCM key, that works while the phone is locked.
  - Key loss shows an error; the data is never silently replaced with an empty database.
  - Room schemas are committed, with a CI drift check.
- **App shell and language** (M2.3a, FR-4): Hilt, Compose navigation, first-open language choice (English / മലയാളം) and Settings to change it.
  - The per-app language is kept in sync with the encrypted profile.
  - After a reset to "phone default", the saved language is restored (Q-G).
  - Storage failures show "data unavailable" with Try again.
- **Login** (M2.3b, FR-1): mobile number, then a 6-digit code.
  - Five wrong codes lock that number for 15 minutes; the lock is stored in the encrypted database.
  - Log out in Settings.
  - The code field offers the SMS code from the keyboard or autofill (FR-2, partial).
  - Runs on a fake backend until M10 (see Security).
- **Database schema v2** (`session`, `login_attempts`): the first migration, with its device test.
- **App lock** (M2.3c, FR-3): fingerprint or face, with the phone's own PIN, pattern or password as the fallback (no app PIN).
  - Asks at start and after 1 minute in the background; turning it on or off asks for unlock first.
  - Applies only while the phone has a screen lock, so a user can never be shut out.
- **CI:** the debug APK is uploaded on every run, for manual checks on a phone.
- **Docs:**
  - `docs/journal.md`, the engineering journal.
  - SRS FR-78: SMS received before the first unlock after a restart are caught up after unlock.
  - SRS decisions Q-G and Q-H.

### Changed
- **Android toolchain:** AGP 9.5.3, Gradle 9.9.3, compileSdk 37.1, Kotlin 2.4.21 (built-in Kotlin), Compose BOM 2026.11.01; lockfiles regenerated from scratch.
- **CI:** actions updated (checkout v7, setup-go v7, upload-artifact v7, gitleaks-action v3, setup-gradle v6); Dependabot groups Actions and the Android toolchain.
- **App version:** 0.3.0 (versionCode 3).

### Security
- **The login is faked in debug builds only.** `FakeAuthRepository` accepts 123456 and lives in the `debug` source set. Release builds bind `NoAuthService`, which refuses every login until the server login exists (M10).
- **While the app lock is on,** the app is hidden in the recent-apps screen and screenshots are blocked (`FLAG_SECURE`, ADR-0002 T-3).
- **Phone numbers are never printed in full:** `PhoneNumber.toString()` and the Room rows show only the last four digits.
- **Android backup is off** (`allowBackup=false`); the database key is stored in `noBackupFilesDir`.

## [0.2.0] — M1: money engine

### Added
- Engine (`engine/`): split by basis points with rupee flooring and leftover to Save (FR-24), preset rules with bucket kinds (FR-19), custom validation (FR-22), zero-based plans (FR-23), fixed-cost monthly set-aside and income shortfall (FR-12, FR-40), emergency fund target (FR-15), pay-day cycles with early/late salary (FR-36–38), daily safe to spend and month/week/day amounts (FR-20), mid-month re-plan that conserves every rupee (FR-48), month-by-month goal simulation (FR-16), goal-date check with standard rule → custom split → later date and the ₹200 floor (FR-17, FR-18), afford-check verdicts (FR-54), month-end rollover (FR-52), rule recommendation (FR-21).
- Every `CLAUDE.md` fixture as a named must-pass test; property tests (no rupee lost, moves sum to zero, more savings never later) and fuzz targets for split, re-plan and the bridge.
- `engine/mobile` gomobile bridge with JSON contract and golden files (ADR-0004); CI builds the Android AAR with a 20 MB budget.

### Changed
- ADR-0003 §3: mid-month moves are truncated toward zero per kind, remainder to Save.

### Security
- Every GitHub Action pinned to a commit SHA (version kept in a comment for Dependabot).
- Android dependency locking (`android/*/gradle.lockfile`) for the shipped and unit-test classpaths; OSV-Scanner now checks Android libraries. Manual **Gradle lockfiles** workflow regenerates them.

## [0.1.0] — M0: foundations

### Added
- Monorepo layout: `engine/`, `backend/`, `android/`, `admin-web/`, `design/`, `docs/`.
- `CLAUDE.md` project rules; ADR-0001 architecture, ADR-0002 threat model, ADR-0003 money and rounding; `docs/traceability.md`.
- Design tokens (`design/tokens.json`) with a generator for the Android Material 3 theme and admin-web CSS variables.
- Engine: `Paise` money type with rupee flooring (foundation for M1).
- Backend: chi server with `/healthz`, env config, graceful shutdown, distroless container.
- Android: Compose app shell themed from tokens, English + Malayalam strings, application ID `in.payplan.app` in one place.
- Admin web: Vite + React + TypeScript strict shell.
- CI: Go (vet, golangci-lint with staticcheck + gosec, govulncheck, race tests), Android (Lint, detekt, ktlint, unit tests, release build with R8), web (ESLint, tsc, Vitest, npm audit), gitleaks, OSV-Scanner + Grype (pinned, checksum-verified; replace Trivy, whose releases were unavailable), token drift check; Dependabot; PR template; CODEOWNERS; pre-commit gitleaks.
- Local Postgres 16 + Redis via Docker Compose.

### Changed
- App named **PayPlan**; docs moved to `docs/` and updated with decisions D-1…D-6, Q-A…Q-D and review fixes C1–C13, T1–T4 (SRS v1.1, app spec v1.1).
- Go toolchain pinned to 1.27.4 (1.24 is end-of-life and OSV-Scanner flagged its stdlib advisories); golangci-lint v2.15.0.
- Goal-date check: a target month's own contribution does not count (Q-E, ADR-0003 §6).
- Backup is end-to-end encrypted; the server stores no money data (API and data model in app spec §7.4–7.5).
