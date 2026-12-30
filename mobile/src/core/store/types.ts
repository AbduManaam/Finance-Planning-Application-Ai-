/**
 * Shapes of the encrypted store's data (mirrors StoreJson.kt). Money is
 * integer paise, dates are "YYYY-MM-DD", target months are YYYYMM numbers.
 */

export type Language = 'en' | 'ml' | 'hi';
export type OnboardingStep =
  | 'about_you'
  | 'income'
  | 'fixed_costs'
  | 'goals'
  | 'done';
export type AgeBand = '18_24' | '25_34' | '35_44' | '45_59' | '60_plus';
export type Occupation =
  | 'student'
  | 'first_job'
  | 'salaried'
  | 'freelancer'
  | 'family'
  | 'retired'
  | 'other';

/** The text font (Settings, onboarding); "system" is the phone's own. */
export type Font = 'system' | 'inter' | 'jakarta' | 'serif';

/** The assistant's reply style (FR-56). */
export type Persona = 'pro' | 'buddy';

export interface Profile {
  language: Language;
  /** "pro" or "buddy" (FR-56); other stored values read as "pro". */
  persona: string;
  dailyFloorPaise: number;
  appLockEnabled: boolean;
  ageBand: AgeBand | null;
  occupation: Occupation | null;
  onboardingStep: OnboardingStep;
  noFixedCosts: boolean;
  planPerSource: boolean;
  /** One of Font; other stored values read as "system". */
  font: string;
  /** Optional display name shown on Home & Profile sheet. */
  displayName?: string | null;
}

export type IncomeType =
  | 'salary'
  | 'freelance'
  | 'business'
  | 'pension'
  | 'rent'
  | 'allowance'
  | 'other';

export interface IncomeSource {
  /** 0 for a new income. */
  id: number;
  type: IncomeType;
  name: string;
  amountPaise: number;
  frequency: 'monthly' | 'irregular';
  payDay: number | null;
  minimumPaise: number | null;
  paysFixedCosts: boolean;
}

export type FixedCostPreset =
  | 'rent'
  | 'emi'
  | 'bills'
  | 'insurance'
  | 'phone_internet'
  | 'school_fees'
  | 'family_support';

export interface FixedCost {
  id: number;
  preset: FixedCostPreset | null;
  name: string;
  amountPaise: number;
  dueDay: number;
  /** 1, 2, 3, 6 or 12. */
  repeatMonths: number;
  paidFromIncomeId: number | null;
  endsOnEpochDay: number | null;
  /** Optional anchor "YYYYMM" for non-monthly bills (`repeatMonths > 1`, FR-43). */
  nextDueYearMonth?: number | null;
}

export type GoalPreset =
  | 'emergency_fund'
  | 'trip'
  | 'bike'
  | 'phone'
  | 'wedding'
  | 'course';

export type GoalStatus = 'active' | 'archived';

export interface Goal {
  id: number;
  preset: GoalPreset | null;
  name: string;
  targetPaise: number;
  savedPaise: number;
  /** YYYYMM, e.g. 202706. */
  targetYearMonth: number | null;
  /** 1 is filled first. */
  priority: number;
  status?: GoalStatus;
}

export type GoalContributionType =
  | 'opening'
  | 'contribution'
  | 'withdrawal'
  | 'correction'
  | 'rollover';

export type GoalContributionSource =
  | 'onboarding'
  | 'manual'
  | 'month_end'
  | 'migration'
  | 'reversal';

export type GoalLedgerProblem =
  | 'AmountNotPositive'
  | 'AmountTooLarge'
  | 'NoteTooLong'
  | 'GoalNotFound'
  | 'GoalArchived'
  | 'SavedAboveTarget'
  | 'InsufficientSaved'
  | 'EntryNotFound'
  | 'AlreadyReversed'
  | 'IdempotencyConflict';

export type GoalCashImpact =
  | 'outside_scope'
  | 'in_scope_earmark'
  | 'returned_to_scope'
  | 'none';

export interface GoalContribution {
  id: number;
  goalId: number;
  goalName: string;
  cycleId: number | null;
  type: GoalContributionType;
  source: GoalContributionSource;
  deltaPaise: number;
  balanceAfterPaise: number;
  occurredOn: string | null;
  occurredAtEpochMs: number | null;
  recordedOn: string;
  recordedAtEpochMs: number;
  note: string | null;
  sourceRef: string | null;
  reversedEntryId: number | null;
  cashImpact?: GoalCashImpact;
}

