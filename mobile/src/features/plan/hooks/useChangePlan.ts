import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  daysFrom,
  isoDay,
  monthAfter,
  payDateOfMonth,
  payDayOf,
} from '../../../domain/cycle';
import { readSplit, withMoves } from '../../../domain/planVersions';
import { INVEST_COUNTS, monthOf, type Replan } from '../../../domain/plan';
import { useHome } from './useHome';
import { usePlan, type GoalDate, type Rule } from './usePlan';

/** A rule the user picked to change to, as the rule screens hand it over. */
export interface PlanChoice {
  rule: Rule;
  name: string;
  splitJson: string;
}

/** When a change starts (FR-45): right now, or from a month's pay date. */
export type When = { kind: 'now' } | { kind: 'month'; month: string };

/** Before → after for one change; every amount comes from the engine (FR-47). */
export interface ChangePreview {
  /** Now: Spend left this month. A month: Spend for that month. */
  spendBefore: number;
  spendAfter: number;
  dailyBefore: number;
  dailyAfter: number;
  /** Now only: what each kind gains or loses for the rest of this month. */
  moves: Replan['moves'] | null;
  /** Now only: how far this month's spends already go past the new limit. */
  overLimit: number;
  goalsBefore: GoalDate[];
  goalsAfter: GoalDate[];
  /** The day the new plan starts ("YYYY-MM-DD"). */
  startsOn: string;
}

export type ApplyResult =
  | { kind: 'saved' }
  | { kind: 'alreadyChangedToday'; nextAllowedOn: string }
  | { kind: 'failed' };

export interface ChangePlanState {
  loading: boolean;
  /** The rule in force now, which the change replaces. */
  from: Rule | null;
  failed: boolean;
  /**
   * A change right now moves shares for the rest of the month, so it needs a
   * share rule on both sides and a month that is still running.
   */
  nowAllowed: boolean;
  /** The next 12 months a change can start in, "YYYY-MM", soonest first. */
  months: string[];
  when: When;
  setWhen(when: When): void;
  preview: ChangePreview | null;
  /** A change already saved for later, which this one replaces (FR-49). */
  replaces: string | null;
  apply(): Promise<ApplyResult>;
}

/** How many months ahead a change may be scheduled (FR-46). */
export const MONTHS_AHEAD = 12;

