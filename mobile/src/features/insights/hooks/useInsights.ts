import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { engine as appEngine, type PayPlanEngine } from '../../../core/engine';
import {
  entitlement,
  type EntitlementSource,
  type PlanTier,
} from '../../../core/entitlement';
import {
  onStoreChanged,
  store as appStore,
  type Cycle,
  type FixedCost,
  type Goal,
  type MonthReview,
  type PlanVersion,
  type Spend,
  type StoreArea,
} from '../../../core/store';
import { addDays, daysFrom, isoDay } from '../../../domain/cycle';
import { resolveCyclePlan } from '../../../domain/cycleAccounting';
import { fetchInsights, type InsightsReport } from '../../../domain/insights';
import type { PlanMath } from '../../../domain/plan';

export interface InsightsStore {
  spends(from: string, to: string): Promise<Spend[]>;
  currentCycle(): Promise<Cycle | null>;
  previousCycle(before?: string): Promise<Cycle | null>;
  goals(): Promise<Goal[]>;
  monthReview?(cycleId: number): Promise<MonthReview | null>;
}

export interface InsightsInputContext {
  monthlyIncome: number;
  goalsPerMonth: number;
  futureGoalsPerMonth?: number;
  goalSchedule?: { from: string; amount: number }[];
  spendBudget: number;
  ready?: boolean;
  /** Optional shared cycle resolver context so AtPreviousPace compares the prior complete cycle's own budget. */
  cycleContext?: {
    math: PlanMath;
    expectedIncome: number;
    history: PlanVersion[];
    fallbackPlan: PlanVersion | null;
    baseToPlan: number | null;
    baseMonthlyFixed: number | null;
    baseShortfall: number;
    costs: FixedCost[];
    today: Date;
  };
}

export interface InsightsMeta {
  startMonth: string;
  currentStart: string;
  currentEnd: string;
  hasPrevCycle: boolean;
  prevStart: string | null;
  prevEnd: string | null;
  previousCycleComplete: boolean;
  currentInProgress: boolean;
  comparableScope: 'spend_bucket';
  forecastRange: { from: string; to: string } | null;
}

export interface InsightsDeps {
  entitlement?: EntitlementSource;
  engine?: PayPlanEngine;
  store?: InsightsStore;
  subscribe?: (listener: (area: StoreArea) => void) => () => void;
  today?: () => Date;
}

