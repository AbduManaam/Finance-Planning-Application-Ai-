import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onStoreChanged,
  store as appStore,
  type Cycle,
  type Goal,
  type MonthReview,
  type RolloverTo,
} from '../../../core/store';
import { monthAfter } from '../../../domain/cycle';
import { resolveCyclePlan } from '../../../domain/cycleAccounting';
import { monthOf } from '../../../domain/plan';
import { usePlan, type GoalDate } from './usePlan';

export type { RolloverTo } from '../../../core/store';

/**
 * A Save rollover is added to the first goal not yet reached (founder decision
 * 2026-12-10), so goal dates
 * stay honest (the engine fixtures count November's ₹310 in its goal money).
 */
export const ROLLOVER_COUNTS_TO_GOALS = true;

/** How many categories the review lists. */
export const TOP_CATEGORIES = 3;

/** The one suggestion the review makes (FR-51). */
export type Tip = 'over' | 'under' | 'onTrack';

export interface MonthEndReview {
  cycle: Cycle;
  /** Spend for the month (shared, changed and carried in as Home had it). */
  spendPlan: number;
  spent: number;
  /** Spend left at the end; below zero when overspent. */
  unspent: number;
  /** Spent as a whole percent of the plan, rounded down (also the share card's). */
  percentSpent: number;
  /** Money a month the plan sends to goals. */
  toGoals: number;
  /** Ongoing monthly goal pool after the ended cycle's one-time adjustments. */
  usualToGoals: number;
  /** Actual goal contributions net-recorded in this cycle via the goal ledger (or null if unavailable). */
  goalsRecorded: number | null;
  /** Unmet planned goal allocation for this cycle: max(0, toGoals - goalsRecorded). */
  goalsMissed: number;
  /** True when `actualIncomePaise` came from the cycle record rather than current income settings. */
  incomeFromCycleRecord: boolean;
  /** Fixed costs have no separate per-cycle snapshot, so history uses current saved bills. */
  historicalInputsQualified: boolean;
  /** Biggest spending categories; `other` for spends with none. */
  categories: { key: string; total: number }[];
  goalsBefore: GoalDate[];
  /** Goal dates once the Save rollover is added to `goal`. */
  goalsAfter: GoalDate[];
  tip: Tip;
}

export interface MonthEndState {
  loading: boolean;
  failed: boolean;
  /** No month has ended yet. */
  none: boolean;
  /** This month was already closed: the saved review. */
  closed: MonthReview | null;
  review: MonthEndReview | null;
  /** The month that ended, worked out even once it is closed (Ask reads it). */
  ended: MonthEndReview | null;
  rolloverTo: RolloverTo;
  setRolloverTo(to: RolloverTo): void;
  /** True only when user explicitly confirms setting aside the Save rollover externally. */
  rolloverConfirmed: boolean;
  setRolloverConfirmed(confirmed: boolean): void;
  /** False if adding rollover.toSave would exceed the goal's remaining target. */
  canCreditRollover: boolean;
  /** The engine's split of what was left, for the chosen target. */
  rollover: { toSave: number; toNextSpend: number } | null;
  /** The goal a Save rollover goes to, or null. */
  goal: Goal | null;
  /** Saves the review and (only if explicitly confirmed) credits rollover once (FR-52). */
  close(): Promise<boolean>;
}