export interface GoalCycleSummary {
  cycleId: number;
  goalId: number | null;
  netPaise: number;
  contributedPaise: number;
  withdrawnPaise: number;
}

export type GoalLedgerResult =
  | { recorded: GoalContribution; goal: Goal }
  | { duplicate: GoalContribution; goal: Goal }
  | { problem: GoalLedgerProblem };

export type GoalDeleteResult = {
  outcome: 'deleted' | 'archived' | 'not_found';
};

/** Validation problems a screen shows (InputProblem in core-data). */
export type InputProblem =
  | 'NameMissing'
  | 'AmountNotPositive'
  | 'AmountTooLarge'
  | 'PayDayOutOfRange'
  | 'PayDayMissing'
  | 'MinimumNegative'
  | 'MinimumAboveEstimate'
  | 'MinimumOnMonthlyIncome'
  | 'DueDayOutOfRange'
  | 'RepeatNotSupported'
  | 'SavedNegative'
  | 'SavedAboveTarget'
  | 'TargetMonthInvalid'
  | 'GoalArchived';

export type SaveResult = { id: number } | { problems: InputProblem[] };

export type PlanChangeReason =
  | 'onboarding'
  | 'next_month'
  | 'future_month'
  | 'mid_month'
  | 'goal_fix'
  /** A scheduled change was cancelled (FR-49); not a change for FR-77. */
  | 'cancel';

export interface PlanVersion {
  id: number;
  planId: number;
  rule: string;
  /** The engine's split, stored byte for byte; never parsed for money here. */
  splitJson: string;
  effectiveFrom: string;
  reason: PlanChangeReason;
  createdAtEpochMs: number;
}

export type ChooseResult =
  | { saved: PlanVersion }
  | { alreadyChangedToday: { lastChangedOn: string; nextAllowedOn: string } };

/** A plan bucket kind (docs/srs.md §4.5). */
export type BucketKind = 'spend' | 'invest' | 'save';

/** How a spend was paid (FR-26): cash, UPI, credit card, or null when unspecified. */
export type PaymentMethod = 'cash' | 'upi' | 'credit_card';

/** A spend the user added (FR-25). Money is integer paise. */
export interface Spend {
  /** 0 for a new spend. */
  id: number;
  amountPaise: number;
  /** The bucket as the plan named it when the spend was saved. */
  bucketName: string;
  bucketKind: BucketKind;
  category: string | null;
  note: string | null;
  /** "YYYY-MM-DD". */
  spentOn: string;
  /** Typed (FR-25), added from a bank SMS (FR-27) or by Scan & Pay (FR-68). */
  source: 'manual' | 'sms' | 'scan';
  /** Cash, UPI or credit card (FR-26/FR-35), or null when not chosen. */
  paymentMethod?: PaymentMethod | null;
  createdAtEpochMs?: number;
  includedInSnapshotId?: number | null;
}

/** Validation problems for a spend (SpendProblem in core-data). */
export type SpendProblem =
  | 'AmountNotPositive'
  | 'AmountTooLarge'
  | 'BucketMissing'
  | 'TextTooLong';

export type SpendSaveResult = { id: number } | { problems: SpendProblem[] };

/** A plan month as the engine built it (FR-36). Dates are "YYYY-MM-DD". */
/** Where extra salary above expected goes for one cycle (FR-39). */
export type BonusChoice = 'goals' | 'spend' | 'ignore';

/** A plan month as the engine built it (FR-36). Dates are "YYYY-MM". */
export type CycleState =
  | 'awaiting_salary'
  | 'partial_waiting'
  | 'active_estimated'
  | 'active_funded'
  | 'shortfall'
  | 'closed_pending_review'
  | 'closed_reviewed';

export type BalanceScope = 'bank_plus_cash' | 'bank_only' | 'cash_only';
export type SnapshotStatus = 'active' | 'superseded' | 'expired' | 'cleared';
export type SnapshotIncomeState =
  | 'received'
  | 'partial'
  | 'unreceived'
  | 'unknown';
export type SnapshotBillsState =
  | 'all_paid'
  | 'some_unpaid'
  | 'none_paid'
  | 'unknown';
export type SnapshotGoalCommitmentState =
  | 'included'
  | 'already_outside'
  | 'none'
  | 'unknown';
