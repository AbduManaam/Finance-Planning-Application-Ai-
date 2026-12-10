/**
 * Answers to routed questions (L1, docs/app-spec.md §7.6): one handler per
 * intent family, every amount from the engine (FR-55, FR-57). Screens turn
 * an Answer into words with the i18n templates.
 */
import type { FixedCost, Goal, Spend } from '../../core/store';
import { daysFrom, monthAfter, payDateIn } from '../cycle';
import type { GoalDate, PlanMath, Verdict } from '../plan';
import type { Intent, Question } from './router';

/** How many months the "save for it" option spreads a purchase over. */
export const FUND_MONTHS = 3;

/** Where a goal date moves when money for goals changes. */
export interface GoalShift {
  name: string;
  /** "YYYY-MM"; empty when the goal can't be reached. */
  before: string;
  after: string;
}

export type Answer =
  | {
      kind: 'afford';
      price: number;
      verdict: Verdict;
      dailyBefore: number;
      dailyAfter: number;
      spendLeftAfter: number;
      /** Safe for the next week after it (or the days left, when fewer). */
      weekAfter: { amount: number; days: number } | null;
      /** "Not now": save for it out of goal money instead (FR-54). */
      fund: {
        perMonth: number;
        months: number;
        /** Goals whose date moves, in priority order. */
        shifts: GoalShift[];
      } | null;
    }
  | { kind: 'today'; daily: number; daysLeft: number }
  | { kind: 'week'; amount: number; days: number }
  | { kind: 'monthToDate'; spent: number; plan: number; percent: number }
  | { kind: 'spendLeft'; spendLeft: number; daysLeft: number }
  | {
      kind: 'goalDate';
      name: string;
      readyBy: string;
      reached: boolean;
      reachable: boolean;
      perMonth: number;
    }
  | {
      kind: 'goalLeft';
      name: string;
      left: number;
      readyBy: string;
      reachable: boolean;
      /** Months from now to the ready month, at today's pace. */
      months: number;
    }
  | { kind: 'noGoal' }
  | { kind: 'bill'; name: string; due: string; amount: number; days: number }
  | { kind: 'noBill' }
  | { kind: 'payday'; date: string; days: number }
  | { kind: 'refuse' }
  | { kind: 'unknown' }
  /** A question the router knows but this version does not answer yet. */
  | { kind: 'notYet' }
  /** The engine refused the numbers: said plainly, never guessed. */
  | { kind: 'failed' };

/** What the answers read: Home's figures, worked out by the engine. */
export interface AskContext {
  math: PlanMath;
  /** "YYYY-MM-DD". */
  today: string;
  spendMonth: number;
  spendLeft: number;
  daily: number;
  daysLeft: number;
  spends: Spend[];
  goals: Goal[];
  goalDates: GoalDate[];
  goalsPerMonth: number;
  /** "YYYY-MM-DD" the next month starts. */
  nextPayDay: string | null;
  fixedCosts: FixedCost[];
}

export async function answer(q: Question, c: AskContext): Promise<Answer> {
  const handler = handlers[q.intent];
  if (handler === undefined) {
    return { kind: 'notYet' };
  }
  return (await handler(q, c)) ?? { kind: 'failed' };
}

type Handler = (q: Question, c: AskContext) => Promise<Answer | null>;

/** One handler per answered intent (router.ts ANSWERED). */
const handlers: Partial<Record<Intent, Handler>> = {
  'afford.today': afford,
  'afford.one_off': afford,
  'limit.today': async (_q, c) => ({
    kind: 'today',
    daily: c.daily,
    daysLeft: c.daysLeft,
  }),
  'limit.week': async (_q, c) => {
    const week = await weekFrom(c, c.spendLeft);
    return week === null ? null : { kind: 'week', ...week };
  },
  'review.month_to_date': async (_q, c) => {
    const spent = await c.math.sum(
      c.spends.filter(s => s.bucketKind === 'spend').map(s => s.amountPaise),
    );
    if (spent === null) {
      return null;
    }
    const percent = await c.math.percentOf(spent, c.spendMonth);
    return percent === null
      ? null
      : { kind: 'monthToDate', spent, plan: c.spendMonth, percent };
  },
  'bucket.left': async (_q, c) => ({
    kind: 'spendLeft',
    spendLeft: c.spendLeft,
    daysLeft: c.daysLeft,
  }),
  'goal.ready_date': async (q, c) => {
    const g = goalAsked(q, c);
    if (g === null) {
      return { kind: 'noGoal' };
    }
    return {
      kind: 'goalDate',
      name: g.goal.name,
      readyBy: g.date.readyBy,
      reached: g.date.alreadyReached,
      reachable: g.date.reachable,
      perMonth: c.goalsPerMonth,
    };
  },
  'goal.remaining': async (q, c) => {
    const g = goalAsked(q, c);
    if (g === null) {
      return { kind: 'noGoal' };
    }
    const left = await c.math.sum([g.goal.targetPaise, -g.goal.savedPaise]);
    if (left === null) {
      return null;
    }
    return {
      kind: 'goalLeft',
      name: g.goal.name,
      left: left > 0 ? left : 0,
      readyBy: g.date.readyBy,
      reachable: g.date.reachable,
      months: g.date.reachable ? monthsUntil(c.today, g.date.readyBy) : 0,
    };
  },
  'bill.next_due': async (_q, c) => {
    const next = nextBill(c.today, c.fixedCosts);
    return next === null
      ? { kind: 'noBill' }
      : {
          kind: 'bill',
          name: next.cost.name,
          due: next.due,
          amount: next.cost.amountPaise,
          days: daysFrom(c.today, next.due),
        };
  },
  'cycle.payday': async (_q, c) =>
    c.nextPayDay === null
      ? null
      : {
          kind: 'payday',
          date: c.nextPayDay,
          days: daysFrom(c.today, c.nextPayDay),
        },
  'refuse.advice': async () => ({ kind: 'refuse' }),
  unknown: async () => ({ kind: 'unknown' }),
};