/** Loads current & prior cycle spends and runs Go engine insights & forecast (M15). */
export function useInsights(
  planContext: InsightsInputContext,
  deps: InsightsDeps = {},
) {
  const ent = deps.entitlement ?? entitlement;
  const eng = deps.engine ?? appEngine;
  const repo = deps.store ?? appStore;
  const subscribe = deps.subscribe ?? onStoreChanged;
  const customToday = deps.today;

  const [tier, setTier] = useState<PlanTier | 'loading'>('loading');
  const [report, setReport] = useState<InsightsReport | null>(null);
  const [meta, setMeta] = useState<InsightsMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const loadSeqRef = useRef(0);

  const todayIso = useMemo(
    () => isoDay(customToday ? customToday() : new Date()),
    [customToday],
  );

  const contextReady = planContext.ready !== false;

  const load = useCallback(async () => {
    if (!contextReady) {
      return;
    }
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setFailed(false);
    try {
      const cycle = await repo.currentCycle();
      if (loadSeqRef.current !== seq) {
        return;
      }
      const start = cycle?.start ?? `${todayIso.slice(0, 7)}-01`;
      const end = cycle?.end ?? todayIso;
      const prevCycle = await repo.previousCycle(start);
      if (loadSeqRef.current !== seq) {
        return;
      }

      // Never invent a prior 30-day window when no previous cycle exists.
      const prevStart = prevCycle?.start ?? null;
      const prevEnd = prevCycle?.end ?? null;
      const [curSpends, prevSpends, goals] = await Promise.all([
        repo.spends(start, end),
        prevStart !== null && prevEnd !== null
          ? repo.spends(prevStart, prevEnd)
          : Promise.resolve([]),
        repo.goals(),
      ]);
      if (loadSeqRef.current !== seq) {
        return;
      }

      const prevDays =
        prevStart !== null && prevEnd !== null
          ? daysFrom(prevStart, prevEnd) + 1
          : 0;
      const previousCycleComplete =
        !!prevCycle &&
        !prevCycle.partial &&
        !prevCycle.waitingForRest &&
        prevEnd === addDays(start, -1) &&
        prevDays >= 28 &&
        !cycle?.partial;

      // When cycle resolver context is available, resolve previous cycle's own spend budget & goals allocation
      // so AtPreviousPace does not mix an exceptional current-cycle cap/bonus with previous-cycle spending.
      let previousSpendBudget: number | undefined;
      let previousGoalsPerMonth: number | undefined;
      const cc = planContext.cycleContext;
      if (
        previousCycleComplete &&
        prevCycle !== null &&
        cc !== undefined &&
        cc.fallbackPlan !== null
      ) {
        const readReview =
          repo.monthReview ??
          (repo === appStore ? appStore.monthReview : undefined);
        const beforePrev = await repo.previousCycle(prevCycle.scheduled);
        const beforeReview =
          beforePrev && readReview ? await readReview(beforePrev.id) : null;
        if (loadSeqRef.current !== seq) {
          return;
        }
        const prevResolved = await resolveCyclePlan({
          math: cc.math,
          cycle: prevCycle,
          history: cc.history,
          fallbackPlan: cc.fallbackPlan,
          upToDay: prevCycle.end,
          today: cc.today,
          expectedIncome: cc.expectedIncome,
          baseToPlan: cc.baseToPlan,
          baseMonthlyFixed: cc.baseMonthlyFixed,
          baseShortfall: cc.baseShortfall,
          costs: cc.costs,
          goals,
          carriedIn: beforeReview?.toNextSpendPaise ?? 0,
          simulateGoals: false,
        });
        if (loadSeqRef.current !== seq) {
          return;
        }
        if (prevResolved !== null) {
          previousSpendBudget = prevResolved.spendMonth;
          previousGoalsPerMonth = prevResolved.goalsPerMonth;
        }
      }

      const startMonth = start.slice(0, 7);
      const result = await fetchInsights(eng, {
        start: startMonth,
        monthlyIncome: planContext.monthlyIncome,
        goalsPerMonth: planContext.goalsPerMonth,
        futureGoalsPerMonth: planContext.futureGoalsPerMonth,
        goalSchedule: planContext.goalSchedule,
        previousSpendBudget,
        previousGoalsPerMonth,
        spendBudget: planContext.spendBudget,
        currentSpends: curSpends,
        previousSpends: prevSpends,
        previousCycleComplete,
        forecastMonths: 6,
        goals,
      });
      if (loadSeqRef.current !== seq) {
        return;
      }
      if (result === null) {
        setFailed(true);
      } else {
        setReport(result);
        setMeta({
          startMonth,
          currentStart: start,
          currentEnd: end,
          hasPrevCycle: prevCycle !== null,
          prevStart,
          prevEnd,
          previousCycleComplete,
          currentInProgress:
            (cycle !== null && todayIso < cycle.end) || Boolean(cycle?.partial),
          comparableScope: 'spend_bucket',
          forecastRange:
            result.forecast.length > 0
              ? {
                  from: result.forecast[0].month,
                  to: result.forecast[result.forecast.length - 1].month,
                }
              : null,
        });
      }
    } catch {
      if (loadSeqRef.current === seq) {
        setFailed(true);
      }
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [
    contextReady,
    repo,
    eng,
    todayIso,
    planContext.monthlyIncome,
    planContext.goalsPerMonth,
    planContext.futureGoalsPerMonth,
    planContext.goalSchedule,
    planContext.spendBudget,
    planContext.cycleContext,
  ]);

  useEffect(() => {
    if (!contextReady) {
      return;
    }
    let live = true;
    ent.tier().then(async t => {
      if (!live) {
        return;
      }
      setTier(t);
      if (t !== 'free') {
        await load();
      } else {
        setLoading(false);
      }
    });
    return () => {
      live = false;
    };
  }, [contextReady, ent, load]);

  useEffect(() => {
    if (!contextReady || tier === 'loading' || tier === 'free') {
      return;
    }
    const unsub = subscribe(area => {
      if (area === 'ledger' || area === 'plan' || area === 'inputs') {
        load().catch(() => {});
      }
    });
    return unsub;
  }, [contextReady, tier, subscribe, load]);

  return {
    tier,
    loading,
    failed,
    report,
    meta,
    reload: load,
  };
}
