/**
 * The plan's numbers, all from the Go engine (CLAUDE.md, ADR-0007). This file
 * only shapes requests and checks responses; it never adds, divides or rounds
 * an amount. Shared by the plan and onboarding features (and Home later).
 */
import {
  engine as appEngine,
  type Json,
  type PayPlanEngine,
} from '../core/engine';
import type {
  BalanceScope,
  BonusChoice,
  FixedCost,
  Goal,
  IncomeSource,
  Occupation,
} from '../core/store';

export type { BonusChoice, PlanVersion } from '../core/store';

export type AccountingMode = 'estimated' | 'funded';
export type BindingCap = 'budget' | 'funded' | 'equal' | 'overspent';

export interface FundedCycleInput {
  daysLeft: number;
  spendBudget: number;
  preSnapshotSpend: number;
  postSnapshotSpend: number;
  plannedGoalPool: number;
  cycleNetSaved: number;
  cycleGoalIncludedInFunds: boolean;
  reportedBalance: number | null;
  scope?: BalanceScope;
  incomeReceived: boolean;
  postIncome: number;
  postRefunds: number;
  postLiquidOutflows: number;
  postCreditCardLiabilities: number;
  postGoalReturnedToScope: number;
  unpaidBillsRemaining: number;
  periodicReservesInScope: number;
  protectedSavedInScope: number;
}

export interface FundedCycleResult {
  mode: AccountingMode;
  binding: BindingCap;
  spentTotal: number;
  budgetLeft: number;
  effectiveSpendLeft: number;
  daily: number;
  overspentBy: number;
  adjustedFunds: number;
  totalDeductions: number;
  fundedCapacity: number;
  extraCashCushion: number;
  remainingGoalCommitment: number;
  affordableGoalCommitment: number;
}

export type Kind = 'spend' | 'invest' | 'save';
export type RuleId = 'r50' | 'r75' | 'r80' | 'jars' | 'custom' | 'zero';

export interface BucketSpec {
  name: string;
  kind: Kind;
  /** Share in basis points: 100 = 1%. A share, never money. */
  bp: number;
}

export interface Rule {
  id: RuleId;
  buckets?: BucketSpec[];
  amounts?: { invest: number; save: number };
}

export interface Allocation {
  name: string;
  kind: Kind;
  amount: number;
}

export interface KindTotals {
  spend: number;
  invest: number;
  save: number;
}

export interface Period {
  month: number;
  week: number;
  day: number;
}

export interface GoalDate {
  name: string;
  /** "YYYY-MM". */
  readyBy: string;
  alreadyReached: boolean;
  reachable: boolean;
}

/** One goal's projected slice in one simulated month (`simulateGoalsBreakdown`). */
export interface GoalMonthAllocation {
  goalIndex: number;
  goalId?: number;
  goalName: string;
  openingSaved: number;
  plannedContribution: number;
  projectedClosing: number;
  remaining: number;
  completed: boolean;
}

/** One month of priority-ordered projected savings (`simulateGoalsBreakdown`). */
export interface GoalSimMonth {
  month: string;
  pool: number;
  allocated: number;
  unallocatedPool: number;
  allocations: GoalMonthAllocation[];
}

/** Additive versioned simulation breakdown from Go (`simulateGoalsBreakdown`). */
export interface GoalSimulation {
  version: number;
  start: string;
  horizonMonths: number;
  horizonReached: boolean;
  goals: GoalDate[];
  months: GoalSimMonth[];
}

export interface RuleSummary {
  buckets: Allocation[];
  totals: KindTotals;
  spend: Period;
  setAside: Period;
  goalsPerMonth: number;
  goals: GoalDate[];
}

export interface PlanBase {
  income: number;
  monthlyFixed: number;
  toPlan: number;
  emergencyFund: number;
}

export type PlanError =
  /** Fixed costs are more than the income, by `shortfall` paise (FR-40). */
  | { kind: 'shortfall'; shortfall: number }
  | { kind: 'no_income' }
  /** The engine refused: a bug, shown as such rather than hidden. */
  | { kind: 'failed'; code: string };

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: PlanError };

/** "Invest" money counts toward goals (D-3, config flag). */
export const INVEST_COUNTS = true;

/** The lowest safe-to-spend a day before a spend counts as tight: ₹200 (CLAUDE.md). */
export const SPEND_FLOOR = 20000;

/** A change right now (engine replan, FR-47, FR-48). */
export interface Replan {
  /** Signed change per kind; they add up to zero. */
  moves: KindTotals;
  spendLeftAfter: number;
  dailyBefore: number;
  dailyAfter: number;
  /** How far Spend is already over its new limit. */
  overLimit: number;
}