export type SnapshotSource =
  | 'onboarding'
  | 'cycle_start'
  | 'checkin'
  | 'refresh';
export type SnapshotBillStatus =
  | 'paid_before_snapshot'
  | 'unpaid_included'
  | 'paid_after_snapshot'
  | 'excluded_outside_scope';

export interface SnapshotBillItem {
  id: number;
  snapshotId: number;
  fixedCostId: number | null;
  nameSnapshot: string;
  dueAmountPaise: number;
  status: SnapshotBillStatus;
  settledSpendId: number | null;
  updatedAtEpochMs: number;
}

export interface BalanceSnapshot {
  id: number;
  cycleId: number | null;
  status: SnapshotStatus;
  supersedesSnapshotId: number | null;
  scope: BalanceScope;
  reportedBalancePaise: number;
  asOfEpochMs: number;
  asOfDate: string;
  incomeState: SnapshotIncomeState;
  billsState: SnapshotBillsState;
  unpaidBillsIncludedPaise: number;
  periodicReservesIncludedPaise: number;
  savedInScopePaise: number;
  cycleGoalCommitmentState: SnapshotGoalCommitmentState;
  plannedGoalCommitmentPaise: number | null;
  source: SnapshotSource;
  note: string | null;
  createdAtEpochMs: number;
  billItems: SnapshotBillItem[];
}

export interface NewSnapshotBillItem {
  fixedCostId?: number | null;
  nameSnapshot: string;
  dueAmountPaise: number;
  status: SnapshotBillStatus;
}

export interface NewBalanceSnapshot {
  cycleId?: number | null;
  scope?: BalanceScope;
  reportedBalancePaise: number;
  asOfEpochMs?: number | null;
  asOfDate?: string | null;
  incomeState?: SnapshotIncomeState;
  billsState?: SnapshotBillsState;
  unpaidBillsIncludedPaise?: number;
  periodicReservesIncludedPaise?: number;
  savedInScopePaise?: number;
  cycleGoalCommitmentState?: SnapshotGoalCommitmentState;
  plannedGoalCommitmentPaise?: number | null;
  source?: SnapshotSource;
  note?: string | null;
  billItems?: NewSnapshotBillItem[];
}

export interface Cycle {
  id: number;
  /** The pay date this month belongs to. */
  scheduled: string;
  /** When the salary was confirmed. */
  start: string;
  /** The day before the next pay day (both days included). */
  end: string;
  /** The first month, joined part-way: amounts are shared by the days left. */
  partial: boolean;
  /** FR-39: actual salary received for this cycle; usual salary stays unchanged. */
  actualIncomePaise?: number | null;
  bonusChoice?: BonusChoice | null;
  /** FR-40: user confirmed covering a fixed-cost shortfall from their own savings. */
  coverShortfallFromSavings?: boolean;
  cycleState?: CycleState;
  waitingForRest?: boolean;
}

export type CycleStartResult = { started: Cycle } | { alreadyStarted: Cycle };

/** Where a month's unspent Spend goes (FR-52); `save` is the default. */
export type RolloverTo = 'save' | 'next_spend';

/** A month's closing review (FR-51, FR-52). Money is integer paise. */
export interface MonthReview {
  cycleId: number;
  /** Spend left at the month's end; below zero when overspent. */
  unspentPaise: number;
  rolloverTo: RolloverTo;
  toSavePaise: number;
  toNextSpendPaise: number;
  /** The goal the Save rollover was added to, if any. */
  goalId: number | null;
  /** True only when user explicitly confirmed setting aside the rollover externally. */
  rolloverConfirmed?: boolean;
}

export type MonthCloseResult =
  | { closed: MonthReview }
  | { alreadyClosed: MonthReview }
  | { rejected: GoalLedgerProblem };

export type StoreArea = 'profile' | 'inputs' | 'plan' | 'ledger' | 'sms';

/**
 * Where a bank SMS item stands (FR-27–FR-31). `pending` and `later` wait for
 * the user; the rest are answers (`tracked`, `ignored`, `income`,
 * `not_in_plan`, `done`) or automatic (`cancelled`, `unsorted`).
 */
export type SmsStatus =
  | 'pending'
  | 'later'
  | 'tracked'
  | 'ignored'
  | 'income'
  | 'not_in_plan'
  | 'cancelled'
  | 'done'
  | 'unsorted'
  | 'wallet';

