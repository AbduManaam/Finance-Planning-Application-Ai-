/** The six onboarding steps shown in the progress bar. */
export const TOTAL_STEPS = 6;

/** YYYYMM for a calendar year and month (1–12). */
export function yearMonth(year: number, month: number): number {
  return year * 100 + month;
}

/** Splits YYYYMM into its year and month (1–12). */
export function splitYearMonth(ym: number): { year: number; month: number } {
  return { year: Math.floor(ym / 100), month: ym % 100 };
}

/** The first month a goal may target: next month (srs.md, TargetMonthInvalid). */
export function firstGoalMonth(today: Date): number {
  const month = today.getMonth() + 2;
  return month > 12
    ? yearMonth(today.getFullYear() + 1, month - 12)
    : yearMonth(today.getFullYear(), month);
}