/** Spend after the cycle's spends (engine spendStatus). */
export interface SpendStatus {
  spent: number;
  spendLeft: number;
  daily: number;
}

/** The goal-date check's answer (FR-17, FR-18). */
export interface GoalCheck {
  outcome: 'on_track' | 'standard_rule' | 'custom_split' | 'later_date';
  monthsLeft: number;
  neededPerMonth: number;
  currentPerMonth: number;
  rule?: Rule;
  approxPercent?: number[];
  dailySpend?: number;
  readyByNow: GoalDate;
}

/** The outcome of resolving one cycle's actual salary (FR-39, FR-40). */
export type CycleIncomeKind = 'exact' | 'lower' | 'extra' | 'shortfall';

/** Allocations for one cycle from the Go engine (`cycleIncome`). */
export interface CycleIncomeResult {
  kind: CycleIncomeKind;
  expected: number;
  actual: number;
  monthlyFixed: number;
  toPlan: number;
  shortfall: number;
  shortBy: number;
  extra: number;
  buckets: Allocation[];
  totals: KindTotals;
  spend: Period;
  goalsPerMonth: number;
}

/** A purchase saved for over a few months (FR-54). */
export interface Fund {
  perMonth: number;
  /** Money for goals per month while the fund runs, then after it. */
  schedule: { from: string; amount: number }[];
}

/** The afford check's answer (FR-54). */
export type Verdict = 'ok' | 'tight' | 'not_now';

export interface Afford {
  verdict: Verdict;
  spendLeftAfter: number;
  dailyBefore: number;
  dailyAfter: number;
}

