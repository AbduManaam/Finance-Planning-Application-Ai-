/**
 * Shared current-cycle accounting and reconciliation layer (ADR-0011, Task 06).
 *
 * Bridges plan budgets (`monthBudget.ts`), recorded spending, Goal Ledger entries
 * (`goal_contributions`), optional user-reported `BalanceSnapshot`s, and the Go
 * engine (`PlanMath`). Zero money arithmetic happens in JavaScript: every sum,
 * cap, floor, and goal simulation runs in Go integer paise.
 */
import type {
  BalanceSnapshot,
  Cycle,
  FixedCost,
  Goal,
  GoalContribution,
  PlanVersion,
  SmsItem,
  Spend,
} from '../core/store';
import { daysFrom, monthAfter } from './cycle';
import { monthSpend, monthVersions } from './monthBudget';
import {
  INVEST_COUNTS,
  type Allocation,
  type FundedCycleResult,
  type GoalDate,
  type PlanMath,
  type Rule,
} from './plan';
import { readSplit } from './planVersions';

export interface SnapshotFreshness {
  hasSnapshot: boolean;
  isStaleByAge: boolean;
  ageDays: number;
  pendingSmsCount: number;
  waitingIncome: boolean;
  isStale: boolean;
}

export interface CycleAccountingResult {
  spendMonth: number;
  status: FundedCycleResult;
  freshness: SnapshotFreshness;
  unpaidBillCount: number;
}

const STALE_AFTER_DAYS = 7;

/** Computes snapshot staleness & uncertainty metadata without asserting live verification. */
export function assessSnapshotFreshness(input: {
  snapshot: BalanceSnapshot | null;
  todayIso: string;
  smsWaiting: SmsItem[];
  cycle: Cycle;
}): SnapshotFreshness {
  const { snapshot, todayIso, smsWaiting, cycle } = input;
  if (snapshot === null) {
    return {
      hasSnapshot: false,
      isStaleByAge: false,
      ageDays: 0,
      pendingSmsCount: 0,
      waitingIncome: Boolean(cycle.waitingForRest),
      isStale: false,
    };
  }
  const ageDays = Math.max(0, daysFrom(snapshot.asOfDate, todayIso));
  const isStaleByAge = ageDays >= STALE_AFTER_DAYS;
  const pendingSmsCount = smsWaiting.filter(
    item =>
      item.sentAtEpochMs > snapshot.asOfEpochMs &&
      item.direction === 'debit' &&
      item.kind !== 'failed',
  ).length;
  const waitingIncome =
    snapshot.incomeState === 'unreceived' ||
    snapshot.incomeState === 'partial' ||
    Boolean(cycle.waitingForRest);
  return {
    hasSnapshot: true,
    isStaleByAge,
    ageDays,
    pendingSmsCount,
    waitingIncome,
    isStale: isStaleByAge || pendingSmsCount > 0 || waitingIncome,
  };
}

function isPreSnapshotSpend(spend: Spend, snapshot: BalanceSnapshot): boolean {
  if (spend.includedInSnapshotId === snapshot.id) {
    return true;
  }
  if (spend.spentOn < snapshot.asOfDate) {
    return true;
  }
  if (spend.spentOn > snapshot.asOfDate) {
    return false;
  }
  const created = spend.createdAtEpochMs ?? 0;
  return created > 0 && created <= snapshot.asOfEpochMs;
}

async function sumAmounts(
  math: PlanMath,
  values: number[],
): Promise<number | null> {
  if (values.length === 0) {
    return 0;
  }
  return math.sum(values);
}

/**
 * Computes current-cycle Spend status, Funded capacity (when a snapshot is active),
 * and first-cycle affordable goal commitment cleanly via the Go engine.
 */
