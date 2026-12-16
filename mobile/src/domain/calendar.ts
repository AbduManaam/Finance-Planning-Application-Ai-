/**
 * Home Extras — Bill & Payday Calendar (M5).
 * Lists upcoming paydays and fixed-cost due dates (monthly & non-monthly via billDueDays).
 * Pure date ordering, zero money math.
 */
import type { FixedCost, IncomeSource } from '../core/store';
import { billDueDays } from './alerts';
import { payDateIn } from './cycle';

export type CalendarEvent =
  | {
      kind: 'payday';
      date: string;
      name: string;
      amountPaise: number;
      incomeId: number;
    }
  | {
      kind: 'bill';
      date: string;
      name: string;
      amountPaise: number;
      costId: number;
      repeatMonths: number;
    };

function nextMonthIso(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function buildCalendarEvents(input: {
  from: string;
  to: string;
  incomes: IncomeSource[];
  fixedCosts: FixedCost[];
}): CalendarEvent[] {
  const events: CalendarEvent[] = [];

  const startYm = input.from.slice(0, 7);
  const endYm = input.to.slice(0, 7);
  for (let ym = startYm; ym <= endYm; ym = nextMonthIso(ym)) {
    const [y, m] = ym.split('-').map(Number);
    for (const inc of input.incomes) {
      if (inc.frequency !== 'monthly' || inc.payDay === null) {
        continue;
      }
      const date = payDateIn(y, m, inc.payDay);
      if (date >= input.from && date <= input.to) {
        events.push({
          kind: 'payday',
          date,
          name: inc.name,
          amountPaise: inc.amountPaise,
          incomeId: inc.id,
        });
      }
    }
  }

  for (const { cost, due } of billDueDays(
    input.fixedCosts,
    input.from,
    input.to,
  )) {
    events.push({
      kind: 'bill',
      date: due,
      name: cost.name,
      amountPaise: cost.amountPaise,
      costId: cost.id,
      repeatMonths: cost.repeatMonths,
    });
  }

  return events.sort((a, b) =>
    a.date !== b.date
      ? a.date < b.date
        ? -1
        : 1
      : a.kind === b.kind
      ? a.name.localeCompare(b.name)
      : a.kind === 'payday'
      ? -1
      : 1,
  );
}