/** "YYYY-MM" for a Date's month. Dates are not money. */
export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0',
  )}`;
}

/** Days in a Date's month: the plan's cycle until pay-day cycles land (M5). */
export function daysInMonth(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
}

function failed<T>(code: string): Result<T> {
  return { ok: false, error: { kind: 'failed', code } };
}

/** Everything the rule screens need, built on one engine. */
export class PlanMath {
  constructor(private readonly engine: PayPlanEngine = appEngine) {}

  /** Income, fixed costs and the amount to plan (FR-9, FR-12, Q-O). */
  async base(
    incomes: IncomeSource[],
    costs: FixedCost[],
  ): Promise<Result<PlanBase>> {
    if (incomes.length === 0) {
      return { ok: false, error: { kind: 'no_income' } };
    }
    const sum = await this.engine.call('plannableIncome', {
      incomes: incomes.map(i => ({
        frequency: i.frequency,
        amount: i.amountPaise,
        ...(i.minimumPaise === null ? {} : { minimum: i.minimumPaise }),
      })),
    });
    if (!sum.ok) {
      return failed(sum.code);
    }
    const income = (sum.result as { income: number }).income;
    if (income <= 0) {
      return { ok: false, error: { kind: 'no_income' } };
    }
    const plan = await this.engine.call('toPlan', {
      income,
      costs: costs.map(c => ({
        name: c.name,
        amount: c.amountPaise,
        repeatMonths: c.repeatMonths,
      })),
    });
    if (!plan.ok) {
      return plan.code === 'shortfall' && plan.shortfall !== undefined
        ? { ok: false, error: { kind: 'shortfall', shortfall: plan.shortfall } }
        : failed(plan.code);
    }
    const r = plan.result as {
      monthlyFixed: number;
      toPlan: number;
      emergencyFund: number;
    };
    return { ok: true, value: { income, ...r } };
  }

  /** Monthly plannable income from the engine (zero arithmetic in TS). */
  async plannableIncome(incomes: IncomeSource[]): Promise<number | null> {
    if (incomes.length === 0) {
      return 0;
    }
    const sum = await this.engine.call('plannableIncome', {
      incomes: incomes.map(i => ({
        frequency: i.frequency,
        amount: i.amountPaise,
        ...(i.minimumPaise === null ? {} : { minimum: i.minimumPaise }),
      })),
    });
    return sum.ok ? (sum.result as { income: number }).income : null;
  }

  /**
   * Resolves a single cycle's actual salary (FR-39, FR-40) without altering
   * the user's usual salary. Every rupee comes from the Go engine.
   */
  async cycleIncome(input: {
    expectedIncome: number;
    actualIncome: number;
    costs: FixedCost[];
    rule: Rule;
    daysInCycle: number;
    bonusChoice?: BonusChoice;
    investCounts?: boolean;
  }): Promise<Result<CycleIncomeResult>> {
    const r = await this.engine.call('cycleIncome', {
      expectedIncome: input.expectedIncome,
      actualIncome: input.actualIncome,
      costs: input.costs.map(c => ({
        name: c.name,
        amount: c.amountPaise,
        repeatMonths: c.repeatMonths,
      })),
      rule: input.rule as unknown as Json,
      daysInCycle: input.daysInCycle,
      ...(input.bonusChoice ? { bonusChoice: input.bonusChoice } : {}),
      investCounts: input.investCounts ?? INVEST_COUNTS,
    });
    return r.ok
      ? { ok: true, value: r.result as unknown as CycleIncomeResult }
      : failed(r.code);
  }

  /**
   * What one fixed cost sets aside each month (FR-12): amount ÷ months
   * between payments, floored by the engine. The income passed is the cost's
   * own amount, which always covers it, so the answer is never a shortfall.
   */
  async monthlySetAside(cost: {
    name: string;
    amountPaise: number;
    repeatMonths: number;
  }): Promise<number | null> {
    const r = await this.engine.call('toPlan', {
      income: cost.amountPaise,
      costs: [
        {
          name: cost.name,
          amount: cost.amountPaise,
          repeatMonths: cost.repeatMonths,
        },
      ],
    });
    return r.ok ? (r.result as { monthlyFixed: number }).monthlyFixed : null;
  }

  /**
   * One share of the money to plan, as the engine splits it (floored to the
   * rupee). Previews a custom part while the parts do not total 100% yet
   * (FR-22); `bp` is 0–10,000.
   */
  async share(toPlan: number, bp: number): Promise<number | null> {
    const r = await this.engine.call('split', {
      toPlan,
      rule: {
        id: 'custom',
        buckets: [
          { name: 'Part', kind: 'spend', bp },
          { name: 'Rest', kind: 'save', bp: 10000 - bp },
        ],
      },
    });
    return r.ok
      ? (r.result as { buckets: { amount: number }[] }).buckets[0].amount
      : null;
  }

  /** The rule suggested for this user (FR-21). Never locks the others. */
  async recommend(
    occupation: Occupation | null,
    incomes: IncomeSource[],
  ): Promise<RuleId | null> {
    const r = await this.engine.call('recommend', {
      occupation: occupation ?? 'other',
      irregular: incomes.some(i => i.frequency === 'irregular'),
    });
    return r.ok ? (r.result as { rule: RuleId }).rule : null;
  }

  /** The preset rules in display order (FR-19). */
  async standardRules(): Promise<Rule[] | null> {
    const r = await this.engine.call('standardRules', {});
    return r.ok ? (r.result as unknown as Rule[]) : null;
  }

  /** What one rule does with the month: buckets, periods and goal dates (FR-20). */
  async summary(
    toPlan: number,
    rule: Rule,
    goals: Goal[],
    today: Date,
  ): Promise<Result<RuleSummary>> {
    const r = await this.engine.call('ruleSummary', {
      toPlan,
      rule: rule as unknown as Json,
      daysInCycle: daysInMonth(today),
      investCounts: INVEST_COUNTS,
      start: monthOf(today),
      goals: goals.map(g => ({
        name: g.name,
        target: g.targetPaise,
        saved: g.savedPaise,
      })),
    });
    return r.ok
      ? { ok: true, value: r.result as unknown as RuleSummary }
      : failed(r.code);
  }

  /**
   * A zero-based plan (FR-23). `left` is what still needs a job; the plan is
   * complete only when the engine accepts it with ₹0 left.
   */
  async zeroBased(
    amount: number,
    jobs: Allocation[],
  ): Promise<
    | { complete: true; totals: KindTotals }
    | { complete: false; left: number | null }
  > {
    const r = await this.engine.call('zeroBased', {
      amount,
      jobs: jobs as unknown as Json,
    });
    if (r.ok) {
      return {
        complete: true,
        totals: (r.result as unknown as { totals: KindTotals }).totals,
      };
    }
    return {
      complete: false,
      left: r.code === 'unassigned' ? r.left ?? null : null,
    };
  }

  /** Spreads a monthly amount over the cycle: month, week, day (FR-20). */
  async periods(amount: number, today: Date): Promise<Period | null> {
    const r = await this.engine.call('periods', {
      amount,
      days: daysInMonth(today),
    });
    return r.ok ? (r.result as unknown as Period) : null;
  }

  /** Spreads a month's amount over a given number of days (a pay month). */
  async periodsOver(amount: number, days: number): Promise<Period | null> {
    const r = await this.engine.call('periods', { amount, days });
    return r.ok ? (r.result as unknown as Period) : null;
  }

  /** Safe to spend today: Spend left over the days left, floored to the rupee. */
  async dailySafe(spendLeft: number, daysLeft: number): Promise<number | null> {
    const r = await this.engine.call('dailySafe', { spendLeft, daysLeft });
    return r.ok ? (r.result as { daily: number }).daily : null;
  }

  /**
   * Where Spend stands after the cycle's spends: spent, left (below zero when
   * overspent) and safe to spend today (FR-25, FR-41). The engine adds up.
   */
  async spendStatus(
    budget: number,
    spends: number[],
    daysLeft: number,
  ): Promise<SpendStatus | null> {
    const r = await this.engine.call('spendStatus', {
      budget,
      spends,
      daysLeft,
    });
    return r.ok ? (r.result as unknown as SpendStatus) : null;
  }

  /** Reconciles plan Spend budget, funded snapshot, unpaid obligations, and goal commitments. */
  async fundedCycleStatus(
    input: FundedCycleInput,
  ): Promise<FundedCycleResult | null> {
    const req: Record<string, Json> = {
      daysLeft: input.daysLeft,
      spendBudget: input.spendBudget,
      preSnapshotSpend: input.preSnapshotSpend,
      postSnapshotSpend: input.postSnapshotSpend,
      plannedGoalPool: input.plannedGoalPool,
      cycleNetSaved: input.cycleNetSaved,
      cycleGoalIncludedInFunds: input.cycleGoalIncludedInFunds,
      incomeReceived: input.incomeReceived,
      postIncome: input.postIncome,
      postRefunds: input.postRefunds,
      postLiquidOutflows: input.postLiquidOutflows,
      postCreditCardLiabilities: input.postCreditCardLiabilities,
      postGoalReturnedToScope: input.postGoalReturnedToScope,
      unpaidBillsRemaining: input.unpaidBillsRemaining,
      periodicReservesInScope: input.periodicReservesInScope,
      protectedSavedInScope: input.protectedSavedInScope,
    };
    if (input.reportedBalance !== undefined && input.reportedBalance !== null) {
      req.reportedBalance = input.reportedBalance;
    }
    if (input.scope !== undefined) {
      req.scope = input.scope;
    }
    const r = await this.engine.call('fundedCycleStatus', req);
    return r.ok ? (r.result as unknown as FundedCycleResult) : null;
  }

  /**
   * The plan month for a pay date (FR-36): from the day the salary was
   * confirmed to the day before the next pay day. Null when the engine
   * refuses the dates (more than 5 days early, or after the month ends).
   */
  async cycle(
    scheduled: string,
    start: string,
    payDay: number,
  ): Promise<{ scheduled: string; start: string; end: string } | null> {
    const r = await this.engine.call('cycle', { scheduled, start, payDay });
    if (!r.ok) {
      return null;
    }
    const c = (r.result as { cycle: Record<string, string> }).cycle;
    return { scheduled: c.scheduled, start: c.start, end: c.end };
  }

  /**
   * A month's amount shared by the days left, for a first month the user
   * joined part-way through: the daily amount matches a full month.
   */
  async firstCycleBudget(
    amount: number,
    daysLeft: number,
    daysInCycle: number,
  ): Promise<number | null> {
    const r = await this.engine.call('firstCycleBudget', {
      amount,
      daysLeft,
      daysInCycle,
    });
    return r.ok ? (r.result as { budget: number }).budget : null;
  }

  /** Where a month's unspent Spend goes (FR-52); overspent rolls nothing. */
  async rollover(
    unspent: number,
    to: 'save' | 'next_spend',
  ): Promise<{ toSave: number; toNextSpend: number } | null> {
    const r = await this.engine.call('rollover', { unspent, to });
    return r.ok
      ? (r.result as unknown as { toSave: number; toNextSpend: number })
      : null;
  }

  /** Spending per category, biggest first (FR-51). */
  async byCategory(
    items: { key: string; amount: number }[],
  ): Promise<{ key: string; total: number }[] | null> {
    const r = await this.engine.call('byCategory', {
      items: items as unknown as Json,
    });
    return r.ok
      ? (r.result as unknown as { totals: { key: string; total: number }[] })
          .totals
      : null;
  }

  /** A whole percent, rounded down: the share card shows no rupees (FR-53). */
  async percentOf(part: number, whole: number): Promise<number | null> {
    const r = await this.engine.call('percentOf', { part, whole });
    return r.ok ? (r.result as { percent: number }).percent : null;
  }

  /** Adds amounts in the engine; the app never adds money itself. */
  async sum(amounts: number[]): Promise<number | null> {
    const r = await this.engine.call('sum', { amounts });
    return r.ok ? (r.result as { total: number }).total : null;
  }

  /**
   * A change right now (FR-48): what each kind moves for the rest of the
   * month, and Spend left and today's amount after it (FR-47).
   */
  async replan(input: {
    toPlan: number;
    old: Rule;
    new: Rule;
    daysLeft: number;
    daysInCycle: number;
    spendLeft: number;
  }): Promise<Replan | null> {
    const r = await this.engine.call('replan', {
      toPlan: input.toPlan,
      old: input.old as unknown as Json,
      new: input.new as unknown as Json,
      daysLeft: input.daysLeft,
      daysInCycle: input.daysInCycle,
      spendLeft: input.spendLeft,
    });
    return r.ok ? (r.result as unknown as Replan) : null;
  }

  /**
   * Goal dates for money per month that changes from a month on (FR-16,
   * FR-47): schedule segments are "YYYY-MM" months with an amount.
   */
  async simulateGoals(
    start: string,
    schedule: { from: string; amount: number }[],
    goals: Goal[],
  ): Promise<GoalDate[] | null> {
    const r = await this.engine.call('simulateGoals', {
      start,
      schedule,
      goals: goals.map(g => ({
        name: g.name,
        target: g.targetPaise,
        saved: g.savedPaise,
      })),
    });
    return r.ok
      ? (r.result as unknown as { goals?: GoalDate[] }).goals ?? null
      : null;
  }

  /**
   * Priority-ordered monthly allocations for the projected goal roadmap
   * (FR-16, additive contract). Never alters actual saved balances.
   */
  async simulateGoalsBreakdown(
    start: string,
    schedule: { from: string; amount: number }[],
    goals: Goal[],
    horizonMonths?: number,
  ): Promise<GoalSimulation | null> {
    const req: {
      start: string;
      schedule: { from: string; amount: number }[];
      goals: Json;
      horizonMonths?: number;
    } = {
      start,
      schedule,
      goals: goals.map(g =>
        g.id > 0
          ? {
              id: g.id,
              name: g.name,
              target: g.targetPaise,
              saved: g.savedPaise,
            }
          : {
              name: g.name,
              target: g.targetPaise,
              saved: g.savedPaise,
            },
      ) as unknown as Json,
    };
    if (horizonMonths !== undefined) {
      req.horizonMonths = horizonMonths;
    }
    const r = await this.engine.call(
      'simulateGoalsBreakdown',
      req as unknown as Json,
    );
    return r.ok ? (r.result as unknown as GoalSimulation) : null;
  }

  /**
   * Can a goal be ready before a month (FR-17, FR-18)? The engine says what
   * it needs a month and the first fix that works.
   */
  async checkGoalDate(input: {
    start: string;
    target: string;
    goalIndex: number;
    goals: Goal[];
    toPlan: number;
    current: Rule;
    candidates: Rule[];
    daysInCycle: number;
    floor: number;
    firstMonthPool?: number;
  }): Promise<GoalCheck | null> {
    const req: Record<string, Json> = {
      start: input.start,
      target: input.target,
      goalIndex: input.goalIndex,
      goals: input.goals.map(g => ({
        name: g.name,
        target: g.targetPaise,
        saved: g.savedPaise,
      })),
      toPlan: input.toPlan,
      current: input.current as unknown as Json,
      extraMonthly: 0,
      investCounts: INVEST_COUNTS,
      daysInCycle: input.daysInCycle,
      floor: input.floor,
      candidates: input.candidates as unknown as Json,
    };
    if (input.firstMonthPool !== undefined) {
      req.firstMonthPool = input.firstMonthPool;
    }
    const r = await this.engine.call('checkGoalDate', req);
    return r.ok ? (r.result as unknown as GoalCheck) : null;
  }

  /**
   * Saving for one purchase over a few months out of what goals get (the
   * FR-54 "Not now" option): null when goals get too little for it.
   */
  async fundPurchase(
    price: number,
    months: number,
    goalsPerMonth: number,
    start: string,
  ): Promise<Fund | null> {
    const r = await this.engine.call('fundPurchase', {
      price,
      months,
      goalsPerMonth,
      start,
    });
    return r.ok ? (r.result as unknown as Fund) : null;
  }

  /** What a spend does to Spend left and to today's safe amount (FR-54). */
  async afford(
    price: number,
    spendLeft: number,
    daysLeft: number,
    floor: number = SPEND_FLOOR,
  ): Promise<Afford | null> {
    const r = await this.engine.call('afford', {
      price,
      spendLeft,
      daysLeft,
      floor,
    });
    return r.ok ? (r.result as unknown as Afford) : null;
  }
}