export async function computeCycleAccounting(input: {
  math: PlanMath;
  cycle: Cycle;
  fullMonthSpend: number;
  changes: PlanVersion[];
  carriedIn: number;
  shortfall: number;
  spends: Spend[];
  daysLeft: number;
  todayIso: string;
  plannedGoalPool: number;
  cycleNetSaved: number;
  snapshot: BalanceSnapshot | null;
  cashWithdrawals: SmsItem[];
  smsWaiting: SmsItem[];
  smsAnswered: SmsItem[];
  goalContributions: GoalContribution[];
}): Promise<CycleAccountingResult | null> {
  const {
    math,
    cycle,
    fullMonthSpend,
    changes,
    carriedIn,
    shortfall,
    spends,
    daysLeft,
    todayIso,
    plannedGoalPool,
    cycleNetSaved,
    snapshot,
    cashWithdrawals,
    smsWaiting,
    smsAnswered,
    goalContributions,
  } = input;

  const spendMonth =
    shortfall > 0
      ? 0
      : await monthSpend(math, cycle, fullMonthSpend, changes, carriedIn);
  if (spendMonth === null) {
    return null;
  }

  const spendRows = spends.filter(sp => sp.bucketKind === 'spend');
  const freshness = assessSnapshotFreshness({
    snapshot,
    todayIso,
    smsWaiting,
    cycle,
  });

  // Estimated mode fallback preserves existing Go spendStatus / FirstCycleBudget
  // behaviour and golden contracts 100% unchanged.
  if (snapshot === null) {
    const legacy = await math.spendStatus(
      spendMonth,
      spendRows.map(sp => sp.amountPaise),
      daysLeft,
    );
    if (legacy === null) {
      return null;
    }
    const remainingGoal =
      plannedGoalPool <= 0 || shortfall > 0
        ? 0
        : cycleNetSaved <= 0
        ? plannedGoalPool
        : cycleNetSaved >= plannedGoalPool
        ? 0
        : (await math.sum([plannedGoalPool, -cycleNetSaved])) ??
          plannedGoalPool;
    const clampedLeft = legacy.spendLeft < 0 ? 0 : legacy.spendLeft;
    const overspentBy =
      legacy.spendLeft < 0 ? (await math.sum([-legacy.spendLeft])) ?? 0 : 0;
    return {
      spendMonth,
      unpaidBillCount: 0,
      freshness,
      status: {
        mode: 'estimated',
        binding: legacy.spendLeft < 0 ? 'overspent' : 'budget',
        spentTotal: legacy.spent,
        budgetLeft: legacy.spendLeft,
        effectiveSpendLeft: clampedLeft,
        daily: legacy.daily,
        overspentBy,
        adjustedFunds: 0,
        totalDeductions: 0,
        fundedCapacity: 0,
        extraCashCushion: 0,
        remainingGoalCommitment: remainingGoal,
        affordableGoalCommitment: remainingGoal,
      },
    };
  }

  // Partition spends into pre-snapshot vs post-snapshot (never double-deduct pre-snapshot).
  const preSpends: number[] = [];
  const postSpends: number[] = [];
  const postLiquidAmounts: number[] = [];
  const postCardAmounts: number[] = [];

  for (const sp of spendRows) {
    if (isPreSnapshotSpend(sp, snapshot)) {
      preSpends.push(sp.amountPaise);
      continue;
    }
    postSpends.push(sp.amountPaise);
    if (sp.paymentMethod === 'credit_card') {
      postCardAmounts.push(sp.amountPaise);
    } else if (sp.paymentMethod === 'cash') {
      if (
        snapshot.scope === 'bank_plus_cash' ||
        snapshot.scope === 'cash_only'
      ) {
        postLiquidAmounts.push(sp.amountPaise);
      }
    } else {
      if (snapshot.scope !== 'cash_only') {
        postLiquidAmounts.push(sp.amountPaise);
      }
    }
  }

  // Include non-spend-bucket manual outflows after snapshot (e.g., settled bills not in spend bucket).
  const settledIds = new Set(
    snapshot.billItems
      .map(b => b.settledSpendId)
      .filter((id): id is number => id !== null),
  );
  for (const b of snapshot.billItems) {
    if (b.status === 'paid_after_snapshot' && b.settledSpendId === null) {
      postLiquidAmounts.push(b.dueAmountPaise);
    }
  }
  for (const sp of spends) {
    if (
      sp.bucketKind !== 'spend' &&
      !isPreSnapshotSpend(sp, snapshot) &&
      (sp.paymentMethod === 'credit_card' ||
        snapshot.scope !== 'cash_only' ||
        sp.paymentMethod === 'cash')
    ) {
      if (sp.paymentMethod === 'credit_card') {
        postCardAmounts.push(sp.amountPaise);
      } else {
        postLiquidAmounts.push(sp.amountPaise);
      }
    } else if (
      sp.bucketKind === 'spend' &&
      settledIds.has(sp.id) &&
      !isPreSnapshotSpend(sp, snapshot)
    ) {
      // Already in postLiquidAmounts via spendRows above; bill status was reduced to 0.
    }
  }

  // ATM withdrawals leave bank_only scope; inside bank_plus_cash they stay inside scope (₹0 net).
  if (snapshot.scope === 'bank_only') {
    for (const w of cashWithdrawals) {
      if (
        w.sentAtEpochMs > snapshot.asOfEpochMs &&
        w.amountPaise &&
        w.amountPaise > 0
      ) {
        postLiquidAmounts.push(w.amountPaise);
      }
    }
  }

  // Reconcile post-snapshot refunds/reversals & newly confirmed SMS income without double counting.
  const smsById = new Map(smsAnswered.map(s => [s.id, s]));
  const postRefundAmounts: number[] = [];
  const postIncomeAmounts: number[] = [];
  for (const tx of smsAnswered) {
    if (
      tx.status === 'income' &&
      tx.sentAtEpochMs > snapshot.asOfEpochMs &&
      tx.amountPaise &&
      tx.amountPaise > 0
    ) {
      postIncomeAmounts.push(tx.amountPaise);
    }
    if (
      tx.status === 'done' &&
      (tx.kind === 'refund' || tx.kind === 'reversal') &&
      tx.sentAtEpochMs > snapshot.asOfEpochMs &&
      tx.amountPaise &&
      tx.amountPaise > 0
    ) {
      const matched = tx.matchedId ? smsById.get(tx.matchedId) : undefined;
      // Only credit AdjustedFunds if the refunded debit occurred before snapshot t0
      // (a deleted post-snapshot debit is already absent from postLiquidAmounts).
      if (!matched || matched.sentAtEpochMs <= snapshot.asOfEpochMs) {
        postRefundAmounts.push(tx.amountPaise);
      }
    }
  }

  // Reconcile post-snapshot goal contributions & withdrawals by cashImpact.
  const extraProtectedSavedAmounts: number[] = [snapshot.savedInScopePaise];
  const postGoalReturnedAmounts: number[] = [];
  for (const gc of goalContributions) {
    const occurred = gc.occurredAtEpochMs ?? gc.recordedAtEpochMs;
    if (occurred <= snapshot.asOfEpochMs) {
      continue;
    }
    if (gc.deltaPaise > 0) {
      if (gc.cashImpact === 'outside_scope') {
        postLiquidAmounts.push(gc.deltaPaise);
      } else if (gc.cashImpact === 'in_scope_earmark') {
        extraProtectedSavedAmounts.push(gc.deltaPaise);
      }
    } else if (gc.deltaPaise < 0 && gc.cashImpact === 'returned_to_scope') {
      const mag = await math.sum([-gc.deltaPaise]);
      if (mag !== null && mag > 0) {
        postGoalReturnedAmounts.push(mag);
      }
    }
  }

  const [
    preSnapshotSpend,
    postSnapshotSpend,
    postLiquidOutflows,
    postCreditCardLiabilities,
    postIncome,
    postRefunds,
    protectedSavedInScope,
    postGoalReturnedToScope,
  ] = await Promise.all([
    sumAmounts(math, preSpends),
    sumAmounts(math, postSpends),
    sumAmounts(math, postLiquidAmounts),
    sumAmounts(math, postCardAmounts),
    sumAmounts(math, postIncomeAmounts),
    sumAmounts(math, postRefundAmounts),
    sumAmounts(math, extraProtectedSavedAmounts),
    sumAmounts(math, postGoalReturnedAmounts),
  ]);
  if (
    preSnapshotSpend === null ||
    postSnapshotSpend === null ||
    postLiquidOutflows === null ||
    postCreditCardLiabilities === null ||
    postIncome === null ||
    postRefunds === null ||
    protectedSavedInScope === null ||
    postGoalReturnedToScope === null
  ) {
    return null;
  }

  const effectiveGoalTarget =
    snapshot.plannedGoalCommitmentPaise ?? plannedGoalPool;
  const incomeReceived =
    snapshot.incomeState === 'received' ||
    (cycle.actualIncomePaise != null && !cycle.waitingForRest);

  const result = await math.fundedCycleStatus({
    daysLeft,
    spendBudget: spendMonth,
    preSnapshotSpend,
    postSnapshotSpend,
    plannedGoalPool: effectiveGoalTarget,
    cycleNetSaved,
    cycleGoalIncludedInFunds: snapshot.cycleGoalCommitmentState === 'included',
    reportedBalance: snapshot.reportedBalancePaise,
    scope: snapshot.scope,
    incomeReceived,
    postIncome,
    postRefunds,
    postLiquidOutflows,
    postCreditCardLiabilities,
    postGoalReturnedToScope,
    unpaidBillsRemaining: snapshot.unpaidBillsIncludedPaise,
    periodicReservesInScope: snapshot.periodicReservesIncludedPaise,
    protectedSavedInScope,
  });
  if (result === null) {
    return null;
  }

  const unpaidBillCount = snapshot.billItems.filter(
    b => b.status === 'unpaid_included',
  ).length;

  return {
    spendMonth,
    status: result,
    freshness,
    unpaidBillCount,
  };
}

