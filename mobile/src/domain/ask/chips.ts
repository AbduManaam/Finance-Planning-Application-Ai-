import type { Answer } from './answer';
import type { Intent, Question } from './router';

/**
 * Quick chips under an answer (FR-58): Wait / Buy anyway / Show more /
 * Change plan. "Show more" asks the next question in the family.
 */
export type Chip =
  | { kind: 'wait' }
  | { kind: 'buy'; amount: number; spendLeftAfter: number; dailyAfter: number }
  | { kind: 'more'; next: Question }
  | { kind: 'change' };

const MORE: Partial<Record<Answer['kind'], Intent>> = {
  afford: 'bucket.left',
  today: 'limit.week',
  week: 'bucket.left',
  spendLeft: 'review.month_to_date',
  monthToDate: 'limit.today',
  goalDate: 'goal.remaining',
  goalLeft: 'goal.ready_date',
  bill: 'cycle.payday',
  payday: 'limit.today',
  daysLeft: 'limit.today',
  yesterday: 'review.month_to_date',
  category: 'review.month_to_date',
  lastMonth: 'review.month_to_date',
  streak: 'limit.today',
  overBudget: 'bucket.left',
  saved: 'goal.ready_date',
  investTrack: 'bucket.saved_mtd',
  fixedDue: 'bill.month_total',
  billsTotal: 'bill.next_due',
  emergency: 'goal.ready_date',
  lateSalary: 'cycle.payday',
};

export function chipsFor(a: Answer, asked: Question): Chip[] {
  const next = MORE[a.kind];
  const more: Chip[] =
    next === undefined
      ? []
      : [
          {
            kind: 'more',
            next:
              asked.goal !== undefined
                ? { intent: next, goal: asked.goal }
                : { intent: next },
          },
        ];
  if (a.kind === 'afford') {
    return [
      { kind: 'wait' },
      {
        kind: 'buy',
        amount: a.price,
        spendLeftAfter: a.spendLeftAfter,
        dailyAfter: a.dailyAfter,
      },
      ...(a.verdict === 'ok' ? more : [{ kind: 'change' } as const]),
    ];
  }
  if (a.kind === 'recurring' || a.kind === 'topUp') {
    return [{ kind: 'wait' }, { kind: 'change' }];
  }
  if (a.kind === 'refuse' || a.kind === 'unknown' || a.kind === 'failed') {
    return [];
  }
  return [...more, { kind: 'change' }];
}

/** Questions offered before the first one, and after a refusal (build order). */
export const STARTERS: readonly Question[] = [
  { intent: 'limit.today' },
  { intent: 'afford.today', amount: 120000 },
  { intent: 'afford.one_off', amount: 1800000 },
  { intent: 'limit.week' },
  { intent: 'review.month_to_date' },
  { intent: 'bucket.left' },
  { intent: 'goal.ready_date' },
  { intent: 'goal.remaining' },
  { intent: 'bill.next_due' },
  { intent: 'cycle.payday' },
];