/** The review of the month that just ended (FR-51, FR-52). */
export function useMonthEnd(): MonthEndState {
  const plan = usePlan();
  const {
    math,
    store,
    base,
    error: planError,
    incomes,
    costs,
    goals,
    history,
    current,
    today,
    loading,
    reload,
  } = plan;
  const [ledgerVersion, setLedgerVersion] = useState(0);
  useEffect(() => {
    if (store !== appStore) {
      return undefined;
    }
    return onStoreChanged(area => {
      if (area === 'ledger') {
        setLedgerVersion(v => v + 1);
      }
    });
  }, [store]);
  const [state, setState] = useState<{
    loading: boolean;
    failed: boolean;
    none: boolean;
    closed: MonthReview | null;
    review: MonthEndReview | null;
  }>({ loading: true, failed: false, none: false, closed: null, review: null });
  const [rolloverTo, setRolloverTo] = useState<RolloverTo>('save');
  const [rolloverConfirmed, setRolloverConfirmed] = useState(false);
  const [canCreditRollover, setCanCreditRollover] = useState(false);
  const [rollover, setRollover] = useState<{
    toSave: number;
    toNextSpend: number;
  } | null>(null);
  const [goalsAfter, setGoalsAfter] = useState<GoalDate[] | null>(null);
  const closingRef = useRef(false);
  const goal = ROLLOVER_COUNTS_TO_GOALS
    ? goals.find(g => g.savedPaise < g.targetPaise) ?? null
    : null;

  useEffect(() => {
    if (loading) {
      return;
    }
    let live = true;
    const done = (s: Partial<typeof state>) =>
      live &&
      setState({
        loading: false,
        failed: false,
        none: false,
        closed: null,
        review: null,
        ...s,
      });
    const fail = () => done({ failed: true });
    (async () => {
      if (
        current === null ||
        (base === null && planError?.kind !== 'shortfall')
      ) {
        return fail();
      }
      try {
        const expectedIncome =
          base !== null ? base.income : await math.plannableIncome(incomes);
        if (expectedIncome === null) {
          return fail();
        }
        const cycle = await store.previousCycle();
        if (cycle === null) {
          return done({ none: true });
        }
        // A closed month still has its review worked out: Ask reads it
        // ("How was last month?"); the screen shows "already closed".
        const closed = await store.monthReview(cycle.id);
        const before = await store.previousCycle(cycle.scheduled);
        const carried = before ? await store.monthReview(before.id) : null;
        const spends = (await store.spends(cycle.start, cycle.end)).filter(
          sp => sp.bucketKind === 'spend',
        );
        const resolved = await resolveCyclePlan({
          math,
          cycle,
          history,
          fallbackPlan: current,
          upToDay: cycle.end,
          today,
          expectedIncome,
          baseToPlan: base?.toPlan ?? null,
          baseMonthlyFixed: base?.monthlyFixed ?? null,
          baseShortfall:
            planError?.kind === 'shortfall' ? planError.shortfall : 0,
          costs,
          goals,
          carriedIn: carried?.toNextSpendPaise ?? 0,
        });
        if (resolved === null) {
          return fail();
        }
        const spendPlan = resolved.spendMonth;
        const toGoals = resolved.goalsPerMonth;
        const usualToGoals = resolved.usualGoalsPerMonth;
        const [status, categories, gSaved] = await Promise.all([
          math.spendStatus(
            spendPlan,
            spends.map(sp => sp.amountPaise),
            1,
          ),
          math.byCategory(
            spends.map(sp => ({
              key: sp.category ?? 'other',
              amount: sp.amountPaise,
            })),
          ),
          store.currentCycleGoalSaved
            ? store.currentCycleGoalSaved(undefined, cycle.id).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (status === null || categories === null) {
          return fail();
        }
        const goalsRecorded = gSaved ? gSaved.netPaise : null;
        let goalsMissed = 0;
        if (goalsRecorded !== null && closed === null) {
          if (goalsRecorded === 0) {
            goalsMissed = toGoals;
          } else {
            const missedRaw = await math.sum([toGoals, -goalsRecorded]);
            if (missedRaw === null) {
              return fail();
            }
            goalsMissed = missedRaw > 0 ? missedRaw : 0;
          }
        }
        const percentSpent = await math.percentOf(status.spent, spendPlan);
        const month = monthOf(today);
        const goalSimSchedule =
          toGoals === usualToGoals
            ? [{ from: month, amount: toGoals }]
            : [
                { from: month, amount: toGoals },
                { from: monthAfter(`${month}-01`, 1), amount: usualToGoals },
              ];
        const goalsBefore = await math.simulateGoals(
          month,
          goalSimSchedule,
          goals,
        );
        if (percentSpent === null || goalsBefore === null) {
          return fail();
        }
        const tip: Tip =
          status.spendLeft < 0
            ? 'over'
            : percentSpent < 80
            ? 'under'
            : 'onTrack';
        done({
          closed,
          review: {
            cycle,
            spendPlan,
            spent: status.spent,
            unspent: status.spendLeft,
            percentSpent,
            toGoals,
            usualToGoals,
            goalsRecorded,
            goalsMissed,
            incomeFromCycleRecord: cycle.actualIncomePaise != null,
            historicalInputsQualified: true,
            categories: categories.slice(0, TOP_CATEGORIES),
            goalsBefore,
            goalsAfter: goalsBefore,
            tip,
          },
        });
      } catch {
        return fail();
      }
    })();
    return () => {
      live = false;
    };
  }, [
    loading,
    base,
    planError,
    incomes,
    costs,
    current,
    history,
    goals,
    math,
    store,
    today,
    ledgerVersion,
  ]);

  // The rollover and goal dates follow the user's choice and explicit confirmation (FR-52, Task 04).
  const review = state.closed === null ? state.review : null;
  useEffect(() => {
    if (review === null) {
      return;
    }
    let live = true;
    setRollover(null);
    setGoalsAfter(null);
    setCanCreditRollover(false);
    (async () => {
      const r = await math.rollover(review.unspent, rolloverTo);
      if (r === null || !live) {
        return;
      }
      let dates = review.goalsBefore;
      let canCredit = false;
      if (goal !== null && r.toSave > 0) {
        const saved = await math.sum([goal.savedPaise, r.toSave]);
        canCredit = saved !== null && saved <= goal.targetPaise;
        if (canCredit && rolloverConfirmed && saved !== null) {
          const month = monthOf(today);
          const simSched =
            review.toGoals === review.usualToGoals
              ? [{ from: month, amount: review.toGoals }]
              : [
                  { from: month, amount: review.toGoals },
                  {
                    from: monthAfter(`${month}-01`, 1),
                    amount: review.usualToGoals,
                  },
                ];
          const after = await math.simulateGoals(
            month,
            simSched,
            goals.map(g =>
              g.id === goal.id ? { ...g, savedPaise: saved } : g,
            ),
          );
          if (after !== null) {
            dates = after;
          }
        }
      }
      if (live) {
        setCanCreditRollover(canCredit);
        if (!canCredit && rolloverConfirmed) {
          setRolloverConfirmed(false);
        }
        setRollover(r);
        setGoalsAfter(dates);
      }
    })();
    return () => {
      live = false;
    };
  }, [review, rolloverTo, rolloverConfirmed, goal, goals, math, today]);

  const close = useCallback(async () => {
    if (review === null || rollover === null || closingRef.current) {
      return false;
    }
    closingRef.current = true;
    const creditGoal =
      rolloverTo === 'save' &&
      rollover.toSave > 0 &&
      goal !== null &&
      rolloverConfirmed &&
      canCreditRollover
        ? goal
        : null;
    try {
      const res = await store.closeMonth(
        {
          cycleId: review.cycle.id,
          unspentPaise: review.unspent,
          rolloverTo,
          toSavePaise: rollover.toSave,
          toNextSpendPaise: rollover.toNextSpend,
          goalId: creditGoal?.id ?? null,
          rolloverConfirmed: creditGoal !== null,
        },
        null,
      );
      if ('rejected' in res) {
        return false;
      }
    } catch {
      return false;
    } finally {
      closingRef.current = false;
    }
    await reload();
    return true;
  }, [
    review,
    rollover,
    goal,
    rolloverConfirmed,
    canCreditRollover,
    store,
    rolloverTo,
    reload,
  ]);

  return {
    ...state,
    ended: state.review,
    review:
      review === null
        ? null
        : { ...review, goalsAfter: goalsAfter ?? review.goalsBefore },
    rolloverTo,
    setRolloverTo,
    rolloverConfirmed,
    setRolloverConfirmed,
    canCreditRollover,
    rollover,
    goal,
    close,
  };
}