export interface ResolvedCyclePlan {
  monthBase: PlanVersion;
  changes: PlanVersion[];
  inForce: PlanVersion;
  daysInCycle: number;
  rule: Rule;
  buckets: Allocation[];
  fullMonthSpend: number;
  spendMonth: number;
  goalsPerMonth: number;
  usualGoalsPerMonth: number;
  shortfall: number;
  monthlyFixed: number | null;
  goalDates: GoalDate[];
  goalSchedule: {
    start: string;
    schedule: { from: string; amount: number }[];
    fullFirstCycleAssumed: boolean;
  } | null;
}

/**
 * Shared single source of truth for resolving any pay cycle's base plan,
 * actual/bonus/shortfall salary split, mid-month changes, rollover carry-in,
 * and monthly goal schedule (used identically by Home, Month-End Review, and Insights).
 */
export async function resolveCyclePlan(input: {
  math: PlanMath;
  cycle: Cycle;
  history: PlanVersion[];
  fallbackPlan: PlanVersion;
  upToDay: string;
  today: Date;
  expectedIncome: number;
  baseToPlan: number | null;
  baseMonthlyFixed: number | null;
  baseShortfall: number;
  costs: FixedCost[];
  goals: Goal[];
  carriedIn: number;
  simulateGoals?: boolean;
}): Promise<ResolvedCyclePlan | null> {
  const {
    math,
    cycle,
    history,
    fallbackPlan,
    upToDay,
    today,
    expectedIncome,
    baseToPlan,
    baseMonthlyFixed,
    baseShortfall,
    costs,
    goals,
    carriedIn,
    simulateGoals = true,
  } = input;

  const { monthBase, changes, inForce } = monthVersions(
    history,
    fallbackPlan,
    cycle,
    upToDay,
  );
  const baseSplit = readSplit(monthBase.splitJson);
  const saved = readSplit(inForce.splitJson);
  if (baseSplit === null || saved === null) {
    return null;
  }

  const daysInCycle = daysFrom(cycle.scheduled, cycle.end) + 1;
  const hasCycleIncomeAdjustment =
    cycle.actualIncomePaise != null ||
    Boolean(cycle.coverShortfallFromSavings) ||
    baseToPlan === null;

  let buckets: Allocation[];
  let fullMonthSpend = 0;
  let goalDates: GoalDate[] = [];
  let goalsPerMonth = 0;
  let usualGoalsPerMonth = 0;
  let goalSchedule: ResolvedCyclePlan['goalSchedule'] = null;
  let shortfall = 0;
  let monthlyFixed = baseMonthlyFixed;
  let rule: Rule;

  if (saved.kind === 'rule') {
    if (hasCycleIncomeAdjustment) {
      const actual = cycle.actualIncomePaise ?? expectedIncome;
      const adj = await math.cycleIncome({
        expectedIncome,
        actualIncome: actual,
        costs,
        rule: saved.rule,
        daysInCycle,
        bonusChoice: cycle.bonusChoice ?? 'ignore',
        investCounts: INVEST_COUNTS,
      });
      if (!adj.ok) {
        return null;
      }
      rule = saved.rule;
      buckets = adj.value.buckets;
      fullMonthSpend = adj.value.totals.spend;
      goalsPerMonth = adj.value.goalsPerMonth;
      shortfall = adj.value.shortfall;
      monthlyFixed = adj.value.monthlyFixed;
      usualGoalsPerMonth = baseToPlan === null ? 0 : goalsPerMonth;

      if (baseToPlan !== null) {
        const usual = await math.summary(
          baseToPlan,
          saved.rule,
          simulateGoals ? goals : [],
          today,
        );
        if (!usual.ok) {
          return null;
        }
        usualGoalsPerMonth = usual.value.goalsPerMonth;
        if (simulateGoals && goals.length > 0) {
          if (usualGoalsPerMonth === goalsPerMonth) {
            goalDates = usual.value.goals;
            goalSchedule = {
              start: monthAfter(upToDay, 0),
              schedule: [
                { from: monthAfter(upToDay, 0), amount: goalsPerMonth },
              ],
              fullFirstCycleAssumed: false,
            };
          } else {
            const schedule = [
              { from: monthAfter(upToDay, 0), amount: goalsPerMonth },
              { from: monthAfter(upToDay, 1), amount: usualGoalsPerMonth },
            ];
            const sim = await math.simulateGoals(
              monthAfter(upToDay, 0),
              schedule,
              goals,
            );
            if (sim !== null) {
              goalDates = sim;
              goalSchedule = {
                start: monthAfter(upToDay, 0),
                schedule,
                fullFirstCycleAssumed: false,
              };
            }
          }
        }
      }
    } else {
      const r = await math.summary(
        baseToPlan,
        saved.rule,
        simulateGoals ? goals : [],
        today,
      );
      if (!r.ok) {
        return null;
      }
      rule = saved.rule;
      buckets = r.value.buckets;
      fullMonthSpend = r.value.totals.spend;
      goalsPerMonth = r.value.goalsPerMonth;
      usualGoalsPerMonth = goalsPerMonth;
      goalDates = r.value.goals;
      if (simulateGoals && goals.length > 0) {
        goalSchedule = {
          start: monthAfter(upToDay, 0),
          schedule: [{ from: monthAfter(upToDay, 0), amount: goalsPerMonth }],
          fullFirstCycleAssumed: true,
        };
      }
    }
  } else {
    shortfall = baseToPlan === null ? baseShortfall : 0;
    const r = await math.zeroBased(saved.amount, saved.jobs);
    if (!r.complete) {
      return null;
    }
    rule = { id: 'zero' };
    buckets = saved.jobs;
    fullMonthSpend = shortfall > 0 ? 0 : r.totals.spend;
    const zeroGoals = await math.sum([
      r.totals.save,
      INVEST_COUNTS ? r.totals.invest : 0,
    ]);
    if (zeroGoals === null) {
      return null;
    }
    goalsPerMonth = shortfall > 0 ? 0 : zeroGoals;
    usualGoalsPerMonth = goalsPerMonth;
  }

  if (monthBase.id !== inForce.id) {
    if (hasCycleIncomeAdjustment && baseSplit.kind === 'rule') {
      const adjBase = await math.cycleIncome({
        expectedIncome,
        actualIncome: cycle.actualIncomePaise ?? expectedIncome,
        costs,
        rule: baseSplit.rule,
        daysInCycle,
        bonusChoice: cycle.bonusChoice ?? 'ignore',
        investCounts: INVEST_COUNTS,
      });
      if (!adjBase.ok) {
        return null;
      }
      fullMonthSpend = adjBase.value.totals.spend;
    } else if (baseSplit.kind === 'rule' && baseToPlan !== null) {
      const r = await math.summary(baseToPlan, baseSplit.rule, [], today);
      if (!r.ok) {
        return null;
      }
      fullMonthSpend = r.value.totals.spend;
    } else if (baseSplit.kind === 'zero') {
      const r = await math.zeroBased(baseSplit.amount, baseSplit.jobs);
      if (!r.complete) {
        return null;
      }
      fullMonthSpend = shortfall > 0 ? 0 : r.totals.spend;
    } else {
      return null;
    }
  }

  const spendMonth =
    shortfall > 0
      ? 0
      : await monthSpend(math, cycle, fullMonthSpend, changes, carriedIn);
  if (spendMonth === null) {
    return null;
  }

  return {
    monthBase,
    changes,
    inForce,
    daysInCycle,
    rule,
    buckets,
    fullMonthSpend,
    spendMonth,
    goalsPerMonth,
    usualGoalsPerMonth,
    shortfall,
    monthlyFixed,
    goalDates,
    goalSchedule,
  };
}

/**
 * Returns the current-cycle Goal Check Month 0 override (`FirstMonthPool`) when
 * active Funded mode or a variable/partial current cycle alters Month 0 savings.
 */
export function firstMonthPoolForCycle(
  accounting: FundedCycleResult | null,
  goalSchedule: ResolvedCyclePlan['goalSchedule'],
): number | undefined {
  if (accounting?.mode === 'funded') {
    return accounting.affordableGoalCommitment;
  }
  if (
    goalSchedule &&
    goalSchedule.schedule.length > 1 &&
    goalSchedule.schedule[0].amount !== goalSchedule.schedule[1].amount
  ) {
    return goalSchedule.schedule[0].amount;
  }
  return undefined;
}
