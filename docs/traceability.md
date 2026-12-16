# Traceability matrix

FR/NFR → milestone → code → tests. Generated from `docs/srs.md` on 2026-11-30, then kept up to date by hand in every PR (Definition of Done step 7).

Status: ⬜ not started · 🟨 engine done (tests green), UI/storage still to build · ✅ done (tests green) · 📄 covered by docs/design only

## Engineering planning reference

[Engineering master plan](ENGINEERING_MASTER_PLAN.md) records the reviewed baseline, findings, outstanding decisions and proposed delivery gates. It does not change FR/NFR acceptance or implementation status; no requirement is marked complete by the documentation review.

## Functional requirements

| ID | Requirement (short) | Priority | Milestone | Code | Tests | Status |
|---|---|---|---|---|---|---|
| FR-1 | The app shall be fully usable without any account; OTP login only for backup, restore and paid plans | Must | M2, M10 | android/core-data (auth: Login, PhoneNumber, stores; schema v2); android/app (LoginViewModel, LoginScreen); mobile core/auth (google.ts, PayPlanGoogleSignInModule) | LoginTest, PhoneNumberTest, LoginViewModelTest, AppViewModelTest; AuthStoresTest, MigrationTest, LoginScreenTest (device); google.test.ts | 🟨 login screen done on a fake backend (code 123456); the no-account path and server login are M10 |
| FR-2 | The app shall auto-fill the OTP from the SMS when possible | Should | M2, M10 | android/app LoginScreen (SMS OTP autofill content type; sixth digit submits) | LoginViewModelTest | 🟨 keyboard/autofill hint only; SMS Retriever needs the real MSG91 message (M10) |
| FR-3 | The app shall offer an app lock using the phone's fingerprint/face unlock with a PIN fa… | Must | M2 | android/app (lock: AppLockPolicy, AppLock, BiometricAuthenticator; LockScreen; Settings switch; FLAG_SECURE) | AppLockPolicyTest, AppViewModelTest; AppLockScreensTest, ProfileRepositoryTest (device) | ✅ (prompt itself checked by hand on a phone; emulator has no enrolled biometrics) |
| FR-4 | The app shall support English and Malayalam, chosen at first open and changeable later | Must | M2 | android/app (AppViewModel, LanguageScreen, SettingsScreen, AppCompatLocaleController); android/core-data (ProfileRepository) | AppViewModelTest; LanguageScreensTest, ProfileRepositoryTest (device) | ✅ (Malayalam text needs native-speaker review) |
| FR-5 | Export data and delete the account | Must | M2, M9, M15 | useLocalData.ts, exportCsv.ts, exportWorkbook.ts, PayPlanShareModule.kt, PayPlanStoreModule.kt, PayPlanDatabase.kt | settings.test.tsx, exportCsv.test.ts, PayPlanStoreTest.kt | 🟨 CSV/workbook cover all logged expenses, plan inputs, goal savings ledger history, current cycle and latest 50 scan records. Local erase wipes SQLCipher DB + Keystore key. Server account and backup deletion pending. |
| FR-6 | Onboarding shall ask age band and occupation (student, first job, salaried, freelancer,… | Must | M3 | android/app ui/onboarding (AboutYouScreen, AboutYouViewModel) | AboutYouViewModelTest; OnboardingScreensTest (device) | 🟨 entered, stored, skippable; the rule suggestion uses it in M4 |
| FR-7 | The user shall add one or more income sources with type, amount, frequency and pay day… | Must | M3 | android/app ui/onboarding (IncomeScreen, IncomeViewModel); ui/common/Rupees | IncomeViewModelTest, RupeesTest; OnboardingScreensTest (device) | 🟨 entered and stored; cycles start on the pay day in M7 |
| FR-8 | For irregular income, the app shall ask an estimate and a minimum; the minimum defaults… | Must | M3 | android/app ui/onboarding (IncomeScreen, IncomeViewModel) | IncomeViewModelTest | 🟨 estimate and minimum stored; planning from the minimum in M4 |
| FR-9 | One combined plan in v1 (Q-O); which income pays fixed costs… | Must | M3, M4 | android/app ui/onboarding (IncomeScreen, IncomeViewModel), android/core-data PlanRepository.kt + plans.mode and plans.onlyCombined (schema v5) | IncomeViewModelTest, PlanRepositoryTest.thePlanForAllIncomeIsCombined, PlanRepositoryTest.aSecondCombinedPlanIsRefusedByTheDatabase, MigrationTest.v4ToV5KeepsEveryRecordAndDefaultsTheModeToCombined, MigrationTest.afterV5OnlyOneCombinedPlanCanExist, OnboardingScreensTest.v1NeverAsksWhetherToPlanEachIncomeSeparately | 🟨 one combined plan; the per-income choice is hidden until M12 (Plus) |
| FR-79 | Optional onboarding steps may be skipped and finished later from Home; fixed costs accept "I have none" | Must | M3 | android/app ui/onboarding; ui/home (HomeScreen, HomeViewModel); mobile features/plan (HomeScreen, useFinishSetup), app/AppRoot setup routes | AboutYouViewModelTest, FixedCostsViewModelTest, GoalsViewModelTest, HomeViewModelTest; HomeScreenTest (device) | ✅ |
| FR-10 | The app shall offer preset fixed costs (Rent, EMI, Bills, Insurance, Phone & internet,… | Must | M3 | android/app ui/onboarding (FixedCostsScreen, FixedCostsViewModel) | FixedCostsViewModelTest; FixedCostsScreenTest (device) | ✅ |
| FR-11 | The user shall add a custom fixed cost with name, amount, due day, repeat (monthly / ev… | Must | M3 | android/app ui/onboarding (FixedCostsScreen, FixedCostsViewModel) | FixedCostsViewModelTest | 🟨 name, amount, due day, repeat, paying income; end date stored but entered in M7 (FR-13) |
| FR-12 | Non-monthly costs shall be set aside monthly as amount ÷ months between payments | Must | M1, M3 | engine fixed.go; engine-bridge ToPlan.kt; android/app plan/FixedCostMath; mobile domain/plan.ts monthlySetAside, onboarding FixedCostSheet | ToPlanTest; ToPlanDeviceTest (device, real engine); FixedCostsViewModelTest | ✅ |
| FR-13 | A cost with an end date shall stop on that date and the app shall ask where the freed m… | Should | M3 | | | ⬜ |
| FR-14 | The app shall offer preset goals and a custom goal with name, target, amount already sa… | Must | M3 | android/app ui/onboarding (GoalsScreen, GoalsViewModel); core-data PlanInputsRepository, GoalSavingsLedger, Room `goal_contributions` v17; mobile GoalScreen, GoalDetailScreen, GoalRoadmapSheet, GoalSavingsPanel | GoalsViewModelTest; GoalsScreenTest, PlanInputsRepositoryTest, MigrationTest (v16→v17), PayPlanStoreTest; onboarding.test.tsx, goalLedger.test.tsx | ✅ |
| FR-15 | The app shall suggest an emergency fund of 3 × monthly fixed costs as the first goal; t… | Must | M1, M3 | engine/fixed.go; engine-bridge ToPlan.kt; android/app plan/FixedCostMath, ui/onboarding (GoalsViewModel) | TestFixtureToPlan; ToPlanDeviceTest; GoalsViewModelTest; GoalsScreenTest (device) | ✅ |
| FR-16 | With no target date, the app shall calculate a ready-by month by month-by-month simulat… | Must | M1, M4 | engine/goals.go (`SimulateGoals`, `SimulateGoalsBreakdown`), engine/mobile/mobile.go (`simulateGoals`, `simulateGoalsBreakdown`); mobile domain/plan.ts, features/plan (`GoalDates`, `GoalRoadmapSheet`, `useHome`, `HomeScreen`) | TestFixtureGoalDates, TestPropertyMoreSavingsNeverLater, TestSimulateGoalsBreakdownAcceptance, TestSimulateGoalsBreakdownDuplicateNamesAndIDs, TestSimulateGoalsBreakdownEdgeCases, TestMobileGolden (`simulate_goals_breakdown`); plan.test.ts, plan.test.tsx | ✅ |
| FR-17 | With a target date, the app shall check it and, if missed, suggest in order: a standard… | Must | M1, M4 | engine/goalcheck.go; mobile domain/goalCheck.ts, features/plan (useGoalCheck, GoalCheckCard, RuleDetailScreen, CustomSplitScreen, HomeScreen) | TestFixtureGoalDateCheckCustomSplit, TestGoalDateCheckTargetMonthNotCounted; goalCheck.test.ts, plan.test.tsx | ✅ |
| FR-18 | The app shall not suggest a split that leaves daily spend below a floor (default ₹200/d… | Must | M1, M4 | engine/goalcheck.go; core-data ProfileRepository.setDailyFloor; mobile SettingsScreen, CustomSplitScreen, GoalCheckCard | TestGoalCheckRespectsFloor; ProfileRepositoryTest, PayPlanStoreTest, settings.test.tsx, plan.test.tsx | ✅ |
| FR-19 | The app shall offer rules: 50·30·20, 75·15·10, 80·20, 6 Jars, Custom (presets 70·15·15,… | Must | M1, M4 | engine/rules.go, android/engine-bridge Plan.kt, android/app PlanMath.kt, RulesScreen.kt, mobile features/plan RuleListScreen.tsx, domain/plan.ts | TestStandardRulesAreValidAndIndependent, PlanDeviceTest.theSixStandardRulesAreOfferedAndEachTotalsOneHundredPercent, RulesScreenTest.everyRuleIsExplainedWithWhoItSuitsAndItsTradeOff, PlanMathTest.everyStandardRuleIsOfferedWithItsShares, plan.test.tsx "rule list" | 🟨 |
| FR-20 | Each rule screen shall show the user's own amounts per month, week and day, and the goa… | Must | M1, M4 | engine/daily.go, android/engine-bridge Plan.kt, android/app PlanMath.kt, RulesScreen.kt, engine/summary.go, mobile RuleDetailScreen.tsx | TestFixtureSplit751510, PlanTest.periodsReadsMonthWeekAndDay, PlanDeviceTest.seventyFiveFifteenTenOnArjunsToPlan, RulesScreenTest.theUsersOwnAmountsAreOnTheCard, PlanMathTest.sevenFiveFifteenTenShowsArjunsOwnAmounts, TestSummarizeRuleArjun, plan.test.tsx "rule detail" | 🟨 |
| FR-21 | The app shall recommend one rule from the user's profile without locking the others | Must | M1, M4 | engine/recommend.go, android/engine-bridge Plan.kt, android/app PlanMath.kt, RulesScreen.kt, mobile RuleListScreen.tsx | TestRecommend, PlanDeviceTest.recommendMatchesTheOccupation, RulesScreenTest.oneRuleWearsTheRecommendedBadgeAndAnotherCanStillBeChosen, PlanMathTest.theRecommendedRuleFollowsTheOccupation, plan.test.tsx "rule list" | 🟨 |
| FR-22 | Custom shall only save when parts total 100% | Must | M1, M4 | engine/rules.go, android/engine-bridge Plan.kt, CustomEditor.kt, CustomEditorViewModel.kt, mobile CustomSplitScreen.tsx, useCustomSplit.ts | CustomRuleTest, RulesScreenTest, TestSRSAcceptance/FR-22, PlanTest.aSplitOverOneHundredPercentIsItsOwnAnswer, PlanDeviceTest.aSplitThatDoesNotTotalOneHundredPercentIsRefused, plan.test.tsx "custom" | 🟨 Offline draft preview; activation awaits F05/F06. |
| FR-23 | Zero-based shall let the user give every rupee a named job until ₹0 is left | Must | M1, M4 | engine/split.go, android/engine-bridge Plan.kt, mobile ZeroBasedScreen.tsx, useZeroBased.ts | TestFixtureFreelanceZeroBased, TestSRSAcceptance/FR-23, PlanDeviceTest.zeroBasedNeedsEveryRupeeToHaveAJob, plan.test.tsx "zero-based", plan.test.ts zeroBased | 🟨 |
| FR-24 | The split shall pay fixed costs first, floor each bucket to the rupee and put leftover… | Must | M1, M4 | engine/split.go, android/engine-bridge Plan.kt | TestPropertySplit, FuzzSplit, TestSplitLeftoverGoesToSave, PlanDeviceTest.everySplitKeepsEveryRupee | 🟨 |
| FR-77 | The rule or its percentages may change at most once a day, from when onboarding commits the plan (Q-N)… | Should | M4, M7 | android/core-data PlanRepository.kt, android/app ui/plan/RulesViewModel.kt | PlanRepositoryTest.aSecondChangeOnTheSameDayIsBlocked, PlanRepositoryTest.theNextDayTheRuleCanChangeAgain, RulesViewModelTest.everyChoiceMadeDuringOnboardingIsFree, RulesViewModelTest.theFirstChangeAfterOnboardingHasTheWholeDay, RulesScreenTest | 🟨 |
| FR-25 | The user shall add a spend manually (amount, bucket, category, note) | Must | M5 | engine `Status`, core-data `spends` (v6), `ledger.*` store methods, Home Add spend | engine/ledger_test.go, golden spend_status_10_dec, PayPlanStoreTest, SpendRepositoryTest, MigrationTest v5→v6, plan.test.tsx | 🟡 manual only; cycles from pay day follow |
| FR-26 | The user shall add a spend by voice ("Spent 200 on tea"); the app shall show the parsed… | Must | M5 | `domain/spokenSpend.ts`, `features/plan/hooks/useVoiceSpend.ts`, HomeScreen | `domain/spokenSpend.test.ts`, `features/plan/plan.test.tsx` | 🟨 |
| FR-27 | With the user's permission, the app shall read new bank and UPI SMS on the phone and cr… | Must | M6 | mobile/android/sms-parser (SmsParser, SmsRules), app sms/ (SmsReceiver, SmsCatchUp, SmsNotifier), features/sms, Settings → Bank SMS tracking | SmsCorpusTest, SmsInboxTest, sms.test.tsx | ✅ |
| FR-28 | The SMS reader shall accept only known bank/UPI sender IDs and shall skip OTP and promo… | Must | M6 | mobile/android/sms-parser (SmsParser, SmsRules) (DLT sender list, OTP and promo filters) | SmsCorpusTest, SmsCaptureTest | ✅ |
| FR-29 | Only amount, merchant/person, date, account last 4 digits and an SMS hash shall be stor… | Must | M6 | mobile/android/sms-parser (SmsParser, SmsRules) result types, core-data `sms_*` tables (v9), LocalSmsInbox | SmsParserTest (no SMS text in results), PayPlanStoreTest (item fields) | ✅ |
| FR-30 | A credit SMS shall never enter the plan without the user's choice: an income source, "N… | Must | M6 | core-data `sms_*` tables (v9), LocalSmsInbox (markIncome, notInPlan, later), SmsReviewScreen | SmsInboxTest, sms.test.tsx | ✅ |
| FR-31 | A debit shall offer "Don't track"; transfers between the user's own accounts shall be i… | Must | M6 | mobile/android/sms-parser (SmsParser, SmsRules) (own transfer, refund, reversal, failed), core-data `sms_*` tables (v9), LocalSmsInbox (applyMatch, rules, accounts) | SmsCorpusTest, SmsInboxTest, sms.test.tsx | ✅ |
| FR-32 | The user shall set "Always ignore" for a sender or person and choose which bank account… | Must | M6 | | | ⬜ |
| FR-33 | Unsorted items shall wait in a list with a weekly reminder | Should | M6 | core-data `SmsInbox` (`unsorted`, `dismissUnsorted`); app `AlertReceiver`, `AlertNotifier` (`payplan://sms`); domain `alerts.ts` (`sms_unsorted`); features/sms `SmsReviewScreen.tsx` | `SmsInboxTest`, `AlertsTest`, `alerts.test.ts`, `sms.test.tsx` | ✅ |
| FR-34 | The same spend from SMS and voice within ±2 hours and the same amount shall merge | Should | M6 | core-data `SpendDao.findMergeCandidate`, `SmsDao.findManualMergeCandidate`, `SmsInbox` (`capture`, `mergeManualSpend`, `undo`); app `PayPlanStore` (`ledger.addSpend`) | `SmsInboxTest`, `PayPlanStoreTest` | ✅ |
| FR-35 | ATM withdrawals shall move to a cash wallet, not count as spent; credit card spends cou… | Should | M6 | `sms-parser` (`SmsInstrument`, `SmsRules`, `SmsParser`); core-data `SmsTransactionEntity.instrument` (v13), `SmsInbox` (`cashWallet`, `moveToWallet`); features/plan `useHome.ts`, `HomeScreen.tsx`; features/sms `SmsItemCard.tsx` | `SmsParserTest`, `SmsCaptureTest`, `MigrationTest`, `SmsInboxTest`, `plan.test.tsx`, `sms.test.tsx` | ✅ |
| FR-78 | SMS received after a restart, before the first unlock, captured after unlock (catch-up) | Must | M6 | SmsCatchUp (inbox since the last mark), SmsBootReceiver, receivers not direct-boot aware, unique `smsHash` | SmsInboxTest (duplicate), SmsParserTest (hash) | 🟨 device reboot test still manual |
| FR-36 | The cycle shall run from the user's pay day to the day before the next pay day | Must | M1, M5 | engine/cycle.go; mobile `cycles` (v7), Home month | TestSRSAcceptance/FR-36, TestPayDay31AndShortMonths, CycleRepositoryTest, plan.test | 🟨 app done; SMS salary in M6 |
| FR-37 | A new cycle shall start only when the salary is seen (SMS) or confirmed by the user; if… | Must | M1, M5 | engine/cycle.go; Home salary card | TestEarlyAndLateSalary, plan.test | 🟨 manual confirm; SMS in M6 |
| FR-38 | A salary-like credit up to 5 days early shall prompt "Is this your salary? Start the ne… | Should | M1, M5 | engine/cycle.go; Home salary card | TestEarlyAndLateSalary, plan.test | 🟨 manual confirm; SMS in M6 |
| FR-39 | If salary is lower or higher than expected, the app shall re-split on the real amount (… | Should | M1, M7 | engine/cycle_income.go (`ResolveCycleIncome`); core-data Room v15 (`cycles`); Home & SmsReview `SalaryConfirmSheet` | cycle_income_test.go, MigrationTest, CycleRepositoryTest, domain/plan.test.ts, plan.test.tsx | ✅ |
| FR-40 | If income is less than fixed costs, the app shall warn and offer to cut a cost or use s… | Must | M1, M7 | engine/cycle_income.go, engine/fixed.go; HomeScreen shortfall recovery & `SalaryConfirmSheet` | cycle_income_test.go, plan.test.tsx | 🟨 Shortfall gap & actions shipped (Use own savings / Edit fixed costs / Update income); full "No income" mode deferred to its own PR |
| FR-41 | Home shall show safe to spend today, each bucket's left/used, goals with ready-by dates… | Must | M5 | mobile features/plan HomeScreen.tsx, useHome.ts; engine/daily.go | plan.test.tsx "home: safe to spend today" | 🟨 Safe to spend, buckets and goal dates; spends kept for the session until spend storage lands |
| FR-42 | The app shall alert when a bucket reaches 80% and 100% used | Must | M5 | domain/alerts.ts `planAlerts` (Spend, engine `percentOf`); app/alertsSync.ts; PayPlanAlertsModule | domain/alerts.test.ts, app/alertsSync.test.tsx | ✅ Spend bucket |
| FR-43 | The app shall send salary-day, bill-due and weekly-summary alerts | Must | M5 | domain/alerts.ts (`billDueDays` for monthly & anchored 2/3/6/12-month costs); FixedCost `nextDueYearMonth` (v14); AlertScheduler, AlertReceiver | domain/alerts.test.ts, onboarding.test.tsx, AlertsTest.kt, MigrationTest.kt | ✅ |
| FR-44 | The user shall choose which alerts to receive and set quiet hours | Must | M5 | features/alerts (Settings → Alerts), domain/alerts.ts `afterQuiet` | features/alerts/alerts.test.tsx, domain/alerts.test.ts | ✅ |
| FR-45 | The user shall change the plan (rule, percentages, incomes, fixed costs, goals) from th… | Must | M7 | mobile/src/features/plan/screens/ChangePlanScreen.tsx, components/ChooseRule.tsx | change.test.tsx: once a plan is saved, choosing a rule opens the change screen | 🟨 |
| FR-46 | The user shall choose when the change starts: right now, next month, or a picked month… | Must | M7 | mobile/src/features/plan/hooks/useChangePlan.ts, hooks/usePlan.tsx | change.test.tsx: change from a month | ✅ |
| FR-47 | Before saving, the app shall show before → after: spend left, daily spend, extra saved,… | Must | M7 | mobile/src/features/plan/hooks/useChangePlan.ts, screens/ChangePlanScreen.tsx | change.test.tsx: change now, change from a month | ✅ |
| FR-48 | A change "right now" shall keep money already spent and apply the new rule only to the… | Must | M1, M7 | engine/replan.go, mobile/src/features/plan/hooks/useHome.ts | TestFixtureChangeNow10Dec, TestPropertyReplanConserves, FuzzReplan, change.test.tsx: change now | ✅ |
| FR-49 | A future change shall show as Scheduled with Edit and Cancel until it starts | Must | M7 | mobile/src/domain/planVersions.ts, screens/HomeScreen.tsx, core-data PlanVersions.kt (cancel) | change.test.tsx: cancel; PlanRepositoryTest.cancellingAScheduledChangeIsNotADayChange | ✅ |
| FR-50 | Every change shall create a new plan version; old versions are kept for history | Must | M7 | mobile/src/domain/planVersions.ts, screens/HomeScreen.tsx (history) | change.test.tsx; PlanRepositoryTest | ✅ |
| FR-51 | At cycle end the app shall show a review: saved vs plan, top spending categories, goal-… | Must | M9 | engine/ledger.go (ByCategory, PercentOf), mobile/src/features/plan/hooks/useMonthEnd.ts, screens/MonthEndScreen.tsx | TestByCategoryBiggestFirstThenByName, TestPercentOfRoundsDown, monthEnd.test.tsx | 🟨 |
| FR-52 | Unspent Spend shall roll to Save by default (or to next month's Spend if the user chooses) | Must | M1, M9 | engine/rollover.go, core-data ledger/Cycles.kt (`close`, `rolloverConfirmed`), GoalSavingsLedger, mobile/src/domain/monthBudget.ts, hooks/useMonthEnd.ts, screens/MonthEndScreen.tsx | TestFixtureDecemberSplitAndRollover, CycleRepositoryTest, MigrationTest (v16→v17 rollover reconciliation), PayPlanStoreTest, monthEnd.test.tsx | ✅ |
| FR-53 | The user shall share a summary card with amounts hidden | Should | M9 | mobile share/PayPlanShareModule.kt + ShareDrawing.kt (picture card), core/share, features/plan/hooks/useMonthShare.ts (monthCard: percent and goal months only) | monthEnd.test.tsx "never a rupee amount", PayPlanShareModuleTest | ✅ |
| FR-54 | The assistant shall answer "Can I afford ₹X?" with a verdict (OK / Not now / Tight), th… | Must | M8 | engine/afford.go, engine/fund.go, mobile domain/ask/answer.ts, AskScreen.tsx | TestFixturePhoneFund, TestFundPurchase*, ask.test.tsx "first ten questions" | ✅ |
| FR-55 | All numbers in any answer shall come from the engine; the AI shall never calculate | Must | M8 | mobile domain/ask/answer.ts (every amount from PlanMath), router.ts (on the phone, no network) | ask.test.tsx (recorded engine output) | 🟨 |
| FR-56 | The user shall choose Pro (clear, calm) or Buddy (casual, Manglish allowed) style | Must | M8 | core-data ProfileRepository.setPersona, store `profile.setPersona`, mobile AskScreen.tsx (i18n `askBuddy`) | PayPlanStoreTest persona, ProfileRepositoryTest, ask.test.tsx "Buddy" | ✅ |
| FR-57 | v1 shall answer fixed questions (afford check, today's spend, goal date, what-if) with… | Must | M8 | mobile domain/ask/answer.ts (every amount from PlanMath), router.ts (on the phone, no network) | ask.test.tsx (recorded engine output) | 🟨 |
| FR-58 | Answers shall offer quick chips (e.g | Must | M8 | mobile domain/ask/chips.ts, AskScreen.tsx | ask.test.tsx "Buy anyway", "Show more" | ✅ |
| FR-59 | The assistant shall accept voice input and speak replies using the phone's built-in speech | Must | M8 | mobile speech/PayPlanSpeechModule.kt (on-device only), core/speech, useAsk listen/say | ask.test.tsx "spoken question", "without an on-device recogniser" | 🟨 |
| FR-60 | The assistant shall refuse off-topic requests and any investment, tax or legal advice,… | Must | M8 | mobile domain/ask/router.ts (ADVICE) | questions.test.ts "refusals", ask.test.tsx "advice is refused" | ✅ |
| FR-61 | On supported phones, free-form questions shall be answered by an on-device model | Later (v1.5) | Later | | | ⬜ |
| FR-62 | Free-form questions on any phone shall use a cloud model through the backend, with stre… | Later (v2) | Later | | | ⬜ |
| FR-63 | If the AI fails or times out, the assistant shall fall back to the engine/template answer | Must | M8 | | | ⬜ |
| FR-64 | The user may turn on a floating bubble that stays on screen after the app is closed; it… | Later (v2) | Later | | | ⬜ |
| FR-65 | Tapping the bubble shall listen to a question, check the plan and reply on screen and b… | Later (v2) | Later | engine/afford.go (verdict) | TestSRSAcceptance/FR-65 | 🟨 |
| FR-66 | After an OK answer, the user may add the spend to a bucket in one tap; it is matched la… | Later (v2) | Later | | | ⬜ |
| FR-67 | The bubble can be hidden by dragging to × and turned off in Settings | Later (v2) | Later | | | ⬜ |
| FR-68 | The user may scan a UPI QR, type the amount, pick a bucket and see a budget check befor… | Must | M14 | mobile domain/scanpay/upi.ts, domain/entitlement.ts, core/entitlement (trial stub until M12), features/scanpay, app scanpay/PayPlanScanPayModule (Google code scanner) | upi.test.ts, scanpay.test.tsx "Fresh Mart ₹540", "Free shows the upgrade prompt" | ✅ |
| FR-69 | "Pay with UPI app" shall open the user's own UPI app through the standard UPI intent; t… | Must | M14 | app scanpay/PayPlanScanPayModule, UpiHandOff; domain/scanpay/upi.ts upiPayLink | UpiHandOffTest, scanpay.test.tsx | 🟨 built and tested; the acceptance check on real phones with GPay, PhonePe and Paytm is still to do |
| FR-70 | The payment shall be confirmed by matching the bank SMS | Must | M14 | core-data scanpay/ScanPayments, SmsInbox.capture, `scan_payments` (Room v11) | ScanPaymentsTest, MigrationTest v10→v11, PayPlanStoreTest, scanpay.test.tsx | ✅ |
| FR-71 | The user may photograph a bill or receipt; the app reads amount and shop on the phone a… | Later (v2) | Later | | | ⬜ |
| FR-72 | Admins shall never see any user's money data (amounts, merchants, buckets, goals) | Must | M10 | | | ⬜ |
| FR-73 | Admins shall see totals (signups, active users, retention, rule popularity from privacy… | Must | M10 | | | ⬜ |
| FR-74 | Admins shall update SMS parser rules, presets, defaults, assistant prompts and feature… | Must | M10 | | | ⬜ |
| FR-75 | Admins shall handle support tickets and data export/deletion requests with proof of com… | Must | M10 | | | ⬜ |
| FR-76 | Every admin action shall be written to an append-only audit log; roles are Super admin,… | Must | M10 | | | ⬜ |

| FR-80 | The income types offered shall include money from abroad, named in English and Malayalam | Must | M5 | | | ⬜ |
| FR-81 | Money from abroad shall be planned as irregular income by default | Must | M5 | | | ⬜ |
| FR-82 | A household with a local salary and money from abroad may plan each separately | Must | M5 | | | ⬜ |
| FR-83 | A credit SMS matching an income source shall notify within a minute with a plan action | Must | M6 | SmsNotifier credit notification; SmsReviewScreen salary → start the month | sms.test.tsx | 🟨 notification within a minute verified on a phone only |
| FR-84 | The pay-day notification fires from the SMS, not the date; a quieter reminder at 20:00 | Must | M6 | SmsNotifier (credit SMS); salary alert at 20:00 skipped after a credit (`Alerts.skip`) | AlertsTest.kt, domain/alerts.test.ts | ✅ |
| FR-85 | The pay-day notification runs on the phone; no server push | Must | M6 | SmsNotifier (local notifications only) |  | ✅ |
| FR-86 | Three plans (Free, Plan pack, PayPlan Plus); Settings shows the active plan and expiry | Must | M12 | | | ⬜ |
| FR-87 | Every new install gets PayPlan Plus free for 30 days, with no card | Must | M12 | | | ⬜ |
| FR-88 | The trial includes every Plus feature and every pack, except cloud AI | Must | M12 | | | ⬜ |
| FR-89 | The trial is bound to the Google Play account; reinstalling grants no second trial | Must | M12 | | | ⬜ |
| FR-90 | Day 28 shows the user's own month, then names exactly what Free loses | Must | M12 | | | ⬜ |
| FR-91 | Trial end moves to Free without deleting anything; extra data becomes read-only | Must | M12 | | | ⬜ |
| FR-92 | Free excludes scan and pay, backup, bill storage, >1 goal + EF, >2 months editable | Must | M12 | | | ⬜ |
| FR-93 | A pack is a one-time purchase, ₹49–99, active 365 days from purchase | Must | M12 | | | ⬜ |
| FR-94 | An expired pack is read-only: readable, exportable, bills downloadable; no edits | Must | M12 | | | ⬜ |
| FR-95 | A pack may be extended by a further 365 days with a one-time purchase | Should | M12 | | | ⬜ |
| FR-96 | Plus at ₹59/month or ₹499/year via Google Play Billing, including every pack | Must | M12 | | | ⬜ |
| FR-97 | Entitlements verified server-side against the Google Play Developer API | Must | M10, M12 | | | ⬜ |
| FR-98 | Entitlements valid offline 14 days, then fall back to Free with a clear message | Must | M10, M12 | | | ⬜ |
| FR-99 | Cloud AI capped at 100 questions per subscriber per month, counted server-side | Must (v2) | Later | | | ⬜ |
| FR-100 | A purchase restores on any phone the user signs in to, without contacting support | Must | M10, M12 | | | ⬜ |
| FR-101 | The app never pays, holds money or stores a card; purchases happen in Google Play | Must | M12 | | | ⬜ |
| FR-102 | A pack splits an event budget into 6+ parts that do not count toward the Free goal limit | Must | M11 | | | ⬜ |
| FR-103 | Each part is funded by its own due date, not all by the final date | Must | M11 | | | ⬜ |
| FR-104 | Vendor list with advance paid, balance due per vendor and a running total owed | Must | M11 | | | ⬜ |
| FR-105 | Contributions from other people reduce the user's own monthly target | Must | M11 | | | ⬜ |
| FR-106 | Attach a compressed bill to a payment | Must | M11, M13 | ReceiptImageProcessor.kt, Receipts.kt, ReceiptsScreen.tsx | ReceiptsValidationTest.kt, ReceiptImageProcessorTest.kt, receipts.test.tsx | 🟨 Local spend attachments under 200,000 bytes. Event pack integration pending. |
| FR-107 | A what-if shows the new monthly amount before the change is applied | Must | M11 | | | ⬜ |
| FR-108 | Month-by-month checklist with a reminder before each milestone | Must | M11 | | | ⬜ |
| FR-109 | The whole pack plan exports and shares as a PDF | Must | M11 | | | ⬜ |
| FR-110 | Pack and its bills are backed up for pack buyers; all other backup is Plus | Must | M11, M13 | | | ⬜ |
| FR-111 | A detected payment that could belong to an active pack asks before being applied | Must | M11 | | | ⬜ |

## Non-functional requirements

| ID | Area | Target | Milestone | Evidence | Status |
|---|---|---|---|---|---|
| NFR-1 | Performance | Cold start under 2 s | M2, M11 |  | ⬜ |
| NFR-2 | Performance | Under 1 s | M11 |  | ⬜ |
| NFR-3 | Performance | Under 1 s; cloud AI first words under 3 s | M11 |  | ⬜ |
| NFR-4 | Size | Under 30 MB (on-device AI model downloaded only on request) | M11 |  | ⬜ |
| NFR-5 | Accuracy | 100% match on all engine fixtures; integer paise only | M1, M11 | engine/fixtures_test.go (every CLAUDE.md fixture); forbidigo bans floats in engine | ✅ |
| NFR-6 | Accuracy | ≥ 98% correct for supported banks; unknown formats go to Unsorted | M11 | sms-parser corpus (55 synthetic messages, 18 banks), unknown formats → `unsorted` | 🟨 synthetic corpus 100%; real-SMS corpus still to collect |
| NFR-7 | Offline | Home, entries, plan, templates all work offline; sync when online | M11 |  | ⬜ |
| NFR-8 | Security | Encrypted database; keys in Android Keystore | M0, M2, M11 | ADR-0005; android/core-data (EncryptedDatabaseTest, DatabaseKeyProviderTest) | 🟨 |
| NFR-9 | Security | TLS 1.3 (API 26–28: TLS 1.2 with strong AEAD ciphers only); server database encrypted; backups end-to-end encrypted; phone numbers stored as HMAC-SHA256 with a server-held key | M0, M11 | ADR-0001 §3 (TLS), ADR-0002 T-6 | 📄 |
| NFR-10 | Security | Access token 15 min, refresh token rotated; admin 2FA, 30-min admin sessions | M0, M11 | ADR-0002 T-5, T-8 | 📄 |
| NFR-11 | Privacy | Read on phone only; OTPs skipped; SMS text never uploaded | M0, M11 | ADR-0002 T-2 | 📄 |
| NFR-12 | Privacy | Only bucket totals and goal dates, computed on the phone per request; never SMS text or merchant history | M0, M11 | ADR-0001 §2.6, ADR-0002 T-11 | 📄 |
| NFR-13 | Privacy / legal | Consent screen, data export, account delete within 30 days | M0, M11 | ADR-0002 T-15; docs/legal/ (privacy policy, terms, promise checklist) | 📄 |
| NFR-14 | Reliability | 99.5% monthly | M10, M11 |  | ⬜ |
| NFR-15 | Reliability | Daily database backup; restore tested monthly; recovery within 4 h | M10, M11 |  | ⬜ |
| NFR-16 | Reliability | SMS capture and alerts survive app close and phone restart on top 5 Indian phone brands | M10, M11 |  | ⬜ |
| NFR-17 | Usability | New user reaches a ready plan in under 3 minutes | M11 |  | ⬜ |
| NFR-18 | Usability | English + Malayalam (i18n ready; Hindi after launch, D-6); scalable text; screen-reader labels; colour never the only signal | M2, M11 |  | ⬜ |
| NFR-19 | Compatibility | Android 8.0 (API 26) and newer | M2, M11 |  | ⬜ |
| NFR-20 | Cost | Monthly AI budget alert and hard limit; v1 needs no paid AI | M11 |  | ⬜ |
| NFR-21 | Maintainability | Forced update for critical money-calculation fixes; parser rules updated from the server | M0, M11 | CI gates; forced update in M10 | 📄 |
| NFR-22 | Observability | Alerts on server errors, slow APIs, sync failures and SMS parse-failure rate | M0, M11 | Planned M10 (CloudWatch alarms) | 📄 |

Dependency security maintenance (ADR-0002 T-13): admin web minimatch updated to 11.0.10 on 2026-12-07 for the OSV finding in PR #37; see docs/journal.md.
