import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onStoreChanged,
  store as appStore,
  type BalanceSnapshot,
  type BonusChoice,
  type Cycle,
  type GoalContribution,
  type NewBalanceSnapshot,
  type PaymentMethod,
  type SmsItem,
  type Spend,
} from '../../../core/store';
import {
  computeCycleAccounting,
  type SnapshotFreshness,
} from '../../../domain/cycleAccounting';
import {
  EARLY_SALARY_DAYS,
  addDays,
  daysFrom,
  isoDay,
  latestPayDate,
  monthAfter,
  payDateOfMonth,
  payDayOf,
} from '../../../domain/cycle';
import { monthVersions } from '../../../domain/monthBudget';
import { INVEST_COUNTS, type FundedCycleResult } from '../../../domain/plan';
import { readSplit } from '../../../domain/planVersions';

export type {
  BalanceScope,
  BalanceSnapshot,
  BonusChoice,
  FixedCost,
  GoalCashImpact,
  NewBalanceSnapshot,
  PaymentMethod,
  SnapshotGoalCommitmentState,
  SnapshotIncomeState,
  SnapshotSource,
  Spend,
} from '../../../core/store';
export type { SnapshotFreshness } from '../../../domain/cycleAccounting';
import {
  usePlan,
  type Afford,
  type Allocation,
  type CycleIncomeResult,
  type GoalDate,
  type GoalSimulation,
  type Kind,
  type Rule,
} from './usePlan';

/** Forecast schedule used to explain per-month goal allocations. */
export interface GoalSchedulePlan {
  start: string;
  schedule: { from: string; amount: number }[];
  fullFirstCycleAssumed: boolean;
}

/** What the Add spend sheet sends (FR-25, FR-26). Money is integer paise. */
export interface NewSpend {
  amount: number;
  bucket: { name: string; kind: Kind };
  category: string | null;
  note: string | null;
  paymentMethod?: PaymentMethod | null;
  spentOn?: string;
  includedInSnapshotId?: number | null;
}

export interface CashWallet {
  total: number;
  spent: number;
  left: number;
}

export interface CycleSalaryOptions {
  actualIncomePaise?: number | null;
  bonusChoice?: BonusChoice | null;
  coverShortfallFromSavings?: boolean;
  waitingForRest?: boolean;
}

