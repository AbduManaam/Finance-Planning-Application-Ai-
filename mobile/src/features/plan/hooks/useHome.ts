import { useCallback, useEffect, useState } from 'react';
import type { Spend } from '../../../core/store';

export type { Spend } from '../../../core/store';
import {
  isoDate,
  usePlan,
  type Afford,
  type Allocation,
  type GoalDate,
  type Kind,
  type Rule,
} from './usePlan';

/** What the Add spend sheet sends (FR-25). Money is integer paise. */
export interface NewSpend {
  amount: number;
  bucket: { name: string; kind: Kind };
  category: string | null;
  note: string | null;
}

export interface HomeState {
  loading: boolean;
  /** The engine refused the saved plan: shown, never hidden. */
  failed: boolean;
  /** The saved rule; a zero-based plan has id "zero" and no shares. */
  rule: Rule | null;
  buckets: Allocation[];
  spendMonth: number;
  spendLeft: number;
  daily: number;
  daysLeft: number;
  goalDates: GoalDate[];
  goalsPerMonth: number;
  /** This cycle's saved spends, newest first. */
  spends: Spend[];
  /** What a spend would do, before it is added. */
  check(price: number): Promise<Afford | null>;
  /**
   * Saves a spend; Spend left and today's amount are worked out again by the
   * engine from every saved spend. False when it could not be saved.
   */
  add(spend: NewSpend): Promise<boolean>;
  remove(id: number): Promise<void>;
}

type Saved =
  | { kind: 'rule'; rule: Rule }
  | { kind: 'zero'; amount: number; jobs: Allocation[] };

/** The saved split, as written by the rule screens (shares or named jobs). */
function readSaved(splitJson: string): Saved | null {
  try {
    const v = JSON.parse(splitJson) as {
      id?: string;
      amount?: number;
      jobs?: Allocation[];
    };
    if (v.id === 'zero') {
      return Array.isArray(v.jobs) && Number.isSafeInteger(v.amount)
        ? { kind: 'zero', amount: v.amount as number, jobs: v.jobs }
        : null;
    }
    return typeof v.id === 'string'
      ? { kind: 'rule', rule: v as unknown as Rule }
      : null;
  } catch {
    return null;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Days left in the plan's first cycle: it starts on the day the plan was
 * chosen and runs for that month's length, until pay-day cycles land (M5).
 */
export function daysLeftInCycle(
  effectiveFrom: string,
  days: number,
  today: Date,
): number {
  const [y, m, d] = effectiveFrom.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const elapsed = Math.round((now.getTime() - start.getTime()) / DAY_MS);
  return Math.max(1, days - Math.max(0, elapsed));
}

/** Home after a plan is chosen: every amount comes from the engine. */
export function useHome(): HomeState {
  const plan = usePlan();
  const [state, setState] = useState<
    Omit<HomeState, 'check' | 'add' | 'remove'>
  >({
    loading: true,
    failed: false,
    rule: null,
    buckets: [],
    spendMonth: 0,
    spendLeft: 0,
    daily: 0,
    daysLeft: plan.days,
    goalDates: [],
    goalsPerMonth: 0,
    spends: [],
  });
  /** Bumped after a spend is saved or removed, to read the spends again. */
  const [version, setVersion] = useState(0);
  const { math, store, today, days, goals, base, current, loading } = plan;

  useEffect(() => {
    if (loading) {
      return;
    }
    let live = true;
    const fail = () =>
      live && setState(s => ({ ...s, loading: false, failed: true }));
    const saved = current ? readSaved(current.splitJson) : null;
    if (current === null || saved === null || base === null) {
      fail();
      return;
    }
    const daysLeft = daysLeftInCycle(current.effectiveFrom, days, today);
    (async () => {
      let buckets: Allocation[];
      let spendMonth: number;
      let goalDates: GoalDate[] = [];
      let goalsPerMonth = 0;
      let rule: Rule;
      if (saved.kind === 'rule') {
        const r = await math.summary(base.toPlan, saved.rule, goals, today);
        if (!r.ok) {
          return fail();
        }
        rule = saved.rule;
        buckets = r.value.buckets;
        spendMonth = r.value.totals.spend;
        goalDates = r.value.goals;
        goalsPerMonth = r.value.goalsPerMonth;
      } else {
        const r = await math.zeroBased(saved.amount, saved.jobs);
        if (!r.complete) {
          return fail();
        }
        rule = { id: 'zero' };
        buckets = saved.jobs;
        spendMonth = r.totals.spend;
      }
      let spends: Spend[];
      try {
        spends = await store.spends(current.effectiveFrom, isoDate(today));
      } catch {
        return fail();
      }
      const status = await math.spendStatus(
        spendMonth,
        spends
          .filter(sp => sp.bucketKind === 'spend')
          .map(sp => sp.amountPaise),
        daysLeft,
      );
      if (status === null) {
        return fail();
      }
      if (live) {
        setState({
          loading: false,
          failed: false,
          rule,
          buckets,
          spendMonth,
          spendLeft: status.spendLeft,
          daily: status.daily,
          daysLeft,
          goalDates,
          goalsPerMonth,
          spends,
        });
      }
    })();
    return () => {
      live = false;
    };
  }, [loading, current, base, goals, math, store, today, days, version]);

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
          spentOn: isoDate(today),
          source: 'manual',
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

  return { ...state, check, add, remove };
}
