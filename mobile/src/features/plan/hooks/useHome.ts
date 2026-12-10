import { useCallback, useEffect, useState } from 'react';
import type { Cycle, Spend } from '../../../core/store';
import {
  EARLY_SALARY_DAYS,
  addDays,
  daysFrom,
  isoDay,
  latestPayDate,
  payDateOfMonth,
  payDayOf,
} from '../../../domain/cycle';

export type { Spend } from '../../../core/store';
import {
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
  /** Starts the next month from today, once the salary is in (FR-37). */
  startMonth(): Promise<boolean>;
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

/** Home after a plan is chosen: every amount comes from the engine. */
export function useHome(): HomeState {
  const plan = usePlan();
  const [state, setState] = useState<
    Omit<HomeState, 'check' | 'add' | 'remove' | 'startMonth'>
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
    cycle: null,
    nextPayDay: null,
    salary: 'none',
  });
  /** Bumped after a spend is saved or removed, to read the spends again. */
  const [version, setVersion] = useState(0);
  const { math, store, today, goals, base, current, loading, incomes } = plan;
  const payDay = payDayOf(incomes);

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
    const day = isoDay(today);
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
      // The month running now; the first one starts when the plan does
      // (part-way through a pay month, its amount shared by the days left).
      let cycle: Cycle | null;
      let spends: Spend[];
      try {
        cycle = await store.currentCycle();
        if (cycle === null) {
          const scheduled = latestPayDate(day, payDay);
          const start =
            current.effectiveFrom > scheduled
              ? current.effectiveFrom
              : scheduled;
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
        spends = await store.spends(cycle.start, day);
      } catch {
        return fail();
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
      if (cycle.partial) {
        const share = await math.firstCycleBudget(
          spendMonth,
          daysFrom(cycle.start, cycle.end) + 1,
          daysFrom(cycle.scheduled, cycle.end) + 1,
        );
        if (share === null) {
          return fail();
        }
        spendMonth = share;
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
          cycle,
          nextPayDay,
          salary,
        });
      }
    })();
    return () => {
      live = false;
    };
  }, [loading, current, base, goals, math, store, today, payDay, version]);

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
          spentOn: isoDay(today),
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

  const startMonth = useCallback(async () => {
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
      await store.startCycle({ ...built, partial: false });
    } catch {
      return false;
    }
    setVersion(v => v + 1);
    return true;
  }, [math, store, today, payDay, state.nextPayDay]);

  return { ...state, check, add, remove, startMonth };
}
