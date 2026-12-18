/**
 * Insights, recurring spend detection & multi-month forecasting (M15).
 * Every calculation happens in Go (`engine/insights.go`); JS only passes spends,
 * income, and goal inputs and renders the returned numbers.
 */
import type { Json, PayPlanEngine } from '../core/engine';
import type { Goal, Spend } from '../core/store';

export interface CategoryTrend {
  category: string;
  current: number;
  previous: number;
  delta: number;
  sharePct: number;
  changePct: number;
}

export interface RecurringSpend {
  merchant: string;
  amount: number;
  count: number;
  lastSeenOn: string;
}

export interface ForecastPoint {
  month: string;
  projectedSavings: number;
  atPreviousPace?: number;
  progressPct: number;
}

export interface ForecastGoalDate {
  name: string;
  readyBy: string;
  alreadyReached: boolean;
  reachable: boolean;
}

export interface InsightsReport {
  currentTotal: number;
  previousTotal: number;
  totalDelta: number;
  totalChangePct: number;
  savingsRatePct: number;
  topCategory: string;
  categories: CategoryTrend[];
  recurring: RecurringSpend[];
  forecast: ForecastPoint[];
  goals: ForecastGoalDate[];
}

export interface InsightsQuery {
  start: string;
  monthlyIncome: number;
  goalsPerMonth: number;
  futureGoalsPerMonth?: number;
  goalSchedule?: { from: string; amount: number }[];
  previousSpendBudget?: number;
  previousGoalsPerMonth?: number;
  spendBudget: number;
  currentSpends: Spend[];
  previousSpends: Spend[];
  previousCycleComplete: boolean;
  forecastMonths?: number;
  goals: Goal[];
}

function toEngineSpends(spends: Spend[]): Json {
  return spends.map(s => ({
    ...(s.bucketKind === 'spend' ? {} : { outsideSpend: true }),
    amount: s.amountPaise,
    category: s.category ?? 'other',
    merchant: s.note ?? '',
    spentOn: s.spentOn,
  }));
}

export async function fetchInsights(
  engine: PayPlanEngine,
  query: InsightsQuery,
): Promise<InsightsReport | null> {
  const payload: Record<string, Json> = {
    start: query.start,
    monthlyIncome: query.monthlyIncome,
    goalsPerMonth: query.goalsPerMonth,
    spendBudget: query.spendBudget,
    currentSpends: toEngineSpends(query.currentSpends),
    previousSpends: toEngineSpends(query.previousSpends),
    previousCycleComplete: query.previousCycleComplete,
    forecastMonths: query.forecastMonths ?? 6,
    goals: query.goals.map(g => ({
      name: g.name,
      target: g.targetPaise,
      saved: g.savedPaise,
    })),
  };
  if (
    query.futureGoalsPerMonth !== undefined &&
    query.futureGoalsPerMonth !== query.goalsPerMonth
  ) {
    payload.futureGoalsPerMonth = query.futureGoalsPerMonth;
  }
  if (query.goalSchedule && query.goalSchedule.length > 0) {
    payload.goalSchedule = query.goalSchedule;
  }
  if (
    query.previousSpendBudget !== undefined &&
    query.previousSpendBudget > 0
  ) {
    payload.previousSpendBudget = query.previousSpendBudget;
  }
  if (
    query.previousGoalsPerMonth !== undefined &&
    query.previousGoalsPerMonth > 0
  ) {
    payload.previousGoalsPerMonth = query.previousGoalsPerMonth;
  }
  const r = await engine.call('insights', payload);
  return r.ok ? (r.result as unknown as InsightsReport) : null;
}
