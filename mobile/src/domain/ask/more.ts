/**
 * Handlers for the founder's questions 3–5, 8, 10, 12–14, 17–19, 21, 23–30
 * (docs/ask-question-templates.md). Like answer.ts, every amount comes from
 * the engine; JavaScript only picks, compares and counts days.
 */
import type { FixedCost, Goal, Spend } from '../../core/store';
import { addDays, daysFrom, monthAfter, payDateIn } from '../cycle';
import type { GoalDate, Rule } from '../plan';
import type { Answer, AskContext, GoalShift } from './answer';
import type { Intent, Question } from './router';

type Handler = (q: Question, c: AskContext) => Promise<Answer | null>;

const neg = (amounts: number[]) => amounts.map(a => -a);
const total = (c: AskContext, amounts: number[]) =>
  amounts.length === 0 ? Promise.resolve(0) : c.math.sum(amounts);

/** Goals whose ready month differs between two simulations. */
export function shifts(
  goals: Goal[],
  before: GoalDate[],
  after: GoalDate[],
): GoalShift[] {
  return before.flatMap((d, k) =>
    after[k] !== undefined && after[k].readyBy !== d.readyBy
      ? [{ name: goals[k].name, before: d.readyBy, after: after[k].readyBy }]
      : [],
  );
}

/** The goal named, else the first not reached; with its index. */
function goalOf(q: Question, c: AskContext): number {
  if (q.goal !== undefined) {
    return c.goals.findIndex(g => g.name === q.goal);
  }
  return c.goals.findIndex(g => g.savedPaise < g.targetPaise);
}

/** 3. "₹500 a day extra till month-end": the days left, added up by the engine. */
const recurring: Handler = async (q, c) => {
  if (q.amount === undefined) {
    return { kind: 'unknown' };
  }
  const days = c.daysLeft;
  const sum = await c.math.sum(Array.from({ length: days }, () => q.amount!));
  if (sum === null) {
    return null;
  }
  const r = await c.math.afford(sum, c.spendLeft, days, c.floor);
  return r === null
    ? null
    : {
        kind: 'recurring',
        perDay: q.amount,
        days,
        total: sum,
        verdict: r.verdict,
        dailyBefore: r.dailyBefore,
        dailyAfter: r.dailyAfter,
      };
};

/** The month's plan with a different amount to plan or rule, before → after. */
async function replanMonth(
  c: AskContext,
  toPlan: number,
  rule: Rule,
): Promise<
  | {
      spendBefore: number;
      spendAfter: number;
      dailyBefore: number;
      dailyAfter: number;
      shifts: GoalShift[];
    }
  | 'tooBig'
  | null
> {
  if (c.rule === null) {
    return null;
  }
  if (toPlan <= 0) {
    return 'tooBig';
  }
  const [before, after] = await Promise.all([
    c.math.summary(c.toPlan, c.rule, c.goals, c.now),
    c.math.summary(toPlan, rule, c.goals, c.now),
  ]);
  if (!before.ok || !after.ok) {
    return null;
  }
  return {
    spendBefore: before.value.totals.spend,
    spendAfter: after.value.totals.spend,
    dailyBefore: before.value.spend.day,
    dailyAfter: after.value.spend.day,
    shifts: shifts(c.goals, before.value.goals, after.value.goals),
  };
}

/** 4. A new EMI from next month: a new fixed cost, the plan split again. */
const newEmi: Handler = async (q, c) => {
  if (q.amount === undefined) {
    return { kind: 'unknown' };
  }
  if (c.rule === null) {
    return { kind: 'zeroPlan' };
  }
  const toPlan = await c.math.sum([c.toPlan, -q.amount]);
  if (toPlan === null) {
    return null;
  }
  const r = await replanMonth(c, toPlan, c.rule);
  if (r === 'tooBig') {
    return { kind: 'fixedTooBig' };
  }
  return r === null ? null : { kind: 'newEmi', amount: q.amount, ...r };
};

