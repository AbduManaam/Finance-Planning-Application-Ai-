/**
 * Pay-day dates (FR-36). Dates are "YYYY-MM-DD" strings in local time; this
 * file works out calendar days only, never money.
 */
import type { IncomeSource } from '../core/store';

const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** "YYYY-MM-DD" for a Date (local time). */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parts(day: string): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number);
  return [y, m, d];
}

/** Whole days from a to b (b − a), counted in UTC so DST never shifts a day. */
export function daysFrom(a: string, b: string): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round(
    (Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY_MS,
  );
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = parts(day);
  const t = new Date(Date.UTC(y, m - 1, d) + n * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(
    t.getUTCDate(),
  )}`;
}

/** The pay date in a month: payDay, or the month's last day when shorter (FR-7). */
export function payDateIn(year: number, month: number, payDay: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(payDay, last))}`;
}

/** The last pay date on or before today. */
export function latestPayDate(today: string, payDay: number): string {
  const [y, m] = parts(today);
  const thisMonth = payDateIn(y, m, payDay);
  if (thisMonth <= today) {
    return thisMonth;
  }
  return m === 1 ? payDateIn(y - 1, 12, payDay) : payDateIn(y, m - 1, payDay);
}

/** The pay date for the month a day falls in. */
export function payDateOfMonth(day: string, payDay: number): string {
  const [y, m] = parts(day);
  return payDateIn(y, m, payDay);
}

/**
 * The day the month turns: the salary that pays the fixed costs (FR-9), else
 * the first monthly income with a pay day, else the 1st (irregular income
 * only follows the calendar month).
 */
export function payDayOf(incomes: IncomeSource[]): number {
  const monthly = incomes.filter(
    i => i.frequency === 'monthly' && i.payDay !== null,
  );
  const payer = monthly.find(i => i.paysFixedCosts) ?? monthly[0];
  return payer?.payDay ?? 1;
}

/** How many days before the pay date a salary may start the month (FR-38). */
export const EARLY_SALARY_DAYS = 5;

/** "YYYY-MM" for the month `n` months after the month a day falls in. */
export function monthAfter(day: string, n: number): string {
  const [y, m] = parts(day);
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}