/** Change the plan, now or from a later month, with before → after (FR-45–FR-48). */
export function useChangePlan(choice: PlanChoice): ChangePlanState {
  const plan = usePlan();
  const home = useHome();
  const { math, base, goals, today, incomes, scheduled, current } = plan;
  const payDay = payDayOf(incomes);
  const day = isoDay(today);
  const thisMonth = monthOf(today);
  const nowAllowed =
    !home.loading &&
    home.salary !== 'late' &&
    home.rule !== null &&
    home.rule.id !== 'zero' &&
    choice.rule.id !== 'zero';
  // The first month a change can start in: the one after this pay month
  // (after the late salary's month, while that month is still running).
  const firstMonth =
    home.nextPayDay === null
      ? monthAfter(day, 1)
      : monthAfter(home.nextPayDay, home.salary === 'late' ? 1 : 0);
  const months = useMemo(
    () =>
      Array.from({ length: MONTHS_AHEAD }, (_, i) =>
        monthAfter(`${firstMonth}-01`, i),
      ),
    [firstMonth],
  );
  const [picked, setWhen] = useState<When | null>(null);
  const when = useMemo<When>(
    () =>
      picked ??
      (nowAllowed ? { kind: 'now' } : { kind: 'month', month: months[0] }),
    [picked, nowAllowed, months],
  );
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [failed, setFailed] = useState(false);
  const whenKey = when.kind === 'now' ? 'now' : when.month;

  useEffect(() => {
    if (home.loading) {
      return;
    }
    if (base === null || home.rule === null) {
      setPreview(null);
      setFailed(true);
      return;
    }
    let live = true;
    setPreview(null);
    setFailed(false);
    const old = home.rule;
    const fail = () => live && setFailed(true);
    /** Spend a month and money a month to goals, for a saved split. */
    const totals = async (rule: Rule, splitJson: string) => {
      const split = readSplit(splitJson);
      if (split === null) {
        return null;
      }
      if (split.kind === 'rule') {
        const r = await math.summary(base.toPlan, rule, goals, today);
        return r.ok
          ? { spend: r.value.totals.spend, toGoals: r.value.goalsPerMonth }
          : null;
      }
      const r = await math.zeroBased(split.amount, split.jobs);
      if (!r.complete) {
        return null;
      }
      const toGoals = await math.sum([
        r.totals.save,
        INVEST_COUNTS ? r.totals.invest : 0,
      ]);
      return toGoals === null ? null : { spend: r.totals.spend, toGoals };
    };
    const oldSplit = current?.splitJson ?? JSON.stringify(old);
    (async () => {
      const [before, after] = await Promise.all([
        totals(old, oldSplit),
        totals(choice.rule, choice.splitJson),
      ]);
      if (before === null || after === null) {
        return fail();
      }
      const month0Segs = home.goalSchedule?.schedule ?? null;
      const hasMonth0Schedule = month0Segs !== null && month0Segs.length > 0;
      const hasCustomMonth0 =
        hasMonth0Schedule &&
        (home.accounting?.mode === 'funded' ||
          month0Segs[0].amount !== before.toGoals);
      const beforeSchedule = hasCustomMonth0
        ? month0Segs
        : [{ from: thisMonth, amount: before.toGoals }];
      const goalsBefore = await math.simulateGoals(
        thisMonth,
        beforeSchedule,
        goals,
      );
      if (goalsBefore === null) {
        return fail();
      }
      const month0Before = hasCustomMonth0
        ? beforeSchedule[0].amount
        : before.toGoals;
      if (whenKey === 'now') {
        const r = await math.replan({
          toPlan: base.toPlan,
          old,
          new: choice.rule,
          daysLeft: home.daysLeft,
          daysInCycle: home.daysInCycle,
          spendLeft: home.spendLeft,
        });
        if (r === null) {
          return fail();
        }
        const thisMonthToGoals = await math.sum([
          month0Before,
          r.moves.save,
          INVEST_COUNTS ? r.moves.invest : 0,
        ]);
        if (thisMonthToGoals === null) {
          return fail();
        }
        const clampedMonth0 = thisMonthToGoals < 0 ? 0 : thisMonthToGoals;
        const goalsAfter = await math.simulateGoals(
          thisMonth,
          [
            { from: thisMonth, amount: clampedMonth0 },
            { from: monthAfter(day, 1), amount: after.toGoals },
          ],
          goals,
        );
        if (goalsAfter === null) {
          return fail();
        }
        if (live) {
          setPreview({
            spendBefore: home.spendLeft,
            spendAfter: r.spendLeftAfter,
            dailyBefore: r.dailyBefore,
            dailyAfter: r.dailyAfter,
            moves: r.moves,
            overLimit: r.overLimit,
            goalsBefore,
            goalsAfter,
            startsOn: day,
          });
        }
        return;
      }
      const startsOn = payDateOfMonth(`${whenKey}-01`, payDay);
      const nextPay = payDateOfMonth(`${monthAfter(startsOn, 1)}-01`, payDay);
      const days = daysFrom(startsOn, addDays(nextPay, -1)) + 1;
      const nextMonthIso = monthAfter(day, 1);
      const futureSchedule = hasCustomMonth0
        ? [
            { from: thisMonth, amount: month0Before },
            ...(whenKey > nextMonthIso
              ? [{ from: nextMonthIso, amount: before.toGoals }]
              : []),
            { from: whenKey, amount: after.toGoals },
          ]
        : [
            { from: thisMonth, amount: before.toGoals },
            { from: whenKey, amount: after.toGoals },
          ];
      const [pb, pa, goalsAfter] = await Promise.all([
        math.periodsOver(before.spend, days),
        math.periodsOver(after.spend, days),
        math.simulateGoals(thisMonth, futureSchedule, goals),
      ]);
      if (pb === null || pa === null || goalsAfter === null) {
        return fail();
      }
      if (live) {
        setPreview({
          spendBefore: before.spend,
          spendAfter: after.spend,
          dailyBefore: pb.day,
          dailyAfter: pa.day,
          moves: null,
          overLimit: 0,
          goalsBefore,
          goalsAfter,
          startsOn,
        });
      }
    })();
    return () => {
      live = false;
    };
  }, [
    whenKey,
    home.loading,
    home.rule,
    home.daysLeft,
    home.daysInCycle,
    home.spendLeft,
    home.goalSchedule,
    home.accounting,
    current,
    base,
    goals,
    math,
    today,
    day,
    thisMonth,
    payDay,
    choice.rule,
    choice.splitJson,
  ]);

  const { change } = plan;
  const apply = useCallback(async (): Promise<ApplyResult> => {
    if (preview === null) {
      return { kind: 'failed' };
    }
    const r =
      when.kind === 'now' && preview.moves !== null
        ? await change(
            withMoves(choice.splitJson, preview.moves),
            choice.rule,
            {
              kind: 'now',
            },
          )
        : await change(choice.splitJson, choice.rule, {
            kind: 'from',
            day: preview.startsOn,
            nextMonth: when.kind === 'month' && when.month === months[0],
          });
    if (r === null) {
      return { kind: 'failed' };
    }
    if ('alreadyChangedToday' in r) {
      return {
        kind: 'alreadyChangedToday',
        nextAllowedOn: r.alreadyChangedToday.nextAllowedOn,
      };
    }
    return { kind: 'saved' };
  }, [preview, when, change, choice, months]);

  return {
    loading: home.loading,
    from: home.rule,
    failed: failed || home.failed,
    nowAllowed,
    months,
    when,
    setWhen,
    preview,
    replaces: scheduled?.effectiveFrom ?? null,
    apply,
  };
}