export interface HomeState {
  loading: boolean;
  /** The engine refused the saved plan: shown, never hidden. */
  failed: boolean;
  /** The saved rule; a zero-based plan has id "zero" and no shares. */
  rule: Rule | null;
  buckets: Allocation[];
  spendMonth: number;
  /** Spent from Spend this month, added up by the engine. */
  spent: number;
  spendLeft: number;
  daily: number;
  daysLeft: number;
  /** Cash withdrawn at ATMs and cash spent since the first withdrawal (FR-35). */
  cashWallet: CashWallet | null;
  goalDates: GoalDate[];
  goalsPerMonth: number;
  /** Exact schedule and first-cycle assumption behind `goalDates`. */
  goalSchedule: GoalSchedulePlan | null;
  /** Loads projected per-month goal allocations from the Go engine without modifying saved balances. */
  loadGoalRoadmap(): Promise<GoalSimulation | null>;
  /** Days in the whole pay month, from its pay date (a change right now). */
  daysInCycle: number;
  /** Expected monthly income from `income_sources` (never overwritten by cycle actuals). */
  expectedSalary: number;
  /** Monthly reserve supplied by the same engine result as the active plan. */
  monthlyFixed: number | null;
  /** Fixed-cost shortfall covered on this cycle via "Use your own savings" (FR-40). */
  shortfall: number;
  /** This cycle's saved spends, newest first. */
  spends: Spend[];
  /** The plan month running now (FR-36). */
  cycle: Cycle | null;
  /** The next pay date: the day after this month's last day. */
  nextPayDay: string | null;
  /**
   * The salary question on Home: `early` up to 5 days before the pay date
   * (FR-38), `late` after this month's last day while no salary was
   * confirmed (FR-37: the old month keeps running), otherwise `none`.
   */
  salary: 'none' | 'early' | 'late';
  /** The month before this one ended and has no review yet (FR-51). */
  reviewDue: string | null;
  /** Active user-reported balance snapshot, or null when in Estimated mode (ADR-0011). */
  snapshot: BalanceSnapshot | null;
  /** Go-calculated cycle reconciliation state (Estimated vs Funded, deductions, cushions). */
  accounting: FundedCycleResult | null;
  /** Freshness and uncertainty metadata for the reported balance snapshot. */
  freshness: SnapshotFreshness | null;
  /** Count of unpaid bills still tracked on the active snapshot. */
  unpaidBillCount: number;
  /** Saves a new available-money snapshot (or balance refresh). */
  saveSnapshot(snapshot: NewBalanceSnapshot): Promise<boolean>;
  /** Clears the active snapshot back to Estimated mode without losing history. */
  clearSnapshot(): Promise<boolean>;
  /** Marks an unpaid snapshot bill item as paid after the snapshot. */
  markBillPaid(
    billItemId: number,
    settledSpendId?: number | null,
  ): Promise<boolean>;
  /** Previews before -> after safe-to-spend from Go before persisting a snapshot. */
  previewAvailableMoney(
    snapshot: NewBalanceSnapshot,
  ): Promise<FundedCycleResult | null>;
  /** Starts the next month from today, once the salary is in (FR-37, FR-39). */
  startMonth(options?: CycleSalaryOptions): Promise<boolean>;
  /** Updates the running cycle's actual salary, bonus choice, or shortfall cover (FR-39, FR-40). */
  adjustCycleIncome(options: CycleSalaryOptions): Promise<boolean>;
  /** Asks the Go engine how an actual salary splits before applying it (FR-39, FR-40). */
  previewCycleIncome(
    actualIncome: number,
    bonusChoice?: BonusChoice,
    forNextCycle?: boolean,
  ): Promise<CycleIncomeResult | null>;
  /** What a spend would do, before it is added. */
  check(price: number): Promise<Afford | null>;
  /**
   * Saves a spend; Spend left and today's amount are worked out again by the
   * engine from every saved spend. False when it could not be saved.
   */
  add(spend: NewSpend): Promise<boolean>;
  remove(id: number): Promise<void>;
  /** Reads the spends again, after they changed elsewhere (bank SMS answers). */
  reload(): void;
}

