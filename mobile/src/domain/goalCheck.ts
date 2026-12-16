/**
 * Goal-date checking against a plan rule (FR-17, FR-18).
 *
 * Pure formatting/orchestration over Go engine `checkGoalDate`; never does
 * money arithmetic in JavaScript.
 */
import type { Goal } from '../core/store';
import type { GoalCheck, PlanMath, Rule } from './plan';

/** One goal with a user-set target date and its engine check result. */
export interface DatedGoalCheck {
  goalIndex: number;
  goal: Goal;
  /** Target month as "YYYY-MM". */
  targetIso: string;
  check: GoalCheck;
}

/** Converts stored integer YYYYMM (e.g. 202706) to "YYYY-MM". */
export function yearMonthIso(ym: number): string {
  const year = Math.floor(ym / 100);
  const month = ym % 100;
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Turns approxPercent from `checkGoalDate` (e.g. [58, 15, 27]) into basis
 * points ([5800, 1500, 2700]) for prefilling CustomSplitScreen sliders.
 */
export function customSharesFromApprox(
  approx?: number[],
): [number, number, number] | null {
  if (!approx || approx.length !== 3) {
    return null;
  }
  const sum = approx[0] + approx[1] + approx[2];
  if (sum !== 100 || approx.some(p => !Number.isInteger(p) || p < 0)) {
    return null;
  }
  return [approx[0] * 100, approx[1] * 100, approx[2] * 100];
}

/**
 * Checks every goal with a target date against `current` using Go's
 * `checkGoalDate` (FR-17, FR-18). Zero-based plans cannot be percentage-split
 * by `checkGoalDate`, so they return an empty list.
 */
export async function checkDatedGoals(input: {
  math: PlanMath;
  start: string;
  goals: Goal[];
  toPlan: number;
  current: Rule;
  candidates: Rule[];
  daysInCycle: number;
  floor: number;
  firstMonthPool?: number;
}): Promise<DatedGoalCheck[]> {
  if (input.current.id === 'zero' || input.toPlan <= 0) {
    return [];
  }
  const dated = input.goals
    .map((goal, goalIndex) => ({ goal, goalIndex }))
    .filter(
      (
        entry,
      ): entry is {
        goal: Goal & { targetYearMonth: number };
        goalIndex: number;
      } => entry.goal.targetYearMonth !== null,
    );
  if (dated.length === 0) {
    return [];
  }
  const results = await Promise.all(
    dated.map(async ({ goal, goalIndex }): Promise<DatedGoalCheck | null> => {
      const targetIso = yearMonthIso(goal.targetYearMonth);
      const check = await input.math.checkGoalDate({
        start: input.start,
        target: targetIso,
        goalIndex,
        goals: input.goals,
        toPlan: input.toPlan,
        current: input.current,
        candidates: input.candidates,
        daysInCycle: input.daysInCycle,
        floor: input.floor,
        ...(input.firstMonthPool !== undefined
          ? { firstMonthPool: input.firstMonthPool }
          : {}),
      });
      return check === null ? null : { goalIndex, goal, targetIso, check };
    }),
  );
  return results.filter((r): r is DatedGoalCheck => r !== null);
}