/** "Can I afford ₹X?" (FR-54): one template for every afford question. */
async function afford(q: Question, c: AskContext): Promise<Answer | null> {
  const price = q.amount;
  if (price === undefined) {
    return { kind: 'unknown' };
  }
  const r = await c.math.afford(price, c.spendLeft, c.daysLeft);
  if (r === null) {
    return null;
  }
  const week =
    r.spendLeftAfter > 0 ? await weekFrom(c, r.spendLeftAfter) : null;
  let fund: Extract<Answer, { kind: 'afford' }>['fund'] = null;
  if (r.verdict === 'not_now' && c.nextPayDay !== null) {
    // Save for it from next month, out of what goals get (the phone fund).
    const start = monthAfter(c.nextPayDay, 0);
    const f = await c.math.fundPurchase(
      price,
      FUND_MONTHS,
      c.goalsPerMonth,
      start,
    );
    if (f !== null) {
      fund = { perMonth: f.perMonth, months: FUND_MONTHS, shifts: [] };
      const open = c.goals.filter(g => g.savedPaise < g.targetPaise);
      if (open.length > 0) {
        const now = monthAfter(c.today, 0);
        const schedule =
          f.schedule[0].from === now
            ? f.schedule
            : [{ from: now, amount: c.goalsPerMonth }, ...f.schedule];
        const after = await c.math.simulateGoals(now, schedule, c.goals);
        if (after === null) {
          return null;
        }
        fund.shifts = c.goalDates.flatMap((d, k) =>
          after[k] !== undefined && after[k].readyBy !== d.readyBy
            ? [
                {
                  name: c.goals[k].name,
                  before: d.readyBy,
                  after: after[k].readyBy,
                },
              ]
            : [],
        );
      }
    }
  }
  return {
    kind: 'afford',
    price,
    verdict: r.verdict,
    dailyBefore: r.dailyBefore,
    dailyAfter: r.dailyAfter,
    spendLeftAfter: r.spendLeftAfter,
    weekAfter: week,
    fund,
  };
}

/** Safe for the next 7 days, or for the days left when fewer. */
async function weekFrom(
  c: AskContext,
  spendLeft: number,
): Promise<{ amount: number; days: number } | null> {
  if (c.daysLeft < 7) {
    return { amount: spendLeft, days: c.daysLeft };
  }
  const p = await c.math.periodsOver(spendLeft, c.daysLeft);
  return p === null ? null : { amount: p.week, days: 7 };
}

/** The goal named, else the first one not reached yet (priority order). */
function goalAsked(
  q: Question,
  c: AskContext,
): { goal: Goal; date: GoalDate } | null {
  const i =
    q.goal !== undefined
      ? c.goals.findIndex(g => g.name === q.goal)
      : c.goalDates.findIndex(d => !d.alreadyReached);
  const index = i >= 0 ? i : 0;
  const goal = c.goals[index];
  const date = c.goalDates[index];
  return goal !== undefined && date !== undefined ? { goal, date } : null;
}

function monthsUntil(today: string, month: string): number {
  const [y, m] = today.split('-').map(Number);
  const [ty, tm] = month.split('-').map(Number);
  return Math.max(0, (ty - y) * 12 + (tm - m));
}

/** The fixed cost due next, on or after today (its due day each month). */
export function nextBill(
  today: string,
  costs: readonly FixedCost[],
): { cost: FixedCost; due: string } | null {
  const [y, m] = today.split('-').map(Number);
  const todayEpoch = daysFrom('1970-01-01', today);
  let best: { cost: FixedCost; due: string } | null = null;
  for (const cost of costs) {
    if (cost.endsOnEpochDay !== null && cost.endsOnEpochDay < todayEpoch) {
      continue;
    }
    let due = payDateIn(y, m, cost.dueDay);
    if (due < today) {
      const [ny, nm] = monthAfter(today, 1).split('-').map(Number);
      due = payDateIn(ny, nm, cost.dueDay);
    }
    if (
      best === null ||
      due < best.due ||
      (due === best.due && cost.name < best.cost.name)
    ) {
      best = { cost, due };
    }
  }
  return best;
}