/** Home after a plan is chosen: every amount comes from the engine. */
export function useHome(): HomeState {
  const plan = usePlan();
  const [state, setState] = useState<
    Omit<
      HomeState,
      | 'check'
      | 'add'
      | 'remove'
      | 'startMonth'
      | 'adjustCycleIncome'
      | 'previewCycleIncome'
      | 'loadGoalRoadmap'
      | 'saveSnapshot'
      | 'clearSnapshot'
      | 'markBillPaid'
      | 'previewAvailableMoney'
      | 'reload'
    >
  >({
    loading: true,
    failed: false,
    rule: null,
    buckets: [],
    spendMonth: 0,
    spent: 0,
    spendLeft: 0,
    daily: 0,
    daysLeft: plan.days,
    cashWallet: null,
    daysInCycle: plan.days,
    expectedSalary: 0,
    monthlyFixed: null,
    shortfall: 0,
    goalDates: [],
    goalsPerMonth: 0,
    goalSchedule: null,
    spends: [],
    cycle: null,
    snapshot: null,
    accounting: null,
    freshness: null,
    unpaidBillCount: 0,
    nextPayDay: null,
    salary: 'none',
    reviewDue: null,
  });
  /** Bumped after a spend, snapshot, or goal ledger entry changes. */
  const [version, setVersion] = useState(0);
  /** Bumped silently inside compute so previewAvailableMoney reads the same inputs. */
  const [previewCtx, setPreviewCtx] = useState<{
    cycle: Cycle;
    fullMonthSpend: number;
    changes: ReturnType<typeof monthVersions>['changes'];
    carriedIn: number;
    shortfall: number;
    spends: Spend[];
    daysLeft: number;
    day: string;
    plannedGoalPool: number;
    cycleNetSaved: number;
    cashWithdrawals: SmsItem[];
    smsWaiting: SmsItem[];
    smsAnswered: SmsItem[];
    goalContributions: GoalContribution[];
  } | null>(null);
  const {
    math,
    store,
    today,
    goals,
    base,
    error: planError,
    current,
    loading,
    incomes,
    costs,
    history,
  } = plan;
  const payDay = payDayOf(incomes);

  useEffect(() => {
    if (loading) {
      return;
    }
    let live = true;
    const fail = () =>
      live && setState(s => ({ ...s, loading: false, failed: true }));
    if (
      current === null ||
      (base === null && planError?.kind !== 'shortfall')
    ) {
      fail();
      return;
    }
    const day = isoDay(today);
    (async () => {
      const expectedIncome =
        base !== null ? base.income : await math.plannableIncome(incomes);
      if (expectedIncome === null) {
        return fail();
      }
      // The month running now; the first one starts when the plan does
      // (part-way through a pay month, its amount shared by the days left).
      let cycle: Cycle | null;
      let spends: Spend[];
      let wallet: {
        deposits: number[];
        cashSpends: number[];
        withdrawals?: SmsItem[];
      };
      let snapshot: BalanceSnapshot | null = null;
      let cycleNetSaved = 0;
      let goalContributions: GoalContribution[] = [];
      let smsWaiting: SmsItem[] = [];
      let smsAnswered: SmsItem[] = [];
      try {
        cycle = await store.currentCycle();
        if (cycle === null) {
          const scheduled = latestPayDate(day, payDay);
          // The first plan's start, not a later change's (FR-48 keeps the
          // month that a change made right now falls in).
          const first = history[0] ?? current;
          const start =
            first.effectiveFrom > scheduled ? first.effectiveFrom : scheduled;
          const built = await math.cycle(
            scheduled,
            start <= day ? start : day,
            payDay,
          );
          if (built === null) {
            return fail();
          }
          const r = await store.startCycle({
            ...built,
            partial: built.start > built.scheduled,
          });
          cycle = 'started' in r ? r.started : r.alreadyStarted;
        }
        const [sp, wl, snap, gSum, gHist, waiting, answered] =
          await Promise.all([
            store.spends(cycle.start, day),
            store.cashWallet
              ? store.cashWallet()
              : Promise.resolve({
                  deposits: [],
                  cashSpends: [],
                  withdrawals: [],
                }),
            store.cycleSnapshot
              ? store.cycleSnapshot().catch(() => null)
              : Promise.resolve(null),
            store.currentCycleGoalSaved
              ? store
                  .currentCycleGoalSaved(undefined, cycle.id)
                  .catch(() => null)
              : Promise.resolve(null),
            store.goalContributions
              ? store.goalContributions(undefined, 100).catch(() => [])
              : Promise.resolve([]),
            store.smsWaiting
              ? store.smsWaiting().catch(() => [])
              : Promise.resolve([]),
            store.smsAnswered
              ? store.smsAnswered().catch(() => [])
              : Promise.resolve([]),
          ]);
        spends = sp;
        wallet = wl;
        snapshot = snap;
        cycleNetSaved = gSum?.netPaise ?? 0;
        goalContributions = gHist;
        smsWaiting = waiting;
        smsAnswered = answered;
      } catch {
        return fail();
      }
      // The month's plan is the version in force when it began; changes made
      // right now since then move money for the rest of it (FR-46, FR-48).
      const { monthBase, changes, inForce } = monthVersions(
        history,
        current,
        cycle,
        day,
      );
      // What last month rolled into this month's Spend (FR-52).
      let carriedIn = 0;
      let reviewDue: string | null = null;
      try {
        const before = await store.previousCycle(cycle.scheduled);
        const review = before ? await store.monthReview(before.id) : null;
        carriedIn = review?.toNextSpendPaise ?? 0;
        reviewDue =
          before !== null && review === null ? before.scheduled : null;
      } catch {
        return fail();
      }
      const baseSplit = readSplit(monthBase.splitJson);
      const saved = readSplit(inForce.splitJson);
      if (baseSplit === null || saved === null) {
        return fail();
      }
      const daysInCycle = daysFrom(cycle.scheduled, cycle.end) + 1;
      const hasCycleIncomeAdjustment =
        cycle.actualIncomePaise != null ||
        Boolean(cycle.coverShortfallFromSavings) ||
        base === null;
      let buckets: Allocation[];
      let spendMonth = 0;
      let goalDates: GoalDate[] = [];
      let goalsPerMonth = 0;
      let goalSchedule: GoalSchedulePlan | null = null;
      let shortfall = 0;
      let monthlyFixed = base?.monthlyFixed ?? null;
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
            return fail();
          }
          rule = saved.rule;
          buckets = adj.value.buckets;
          spendMonth = adj.value.totals.spend;
          goalsPerMonth = adj.value.goalsPerMonth;
          shortfall = adj.value.shortfall;
          monthlyFixed = adj.value.monthlyFixed;
          if (goals.length > 0 && base !== null) {
            const usual = await math.summary(
              base.toPlan,
              saved.rule,
              goals,
              today,
            );
            if (!usual.ok) {
              return fail();
            }
            if (usual.value.goalsPerMonth === goalsPerMonth) {
              goalDates = usual.value.goals;
              goalSchedule = {
                start: monthAfter(day, 0),
                schedule: [{ from: monthAfter(day, 0), amount: goalsPerMonth }],
                fullFirstCycleAssumed: false,
              };
            } else {
              const schedule = [
                { from: monthAfter(day, 0), amount: goalsPerMonth },
                {
                  from: monthAfter(day, 1),
                  amount: usual.value.goalsPerMonth,
                },
              ];
              const sim = await math.simulateGoals(
                monthAfter(day, 0),
                schedule,
                goals,
              );
              if (sim !== null) {
                goalDates = sim;
                goalSchedule = {
                  start: monthAfter(day, 0),
                  schedule,
                  fullFirstCycleAssumed: false,
                };
              }
            }
          }
        } else {
          const r = await math.summary(base.toPlan, saved.rule, goals, today);
          if (!r.ok) {
            return fail();
          }
          rule = saved.rule;
          buckets = r.value.buckets;
          spendMonth = r.value.totals.spend;
          goalDates = r.value.goals;
          goalsPerMonth = r.value.goalsPerMonth;
          if (goals.length > 0) {
            goalSchedule = {
              start: monthAfter(day, 0),
              schedule: [{ from: monthAfter(day, 0), amount: goalsPerMonth }],
              fullFirstCycleAssumed: true,
            };
          }
        }
      } else {
        if (base === null && planError?.kind === 'shortfall') {
          shortfall = planError.shortfall;
        }
        const r = await math.zeroBased(saved.amount, saved.jobs);
        if (!r.complete) {
          return fail();
        }
        rule = { id: 'zero' };
        buckets = saved.jobs;
        spendMonth = shortfall > 0 ? 0 : r.totals.spend;
      }
      if (monthBase.id !== inForce.id) {
        // Spend starts from the month's own plan (a share rule: a change
        // right now needs one); each change since moved part of it.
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
            return fail();
          }
          spendMonth = adjBase.value.totals.spend;
        } else {
          const r =
            baseSplit.kind === 'rule' && base !== null
              ? await math.summary(base.toPlan, baseSplit.rule, [], today)
              : null;
          if (r === null || !r.ok) {
            return fail();
          }
          spendMonth = r.value.totals.spend;
        }
      }
      // A late salary keeps the old month running (FR-37). What is left is
      // spread over up to 5 more days rather than offered all at once today.
      const late = day > cycle.end;
      const daysLeft = late ? EARLY_SALARY_DAYS : daysFrom(day, cycle.end) + 1;
      const nextPayDay = addDays(cycle.end, 1);
      const salary = late
        ? 'late'
        : daysFrom(day, nextPayDay) <= EARLY_SALARY_DAYS
        ? 'early'
        : 'none';
      const fullMonthSpend = spendMonth;
      const usualSummary =
        base !== null && saved.kind === 'rule'
          ? await math.summary(base.toPlan, saved.rule, [], today)
          : null;
      const usualGoalsPerMonth =
        usualSummary !== null && usualSummary.ok
          ? usualSummary.value.goalsPerMonth
          : goalsPerMonth;

      const accountingResult = await computeCycleAccounting({
        math,
        cycle,
        fullMonthSpend,
        changes,
        carriedIn,
        shortfall,
        spends,
        daysLeft,
        todayIso: day,
        plannedGoalPool: goalsPerMonth,
        cycleNetSaved,
        snapshot,
        cashWithdrawals: wallet.withdrawals ?? [],
        smsWaiting,
        smsAnswered,
        goalContributions,
      });
      if (accountingResult === null) {
        return fail();
      }
      spendMonth = accountingResult.spendMonth;
      const status = accountingResult.status;

      // In Funded mode, Month 0 goal schedule uses only the affordable remaining
      // commitment above recorded Goal.savedPaise (never double-counting savedPaise).
      if (
        status.mode === 'funded' &&
        goals.length > 0 &&
        saved.kind === 'rule'
      ) {
        const month0Pool = status.affordableGoalCommitment;
        const schedule = [
          { from: monthAfter(day, 0), amount: month0Pool },
          { from: monthAfter(day, 1), amount: usualGoalsPerMonth },
        ];
        const sim = await math.simulateGoals(
          monthAfter(day, 0),
          schedule,
          goals,
        );
        if (sim !== null) {
          goalDates = sim;
          goalSchedule = {
            start: monthAfter(day, 0),
            schedule,
            fullFirstCycleAssumed: false,
          };
        }
      }

      let cashWallet: CashWallet | null = null;
      if (wallet.deposits.length > 0) {
        const deposited = await math.spendStatus(0, wallet.deposits, 1);
        if (deposited === null) {
          return fail();
        }
        const cashStatus = await math.spendStatus(
          deposited.spent,
          wallet.cashSpends,
          1,
        );
        if (cashStatus === null) {
          return fail();
        }
        cashWallet = {
          total: deposited.spent,
          spent: cashStatus.spent,
          left: cashStatus.spendLeft,
        };
      }
      if (live) {
        setPreviewCtx({
          cycle,
          fullMonthSpend,
          changes,
          carriedIn,
          shortfall,
          spends,
          daysLeft,
          day,
          plannedGoalPool: goalsPerMonth,
          cycleNetSaved,
          cashWithdrawals: wallet.withdrawals ?? [],
          smsWaiting,
          smsAnswered,
          goalContributions,
        });
        setState({
          loading: false,
          failed: false,
          rule,
          buckets,
          spendMonth,
          spent: status.spentTotal,
          spendLeft: status.effectiveSpendLeft,
          daily: status.daily,
          daysLeft,
          cashWallet,
          daysInCycle,
          expectedSalary: expectedIncome,
          monthlyFixed,
          shortfall,
          goalDates,
          goalsPerMonth,
          goalSchedule,
          spends,
          cycle,
          snapshot,
          accounting: status,
          freshness: accountingResult.freshness,
          unpaidBillCount: accountingResult.unpaidBillCount,
          nextPayDay,
          salary,
          reviewDue,
        });
      }
    })();
    return () => {
      live = false;
    };
  }, [
    loading,
    current,
    history,
    base,
    planError,
    goals,
    math,
    store,
    today,
    payDay,
    incomes,
    costs,
    version,
  ]);

  useEffect(() => {
    if (store !== appStore) {
      return undefined;
    }
    return onStoreChanged(area => {
      if (area === 'ledger' || area === 'sms') {
        setVersion(v => v + 1);
      }
    });
  }, [store]);

  const check = useCallback(
    (price: number) =>
      math.afford(price, state.spendLeft, state.daysLeft, plan.dailyFloor),
    [math, state.spendLeft, state.daysLeft, plan.dailyFloor],
  );

  const add = useCallback(
    async (spend: NewSpend) => {
      try {
        const saved = await store.addSpend({
          id: 0,
          amountPaise: spend.amount,
          bucketName: spend.bucket.name,
          bucketKind: spend.bucket.kind,
          category: spend.category,
          note: spend.note,
          spentOn: spend.spentOn ?? isoDay(today),
          source: 'manual',
          paymentMethod: spend.paymentMethod ?? null,
          ...(spend.includedInSnapshotId !== undefined
            ? { includedInSnapshotId: spend.includedInSnapshotId }
            : {}),
        });
        if ('problems' in saved) {
          return false;
        }
      } catch {
        return false;
      }
      setVersion(v => v + 1);
      return true;
    },
    [store, today],
  );

  const remove = useCallback(
    async (id: number) => {
      try {
        await store.deleteSpend(id);
      } finally {
        setVersion(v => v + 1);
      }
    },
    [store],
  );

  const startMonth = useCallback(
    async (options?: CycleSalaryOptions) => {
      if (state.nextPayDay === null) {
        return false;
      }
      const day = isoDay(today);
      const built = await math.cycle(
        payDateOfMonth(state.nextPayDay, payDay),
        day,
        payDay,
      );
      if (built === null) {
        return false;
      }
      try {
        await store.startCycle({
          ...built,
          partial: false,
          ...(options?.actualIncomePaise !== undefined
            ? { actualIncomePaise: options.actualIncomePaise }
            : {}),
          ...(options?.bonusChoice !== undefined
            ? { bonusChoice: options.bonusChoice }
            : {}),
          ...(options?.coverShortfallFromSavings !== undefined
            ? { coverShortfallFromSavings: options.coverShortfallFromSavings }
            : {}),
          ...(options?.waitingForRest !== undefined
            ? { waitingForRest: options.waitingForRest }
            : {}),
        });
      } catch {
        return false;
      }
      setVersion(v => v + 1);
      return true;
    },
    [math, store, today, payDay, state.nextPayDay],
  );

  const adjustCycleIncome = useCallback(
    async (options: CycleSalaryOptions) => {
      if (state.cycle === null) {
        return false;
      }
      try {
        await store.updateCycleIncome(
          state.cycle.id,
          options.actualIncomePaise ?? null,
          options.bonusChoice ?? null,
          Boolean(options.coverShortfallFromSavings),
          Boolean(options.waitingForRest),
        );
      } catch {
        return false;
      }
      setVersion(v => v + 1);
      return true;
    },
    [store, state.cycle],
  );

  const saveSnapshot = useCallback(
    async (draft: NewBalanceSnapshot): Promise<boolean> => {
      if (!store.saveBalanceSnapshot) {
        return false;
      }
      try {
        await store.saveBalanceSnapshot({
          ...draft,
          cycleId: draft.cycleId ?? state.cycle?.id ?? null,
          asOfDate: draft.asOfDate ?? isoDay(today),
          asOfEpochMs: draft.asOfEpochMs ?? today.getTime(),
        });
      } catch {
        return false;
      }
      setVersion(v => v + 1);
      return true;
    },
    [store, state.cycle?.id, today],
  );

  const clearSnapshot = useCallback(async (): Promise<boolean> => {
    if (!store.clearBalanceSnapshot) {
      return false;
    }
    try {
      await store.clearBalanceSnapshot();
    } catch {
      return false;
    }
    setVersion(v => v + 1);
    return true;
  }, [store]);

  const markBillPaid = useCallback(
    async (
      billItemId: number,
      settledSpendId?: number | null,
    ): Promise<boolean> => {
      if (!store.markSnapshotBillPaid) {
        return false;
      }
      try {
        await store.markSnapshotBillPaid(billItemId, settledSpendId);
      } catch {
        return false;
      }
      setVersion(v => v + 1);
      return true;
    },
    [store],
  );

  const previewAvailableMoney = useCallback(
    async (draft: NewBalanceSnapshot): Promise<FundedCycleResult | null> => {
      if (!previewCtx) {
        return null;
      }
      const transient: BalanceSnapshot = {
        id: -1,
        cycleId: draft.cycleId ?? previewCtx.cycle.id,
        status: 'active',
        supersedesSnapshotId: state.snapshot?.id ?? null,
        scope: draft.scope ?? 'bank_plus_cash',
        reportedBalancePaise: draft.reportedBalancePaise,
        asOfEpochMs: draft.asOfEpochMs ?? today.getTime(),
        asOfDate: draft.asOfDate ?? previewCtx.day,
        incomeState: draft.incomeState ?? 'received',
        billsState: draft.billsState ?? 'all_paid',
        unpaidBillsIncludedPaise: draft.unpaidBillsIncludedPaise ?? 0,
        periodicReservesIncludedPaise: draft.periodicReservesIncludedPaise ?? 0,
        savedInScopePaise: draft.savedInScopePaise ?? 0,
        cycleGoalCommitmentState: draft.cycleGoalCommitmentState ?? 'included',
        plannedGoalCommitmentPaise: draft.plannedGoalCommitmentPaise ?? null,
        source: draft.source ?? 'refresh',
        note: draft.note ?? null,
        createdAtEpochMs: today.getTime(),
        billItems: (draft.billItems ?? []).map((b, i) => ({
          id: -(i + 1),
          snapshotId: -1,
          fixedCostId: b.fixedCostId ?? null,
          nameSnapshot: b.nameSnapshot,
          dueAmountPaise: b.dueAmountPaise,
          status: b.status,
          settledSpendId: null,
          updatedAtEpochMs: today.getTime(),
        })),
      };
      const res = await computeCycleAccounting({
        math,
        cycle: previewCtx.cycle,
        fullMonthSpend: previewCtx.fullMonthSpend,
        changes: previewCtx.changes,
        carriedIn: previewCtx.carriedIn,
        shortfall: previewCtx.shortfall,
        spends: previewCtx.spends,
        daysLeft: previewCtx.daysLeft,
        todayIso: previewCtx.day,
        plannedGoalPool: previewCtx.plannedGoalPool,
        cycleNetSaved: previewCtx.cycleNetSaved,
        snapshot: transient,
        cashWithdrawals: previewCtx.cashWithdrawals,
        smsWaiting: previewCtx.smsWaiting,
        smsAnswered: previewCtx.smsAnswered,
        goalContributions: previewCtx.goalContributions,
      });
      return res?.status ?? null;
    },
    [math, previewCtx, state.snapshot?.id, today],
  );

  const previewCycleIncome = useCallback(
    async (
      actualIncome: number,
      bonusChoice?: BonusChoice,
      forNextCycle?: boolean,
    ): Promise<CycleIncomeResult | null> => {
      const ruleFromCurrent = current ? readSplit(current.splitJson) : null;
      const activeRule: Rule | null =
        state.rule && state.rule.id !== 'zero'
          ? state.rule
          : ruleFromCurrent?.kind === 'rule'
          ? ruleFromCurrent.rule
          : null;
      if (activeRule === null) {
        return null;
      }
      const expected =
        base !== null ? base.income : await math.plannableIncome(incomes);
      if (expected === null) {
        return null;
      }
      let days = state.daysInCycle;
      if (forNextCycle && state.nextPayDay !== null) {
        const day = isoDay(today);
        const built = await math.cycle(
          payDateOfMonth(state.nextPayDay, payDay),
          day,
          payDay,
        );
        if (built !== null) {
          days = daysFrom(built.scheduled, built.end) + 1;
        }
      }
      const r = await math.cycleIncome({
        expectedIncome: expected,
        actualIncome,
        costs,
        rule: activeRule,
        daysInCycle: Math.max(1, days),
        bonusChoice,
        investCounts: INVEST_COUNTS,
      });
      return r.ok ? r.value : null;
    },
    [
      state.rule,
      state.daysInCycle,
      state.nextPayDay,
      current,
      base,
      math,
      incomes,
      costs,
      today,
      payDay,
    ],
  );

  const loadGoalRoadmap =
    useCallback(async (): Promise<GoalSimulation | null> => {
      if (!state.goalSchedule || goals.length === 0) {
        return null;
      }
      return math.simulateGoalsBreakdown(
        state.goalSchedule.start,
        state.goalSchedule.schedule,
        goals,
      );
    }, [state.goalSchedule, goals, math]);

  const reload = useCallback(() => setVersion(v => v + 1), []);

  // One object per change of figures, so listeners (alerts) run only then.
  return useMemo(
    () => ({
      ...state,
      check,
      add,
      remove,
      startMonth,
      adjustCycleIncome,
      previewCycleIncome,
      loadGoalRoadmap,
      saveSnapshot,
      clearSnapshot,
      markBillPaid,
      previewAvailableMoney,
      reload,
    }),
    [
      state,
      check,
      add,
      remove,
      startMonth,
      adjustCycleIncome,
      previewCycleIncome,
      loadGoalRoadmap,
      saveSnapshot,
      clearSnapshot,
      markBillPaid,
      previewAvailableMoney,
      reload,
    ],
  );
}
