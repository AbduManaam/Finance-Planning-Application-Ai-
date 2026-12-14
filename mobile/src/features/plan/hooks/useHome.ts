import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Cycle, PaymentMethod, Spend } from '../../../core/store';
import {
  EARLY_SALARY_DAYS,
  addDays,
  daysFrom,
  isoDay,
  latestPayDate,
  payDateOfMonth,
  payDayOf,
} from '../../../domain/cycle';
import { monthSpend, monthVersions } from '../../../domain/monthBudget';
import { readSplit } from '../../../domain/planVersions';

export type { PaymentMethod, Spend } from '../../../core/store';
import {
  usePlan,
  type Afford,
  type Allocation,
  type GoalDate,
  type Kind,
  type Rule,
} from './usePlan';

/** What the Add spend sheet sends (FR-25, FR-26). Money is integer paise. */
export interface NewSpend {
  amount: number;
  bucket: { name: string; kind: Kind };
  category: string | null;
  note: string | null;
  paymentMethod?: PaymentMethod | null;
}

export interface CashWallet {
  total: number;
  spent: number;
  left: number;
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
  /** Days in the whole pay month, from its pay date (a change right now). */
  daysInCycle: number;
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
  /** Reads the spends again, after they changed elsewhere (bank SMS answers). */
  reload(): void;
}

/** Home after a plan is chosen: every amount comes from the engine. */
export function useHome(): HomeState {
  const plan = usePlan();
  const [state, setState] = useState<
    Omit<HomeState, 'check' | 'add' | 'remove' | 'startMonth' | 'reload'>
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
    goalDates: [],
    goalsPerMonth: 0,
    spends: [],
    cycle: null,
    nextPayDay: null,
    salary: 'none',
    reviewDue: null,
  });
  /** Bumped after a spend is saved or removed, to read the spends again. */
  const [version, setVersion] = useState(0);
  const {
    math,
    store,
    today,
    goals,
    base,
    current,
    loading,
    incomes,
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
    if (current === null || base === null) {
      fail();
      return;
    }
    const day = isoDay(today);
    (async () => {
      // The month running now; the first one starts when the plan does
      // (part-way through a pay month, its amount shared by the days left).
      let cycle: Cycle | null;
      let spends: Spend[];
      let wallet: { deposits: number[]; cashSpends: number[] };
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
        [spends, wallet] = await Promise.all([
          store.spends(cycle.start, day),
          store.cashWallet
            ? store.cashWallet()
            : Promise.resolve({ deposits: [], cashSpends: [] }),
        ]);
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
      let buckets: Allocation[];
      let spendMonth = 0;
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
      if (monthBase.id !== inForce.id) {
        // Spend starts from the month's own plan (a share rule: a change
        // right now needs one); each change since moved part of it.
        const r =
          baseSplit.kind === 'rule'
            ? await math.summary(base.toPlan, baseSplit.rule, [], today)
            : null;
        if (r === null || !r.ok) {
          return fail();
        }
        spendMonth = r.value.totals.spend;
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
      const budget = await monthSpend(
        math,
        cycle,
        spendMonth,
        changes,
        carriedIn,
      );
      if (budget === null) {
        return fail();
      }
      spendMonth = budget;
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
        setState({
          loading: false,
          failed: false,
          rule,
          buckets,
          spendMonth,
          spent: status.spent,
          spendLeft: status.spendLeft,
          daily: status.daily,
          daysLeft,
          cashWallet,
          daysInCycle: daysFrom(cycle.scheduled, cycle.end) + 1,
          goalDates,
          goalsPerMonth,
          spends,
          cycle,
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
    goals,
    math,
    store,
    today,
    payDay,
    version,
  ]);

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
          paymentMethod: spend.paymentMethod ?? null,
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

  const reload = useCallback(() => setVersion(v => v + 1), []);

  // One object per change of figures, so listeners (alerts) run only then.
  return useMemo(
    () => ({ ...state, check, add, remove, startMonth, reload }),
    [state, check, add, remove, startMonth, reload],
  );
}