/** 5. Paying into a goal today, out of Spend left. */
const goalTopUp: Handler = async (q, c) => {
  const i = goalOf(q, c);
  if (q.amount === undefined) {
    return { kind: 'unknown' };
  }
  if (i < 0) {
    return { kind: 'noGoal' };
  }
  const goal = c.goals[i];
  const [r, saved] = await Promise.all([
    c.math.afford(q.amount, c.spendLeft, c.daysLeft, c.floor),
    c.math.sum([goal.savedPaise, q.amount]),
  ]);
  if (r === null || saved === null) {
    return null;
  }
  const now = monthAfter(c.today, 0);
  const goals = c.goals.map((g, k) =>
    k === i ? { ...g, savedPaise: Math.min(saved, g.targetPaise) } : g,
  );
  const month0Varying =
    c.goalSchedule &&
    c.goalSchedule.length > 0 &&
    c.goalSchedule[0].from === now &&
    (c.goalSchedule[0].amount !== c.goalsPerMonth ||
      (c.goalSchedule[1] !== undefined &&
        c.goalSchedule[1].amount !== c.goalsPerMonth));
  const topUpSchedule = month0Varying
    ? [
        { from: now, amount: c.goalSchedule![0].amount },
        { from: monthAfter(now, 1), amount: c.goalsPerMonth },
      ]
    : [{ from: now, amount: c.goalsPerMonth }];
  const after = await c.math.simulateGoals(now, topUpSchedule, goals);
  if (after === null) {
    return null;
  }
  return {
    kind: 'topUp',
    amount: q.amount,
    goal: goal.name,
    verdict: r.verdict,
    dailyAfter: r.dailyAfter,
    spendLeftAfter: r.spendLeftAfter,
    shifts: shifts(c.goals, c.goalDates, after),
  };
};

/** A spend's label for lists: its note (shop or person), else its category. */
const label = (s: Spend) => s.note ?? `#${s.category ?? 'other'}`;

/** 8. Yesterday's spends: total and the top three. */
const yesterday: Handler = async (_q, c) => {
  const day = addDays(c.today, -1);
  const list = [...c.spends, ...c.lastMonthSpends].filter(
    s => s.spentOn === day,
  );
  const [sum, top] = await Promise.all([
    total(
      c,
      list.map(s => s.amountPaise),
    ),
    list.length === 0
      ? Promise.resolve([])
      : c.math.byCategory(
          list.map(s => ({ key: label(s), amount: s.amountPaise })),
        ),
  ]);
  return sum === null || top === null
    ? null
    : { kind: 'yesterday', total: sum, top: top.slice(0, 3) };
};

/** 10. One category this month, and last month for comparison. */
const categoryMonth: Handler = async (q, c) => {
  const cat = q.category ?? 'other';
  const of = (list: Spend[]) =>
    list.filter(s => (s.category ?? 'other') === cat).map(s => s.amountPaise);
  const [now, last] = await Promise.all([
    total(c, of(c.spends)),
    c.lastMonth === null
      ? Promise.resolve(null)
      : total(c, of(c.lastMonthSpends)),
  ]);
  if (now === null || (c.lastMonth !== null && last === null)) {
    return null;
  }
  return { kind: 'category', category: cat, total: now, lastMonth: last };
};

const kindAmounts = (c: AskContext, kind: 'invest' | 'save') =>
  c.buckets.filter(b => b.kind === kind).map(b => b.amount);
const takenFrom = (c: AskContext, kind: 'invest' | 'save') =>
  c.spends.filter(s => s.bucketKind === kind).map(s => s.amountPaise);

/** 12. Set aside this month: Invest + Save, less what was spent from them. */
const savedMonth: Handler = async (_q, c) => {
  const [invest, save, taken] = await Promise.all([
    total(c, kindAmounts(c, 'invest')),
    total(c, kindAmounts(c, 'save')),
    total(c, [...takenFrom(c, 'invest'), ...takenFrom(c, 'save')]),
  ]);
  if (invest === null || save === null || taken === null) {
    return null;
  }
  const sum = await c.math.sum([invest, save, -taken]);
  return sum === null
    ? null
    : { kind: 'saved', total: sum, invest, save, taken };
};

