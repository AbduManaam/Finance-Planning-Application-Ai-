/**
 * Shapes of the encrypted store's data (mirrors StoreJson.kt). Money is
 * integer paise, dates are "YYYY-MM-DD", target months are YYYYMM numbers.
 */

export type Language = 'en' | 'ml';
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

export interface Profile {
  language: Language;
  persona: string;
  dailyFloorPaise: number;
  appLockEnabled: boolean;
  ageBand: AgeBand | null;
  occupation: Occupation | null;
  onboardingStep: OnboardingStep;
  noFixedCosts: boolean;
  planPerSource: boolean;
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
}

export type GoalPreset =
  | 'emergency_fund'
  | 'trip'
  | 'bike'
  | 'phone'
  | 'wedding'
  | 'course';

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
}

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
  | 'TargetMonthInvalid';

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
  source: 'manual';
}

/** Validation problems for a spend (SpendProblem in core-data). */
export type SpendProblem =
  | 'AmountNotPositive'
  | 'AmountTooLarge'
  | 'BucketMissing'
  | 'TextTooLong';

export type SpendSaveResult = { id: number } | { problems: SpendProblem[] };

/** A plan month as the engine built it (FR-36). Dates are "YYYY-MM-DD". */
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
}

export type MonthCloseResult =
  | { closed: MonthReview }
  | { alreadyClosed: MonthReview };

export type StoreArea = 'profile' | 'inputs' | 'plan' | 'ledger';
