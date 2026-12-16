/**
 * Home Extras — Streak calculation (M5).
 * Pure calendar arithmetic over spend dates and cycle bounds; never does money math.
 */
import type { Spend } from '../core/store';
import { addDays, daysFrom } from './cycle';

export interface HomeStreak {
  /** Consecutive days with at least one logged spend ending today or yesterday. */
  loggingDays: number;
  /** Elapsed days in the current cycle when Spend left >= 0 (within budget). */
  onTrackDays: number;
}

export function computeHomeStreak(input: {
  todayIso: string;
  cycleStart: string | null;
  withinBudget: boolean;
  spends: Spend[];
}): HomeStreak {
  const daysSet = new Set(input.spends.map(s => s.spentOn));
  let anchor = input.todayIso;
  if (!daysSet.has(anchor)) {
    const yesterday = addDays(input.todayIso, -1);
    if (daysSet.has(yesterday)) {
      anchor = yesterday;
    } else {
      anchor = '';
    }
  }

  let loggingDays = 0;
  if (anchor) {
    let cursor = anchor;
    while (daysSet.has(cursor)) {
      loggingDays += 1;
      cursor = addDays(cursor, -1);
    }
  }

  let onTrackDays = 0;
  if (
    input.withinBudget &&
    input.cycleStart &&
    input.cycleStart <= input.todayIso
  ) {
    onTrackDays = daysFrom(input.cycleStart, input.todayIso) + 1;
  }

  return { loggingDays, onTrackDays };
}