/** 13. Invest: what the plan sends against what is still there. */
const investTrack: Handler = async (_q, c) => {
  const target = await total(c, kindAmounts(c, 'invest'));
  if (target === null) {
    return null;
  }
  if (target === 0) {
    return { kind: 'noInvest' };
  }
  const actual = await c.math.sum([target, ...neg(takenFrom(c, 'invest'))]);
  if (actual === null) {
    return null;
  }
  const percent = await c.math.percentOf(actual > 0 ? actual : 0, target);
  return percent === null
    ? null
    : { kind: 'investTrack', target, actual, percent };
};

/** A fixed cost's due date inside this pay month, or null. */
function dueIn(cost: FixedCost, start: string, end: string): string | null {
  for (const n of [0, 1]) {
    const [y, m] = monthAfter(start, n).split('-').map(Number);
    const due = payDateIn(y, m, cost.dueDay);
    if (due >= start && due <= end) {
      return due;
    }
  }
  return null;
}

const live = (c: AskContext) => {
  const today = daysFrom('1970-01-01', c.today);
  return c.fixedCosts.filter(
    f => f.endsOnEpochDay === null || f.endsOnEpochDay >= today,
  );
};

/** 14. Fixed costs due so far this pay month (PayPlan does not see payments). */
const fixedDue: Handler = async (_q, c) => {
  if (c.cycleStart === null) {
    return null;
  }
  const due = live(c).filter(f => {
    const d = dueIn(f, c.cycleStart!, c.today);
    return d !== null;
  });
  const sum = await total(
    c,
    due.map(f => f.amountPaise),
  );
  return sum === null
    ? null
    : { kind: 'fixedDue', total: sum, names: due.map(f => f.name) };
};

/** 21. Fixed costs this month: total and list, by due day. */
const billsTotal: Handler = async (_q, c) => {
  const monthly = live(c)
    .filter(f => f.repeatMonths === 1)
    .sort((a, b) => a.dueDay - b.dueDay);
  if (monthly.length === 0) {
    return { kind: 'noBill' };
  }
  const sum = await total(
    c,
    monthly.map(f => f.amountPaise),
  );
  return sum === null
    ? null
    : {
        kind: 'billsTotal',
        total: sum,
        bills: monthly.map(f => ({
          name: f.name,
          amount: f.amountPaise,
          day: f.dueDay,
        })),
      };
};

/** 17. More to goals each month: new goal dates, and less Spend. */
const whatIfRate: Handler = async (q, c) => {
  if (q.amount === undefined) {
    return { kind: 'unknown' };
  }
  const [perMonth, spendAfter] = await Promise.all([
    c.math.sum([c.goalsPerMonth, q.amount]),
    c.math.sum([c.spendMonth, -q.amount]),
  ]);
  if (perMonth === null || spendAfter === null) {
    return null;
  }
  const now = monthAfter(c.today, 0);
  const month0Varying =
    c.goalSchedule &&
    c.goalSchedule.length > 0 &&
    c.goalSchedule[0].from === now &&
    (c.goalSchedule[0].amount !== c.goalsPerMonth ||
      (c.goalSchedule[1] !== undefined &&
        c.goalSchedule[1].amount !== c.goalsPerMonth));
  let rateSchedule = [{ from: now, amount: perMonth }];
  if (month0Varying) {
    const m0 = await c.math.sum([c.goalSchedule![0].amount, q.amount]);
    if (m0 === null) {
      return null;
    }
    rateSchedule = [
      { from: now, amount: m0 },
      { from: monthAfter(now, 1), amount: perMonth },
    ];
  }
  const after = await c.math.simulateGoals(now, rateSchedule, c.goals);
  return after === null
    ? null
    : {
        kind: 'whatIfRate',
        extra: q.amount,
        spendBefore: c.spendMonth,
        spendAfter,
        shifts: shifts(c.goals, c.goalDates, after),
      };
};