export type SmsKind = 'normal' | 'refund' | 'reversal' | 'failed';
export type SmsInstrument = 'bank' | 'atm' | 'credit_card';

/**
 * One money movement read from a bank SMS. Never the SMS text (FR-29): only
 * amount, counterparty, account last 4 digits and the day.
 */
export interface SmsItem {
  id: number;
  direction: 'debit' | 'credit' | null;
  kind: SmsKind | null;
  amountPaise: number | null;
  /** The shop or person, as the bank wrote it. */
  counterparty: string | null;
  accountLast4: string | null;
  /** "YYYY-MM-DD" in local time. */
  sentOn: string;
  sentAtEpochMs: number;
  status: SmsStatus;
  /** The spend it added, or the one a refund or reversal would remove. */
  spend: Spend | null;
  incomeSourceId: number | null;
  /** Payment channel from the SMS parser (FR-35). */
  instrument?: SmsInstrument;
  matchedId?: number | null;
}

/** Raw ATM deposit & Cash spend amounts for the Cash Wallet; Go engine adds/subtracts them (FR-35). */
export interface CashWalletData {
  deposits: number[];
  cashSpends: number[];
  withdrawals: SmsItem[];
}

export interface SmsSettings {
  /** The user allowed SMS tracking on the disclosure screen. */
  enabled: boolean;
  /** "Not now": don't ask again before this day ("YYYY-MM-DD"). */
  askAfter: string | null;
  /** Items waiting for an answer. */
  pending: number;
  /** Bank SMS the parser could not read (NFR-6). */
  unsorted: number;
}

export interface SmsAccount {
  last4: string;
  tracked: boolean;
}

export interface SmsRule {
  id: number;
  /** The counterparty, lower case. */
  match: string;
}

/**
 * Where a Scan & Pay hand-off stands (FR-68–FR-70): `opened` (the UPI app was
 * opened, no answer yet), `pending` (the user paid; the spend waits for the
 * bank SMS), `matched` (a bank SMS confirmed it), `cancelled`.
 */
export type ScanStatus = 'opened' | 'pending' | 'matched' | 'cancelled';

/** A Scan & Pay hand-off. Never the QR text or the payee's UPI ID. */
export interface ScanPayment {
  id: number;
  payeeName: string | null;
  amountPaise: number;
  bucketName: string;
  bucketKind: BucketKind;
  category: string | null;
  status: ScanStatus;
  /** The spend added on "I paid". */
  spendId: number | null;
  /** "YYYY-MM-DD" in local time. */
  handedOffOn: string;
  handedOffAtEpochMs: number;
}

/** What is about to be paid in the user's UPI app. Money is integer paise. */
export interface ScanStart {
  payeeName: string | null;
  amountPaise: number;
  bucketName: string;
  bucketKind: BucketKind;
  category: string | null;
}

/** A compressed bill or receipt photo stored on-device (FR-106, M13). */
export interface ReceiptLine {
  name: string;
  quantity: string | null;
  unitPricePaise: number | null;
  totalPricePaise: number | null;
}

export interface ReceiptDetails {
  version: 1;
  date: string | null;
  barcode: string | null;
  items: ReceiptLine[];
  taxes: ReceiptLine[];
}

export interface Receipt {
  details?: ReceiptDetails | null;
  id: number;
  spendId: number | null;
  title: string;
  merchant: string | null;
  amountPaise: number | null;
  category: string | null;
  warrantyUntil: string | null;
  note: string | null;
  filePath: string;
  fileSizeBytes: number;
  capturedOn: string;
  createdAtEpochMs: number;
}

export interface NewReceipt {
  details?: ReceiptDetails | null;
  spendId?: number | null;
  title: string;
  merchant?: string | null;
  amountPaise?: number | null;
  category?: string | null;
  warrantyUntil?: string | null;
  note?: string | null;
  filePath: string;
  fileSizeBytes: number;
  capturedOn?: string | null;
}

export type ReceiptProblem =
  | 'TitleMissing'
  | 'TextTooLong'
  | 'AmountNotPositive'
  | 'AmountTooLarge'
  | 'FileMissing';

export type ReceiptSaveResult = { id: number } | { problems: ReceiptProblem[] };

export interface DeleteReceiptResult {
  deleted: boolean;
  filePath: string | null;
}
