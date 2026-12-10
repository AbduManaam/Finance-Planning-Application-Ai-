/**
 * The plan versions and Spend for one pay month (FR-36, FR-46, FR-48,
 * FR-52). Shared by Home and the month-end review so both see the same
 * month. Every amount comes from the engine.
 */
import type { Cycle, PlanVersion } from '../core/store';
import { daysFrom } from './cycle';
import type { PlanMath } from './plan';
import { changesWithin, planAt, readSplit } from './planVersions';

export interface MonthVersions {
  /** The version in force when the month began. */
  monthBase: PlanVersion;
  /** Changes made right now inside the month, up to `upTo`. */
  changes: PlanVersion[];
  /** The version in force on `upTo`. */
  inForce: PlanVersion;
}

/** The day a month's plan is read on: its pay date, or a later start. */
export function monthAnchor(cycle: Cycle): string {
  return cycle.start > cycle.scheduled ? cycle.start : cycle.scheduled;
}

export function monthVersions(
  history: PlanVersion[],
  fallback: PlanVersion,
  cycle: Cycle,
  upTo: string,
): MonthVersions {
  const anchor = monthAnchor(cycle);
  const monthBase = planAt(history, anchor) ?? fallback;
  const changes = changesWithin(history, monthBase, anchor, upTo);
  const inForce = changes.length > 0 ? changes[changes.length - 1] : monthBase;
  return { monthBase, changes, inForce };
}

/**
 * A month's Spend: the month's plan Spend (`fullMonth`), shared by the days
 * left in a first part-month, plus each change's move, plus what the
 * previous month rolled into it (FR-52).
 */
export async function monthSpend(
  math: PlanMath,
  cycle: Cycle,
  fullMonth: number,
  changes: PlanVersion[],
  carriedIn: number,
): Promise<number | null> {
  let spend = fullMonth;
  if (cycle.partial) {
    const share = await math.firstCycleBudget(
      spend,
      daysFrom(cycle.start, cycle.end) + 1,
      daysFrom(cycle.scheduled, cycle.end) + 1,
    );
    if (share === null) {
      return null;
    }
    spend = share;
  }
  const moves = changes
    .map(c => readSplit(c.splitJson))
    .map(v => (v?.kind === 'rule' && v.moves ? v.moves.spend : 0));
  if (moves.length === 0 && carriedIn === 0) {
    return spend;
  }
  return math.sum([spend, ...moves, ...(carriedIn > 0 ? [carriedIn] : [])]);
}