/** 18. A goal by a month: what it needs a month, and the first fix (FR-17). */
const whatIfDate: Handler = async (q, c) => {
  const i = goalOf(q, c);
  if (i < 0) {
    return { kind: 'noGoal' };
  }
  if (q.month === undefined) {
    return { kind: 'unknown' };
  }
  if (c.rule === null) {
    return { kind: 'zeroPlan' };
  }
  // The named month, this year if it is still ahead, else next year.
  const [y, m] = c.today.split('-').map(Number);
  const year = q.month > m ? y : y + 1;
  const target = `${year}-${String(q.month).padStart(2, '0')}`;
  const r = await c.math.checkGoalDate({
    start: monthAfter(c.today, 0),
    target,
    goalIndex: i,
    goals: c.goals,
    toPlan: c.toPlan,
    current: c.rule,
    candidates: c.standardRules,
    daysInCycle: c.daysInCycle,
    floor: c.floor,
    ...(c.firstMonthPool !== undefined
      ? { firstMonthPool: c.firstMonthPool }
      : {}),
  });
  return r === null
    ? null
    : {
        kind: 'whatIfDate',
        goal: c.goals[i].name,
        target,
        outcome: r.outcome,
        neededPerMonth: r.neededPerMonth,
        currentPerMonth: r.currentPerMonth,
        rule: r.rule ?? null,
        approxPercent: r.approxPercent ?? null,
        dailySpend: r.dailySpend ?? null,
        readyByNow: r.readyByNow.readyBy,
      };
};

/** 19. The emergency fund: saved against target, and months of fixed costs. */
const emergency: Handler = async (_q, c) => {
  const i = c.goals.findIndex(
    g => g.preset === 'emergency_fund' || /emergency/i.test(g.name),
  );
  if (i < 0) {
    return { kind: 'noGoal' };
  }
  const g = c.goals[i];
  const [percent, ofFixed] = await Promise.all([
    c.math.percentOf(g.savedPaise, g.targetPaise),
    c.monthlyFixed > 0
      ? c.math.percentOf(g.savedPaise, c.monthlyFixed)
      : Promise.resolve(0),
  ]);
  if (percent === null || ofFixed === null) {
    return null;
  }
  return {
    kind: 'emergency',
    name: g.name,
    saved: g.savedPaise,
    target: g.targetPaise,
    percent,
    // Whole months of fixed costs it covers (a count, not money).
    months: Math.floor(ofFixed / 100),
    full: g.savedPaise >= g.targetPaise,
  };
};

/** 23. Days until the next salary. */
const daysLeft: Handler = async (_q, c) =>
  c.nextPayDay === null
    ? null
    : {
        kind: 'daysLeft',
        days: daysFrom(c.today, c.nextPayDay),
        date: c.nextPayDay,
      };

/** 24. Last month: planned against spent, and the biggest category. */
const lastMonth: Handler = async (_q, c) =>
  c.lastMonth === null
    ? { kind: 'noLastMonth' }
    : { kind: 'lastMonth', ...c.lastMonth };

/** 25. Days under the daily limit: the run up to yesterday and the best. */
const streak: Handler = async (_q, c) => {
  if (c.cycleStart === null) {
    return null;
  }
  const p = await c.math.periodsOver(c.spendMonth, c.daysInCycle);
  const spend = c.spends.filter(s => s.bucketKind === 'spend');
  const byDay =
    spend.length === 0
      ? []
      : await c.math.byCategory(
          spend.map(s => ({ key: s.spentOn, amount: s.amountPaise })),
        );
  if (p === null || byDay === null) {
    return null;
  }
  const over = new Set(byDay.filter(d => d.total > p.day).map(d => d.key));
  let run = 0;
  let best = 0;
  for (let d = c.cycleStart; d < c.today; d = addDays(d, 1)) {
    run = over.has(d) ? 0 : run + 1;
    best = Math.max(best, run);
  }
  return { kind: 'streak', current: run, best, limit: p.day };
};

/**
 * 26. Recurring payments: the same shop or person and amount last month and
 * this month (a Plus feature once billing lands, M11).
 */
