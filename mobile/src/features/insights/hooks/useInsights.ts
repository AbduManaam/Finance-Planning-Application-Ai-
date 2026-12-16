import { useCallback, useEffect, useMemo, useState } from 'react';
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
  type Goal,
  type Spend,
  type StoreArea,
} from '../../../core/store';
import { addDays, isoDay } from '../../../domain/cycle';
import { fetchInsights, type InsightsReport } from '../../../domain/insights';

export interface InsightsStore {
  spends(from: string, to: string): Promise<Spend[]>;
  currentCycle(): Promise<Cycle | null>;
  previousCycle(before?: string): Promise<Cycle | null>;
  goals(): Promise<Goal[]>;
}

export interface InsightsInputContext {
  monthlyIncome: number;
  goalsPerMonth: number;
  spendBudget: number;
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
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const todayIso = useMemo(
    () => isoDay(customToday ? customToday() : new Date()),
    [customToday],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const cycle = await repo.currentCycle();
      const start = cycle?.start ?? `${todayIso.slice(0, 7)}-01`;
      const end = cycle?.end ?? todayIso;
      const prevCycle = await repo.previousCycle(start);
      const prevEnd = prevCycle?.end ?? addDays(start, -1);
      const prevStart = prevCycle?.start ?? addDays(prevEnd, -30);

      const [curSpends, prevSpends, goals] = await Promise.all([
        repo.spends(start, end),
        repo.spends(prevStart, prevEnd),
        repo.goals(),
      ]);
      const result = await fetchInsights(eng, {
        start: start.slice(0, 7),
        monthlyIncome: planContext.monthlyIncome,
        goalsPerMonth: planContext.goalsPerMonth,
        spendBudget: planContext.spendBudget,
        currentSpends: curSpends,
        previousSpends: prevSpends,
        previousCycleComplete:
          !!prevCycle &&
          !prevCycle.partial &&
          prevEnd === addDays(start, -1) &&
          !cycle?.partial,
        forecastMonths: 6,
        goals,
      });
      if (result === null) {
        setFailed(true);
      } else {
        setReport(result);
      }
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [
    repo,
    eng,
    todayIso,
    planContext.monthlyIncome,
    planContext.goalsPerMonth,
    planContext.spendBudget,
  ]);

  useEffect(() => {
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
  }, [ent, load]);

  useEffect(() => {
    if (tier === 'loading' || tier === 'free') {
      return;
    }
    const unsub = subscribe(area => {
      if (area === 'ledger' || area === 'plan' || area === 'inputs') {
        load().catch(() => {});
      }
    });
    return unsub;
  }, [tier, subscribe, load]);

  return {
    tier,
    loading,
    failed,
    report,
    reload: load,
  };
}