const subscriptions: Handler = async (_q, c) => {
  const key = (s: Spend) =>
    s.note === null ? null : `${s.note.toLowerCase()}|${s.amountPaise}`;
  const last = new Set(c.lastMonthSpends.map(key).filter(k => k !== null));
  const seen = new Set<string>();
  const items = c.spends.flatMap(s => {
    const k = key(s);
    if (k === null || !last.has(k) || seen.has(k)) {
      return [];
    }
    seen.add(k);
    return [{ name: s.note!, amount: s.amountPaise }];
  });
  return { kind: 'subscriptions', items };
};

/** 27. Another standard rule: before → after, nothing saved (needs Apply). */
const whatIfRule: Handler = async (q, c) => {
  const rule = c.standardRules.find(r => r.id === q.rule);
  if (rule === undefined) {
    return { kind: 'unknownRule' };
  }
  if (c.rule === null) {
    return { kind: 'zeroPlan' };
  }
  const r = await replanMonth(c, c.toPlan, rule);
  return r === null || r === 'tooBig'
    ? null
    : { kind: 'whatIfRule', ruleId: rule.id, ...r };
};

/** 28. A fixed cost changed in the plan: the new split, nothing saved. */
const whatIfFixed: Handler = async (q, c) => {
  const word = q.cost ?? '';
  const cost = live(c).find(
    f =>
      f.repeatMonths === 1 &&
      word !== '' &&
      (f.name.toLowerCase().includes(word) ||
        (f.preset !== null && word.startsWith(f.preset))),
  );
  if (cost === undefined) {
    return { kind: 'noCost' };
  }
  if (q.amount === undefined) {
    return { kind: 'unknown' };
  }
  if (c.rule === null) {
    return { kind: 'zeroPlan' };
  }
  const toPlan = await c.math.sum([c.toPlan, cost.amountPaise, -q.amount]);
  if (toPlan === null) {
    return null;
  }
  const r = await replanMonth(c, toPlan, c.rule);
  if (r === 'tooBig') {
    return { kind: 'fixedTooBig' };
  }
  return r === null
    ? null
    : {
        kind: 'whatIfFixed',
        name: cost.name,
        from: cost.amountPaise,
        to: q.amount,
        ...r,
      };
};

/** 29. A late salary: Spend left stretched over the extra days. */
const lateSalary: Handler = async (q, c) => {
  const days = q.days ?? 7;
  const late = await c.math.dailySafe(
    c.spendLeft > 0 ? c.spendLeft : 0,
    c.daysLeft + days,
  );
  return late === null
    ? null
    : { kind: 'lateSalary', days, dailyNow: c.daily, dailyLate: late };
};

/** 30. Over budget? Spend against plan, and money taken from Invest or Save. */
const overBudget: Handler = async (_q, c) => {
  const taken = c.spends.filter(s => s.bucketKind !== 'spend');
  const byBucket =
    taken.length === 0
      ? []
      : await c.math.byCategory(
          taken.map(s => ({ key: s.bucketName, amount: s.amountPaise })),
        );
  if (byBucket === null) {
    return null;
  }
  return {
    kind: 'overBudget',
    spendLeft: c.spendLeft,
    daily: c.daily,
    tight: c.spendLeft >= 0 && c.daily < c.floor,
    taken: byBucket.map(b => ({ name: b.key, total: b.total })),
  };
};

export const MORE = {
  'afford.recurring_short': recurring,
  'afford.new_emi': newEmi,
  'afford.goal_topup': goalTopUp,
  'review.yesterday': yesterday,
  'review.bucket_month': categoryMonth,
  'bucket.saved_mtd': savedMonth,
  'bucket.on_track': investTrack,
  'bucket.fixed_spent': fixedDue,
  'goal.what_if_rate': whatIfRate,
  'goal.what_if_date': whatIfDate,
  'goal.emergency_status': emergency,
  'bill.month_total': billsTotal,
  'cycle.days_left': daysLeft,
  'review.last_month': lastMonth,
  'review.streak': streak,
  'review.subscriptions': subscriptions,
  'plan.what_if_rule': whatIfRule,
  'plan.what_if_fixed': whatIfFixed,
  'plan.what_if_late_salary': lateSalary,
  'alert.over_budget': overBudget,
} satisfies Partial<Record<Intent, Handler>>;
