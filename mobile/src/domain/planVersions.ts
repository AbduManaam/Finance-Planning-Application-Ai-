/**
 * Which saved plan version is in force on a day (FR-46, FR-49, FR-50).
 * Versions are append-only; the newest-created version that has started by
 * a day wins, so a later change or a cancel replaces a scheduled one. Dates
 * are "YYYY-MM-DD"; nothing here touches money.
 */
import type { PlanVersion } from '../core/store';
import type { Allocation, KindTotals, Rule } from './plan';

/** The version in force on a day, or null before the first one starts. */
export function planAt(
  versions: PlanVersion[],
  day: string,
): PlanVersion | null {
  return versions
    .filter(v => v.effectiveFrom <= day)
    .reduce<PlanVersion | null>(
      (a, v) => (a === null || v.id > a.id ? v : a),
      null,
    );
}

/**
 * A change saved for a later day and not cancelled since (FR-49): the
 * newest-created version, when it starts after today and is not a cancel.
 */
export function scheduledChange(
  versions: PlanVersion[],
  today: string,
): PlanVersion | null {
  const newest = versions.reduce<PlanVersion | null>(
    (a, v) => (a === null || v.id > a.id ? v : a),
    null,
  );
  return newest !== null &&
    newest.effectiveFrom > today &&
    newest.reason !== 'cancel'
    ? newest
    : null;
}

/**
 * Changes made "right now" inside a month (FR-48): versions created after
 * the month's base version that started after the month's first day and by
 * today. Each carries the engine's bucket moves for the rest of that month.
 */
export function changesWithin(
  versions: PlanVersion[],
  base: PlanVersion,
  from: string,
  today: string,
): PlanVersion[] {
  return versions.filter(
    v =>
      v.id > base.id &&
      v.reason === 'mid_month' &&
      v.effectiveFrom > from &&
      v.effectiveFrom <= today,
  );
}

/** A saved split: the rule's shares, or a zero-based plan's named jobs. */
export type SavedSplit =
  | { kind: 'rule'; rule: Rule; moves: KindTotals | null }
  | { kind: 'zero'; amount: number; jobs: Allocation[] };

/**
 * Reads a version's split as the rule screens wrote it. A change made right
 * now also stores the engine's moves next to the rule; they are split off so
 * the rule goes back to the engine exactly as chosen.
 */
export function readSplit(splitJson: string): SavedSplit | null {
  try {
    const v = JSON.parse(splitJson) as Record<string, unknown>;
    if (v.id === 'zero') {
      return Array.isArray(v.jobs) && Number.isSafeInteger(v.amount)
        ? {
            kind: 'zero',
            amount: v.amount as number,
            jobs: v.jobs as Allocation[],
          }
        : null;
    }
    if (typeof v.id !== 'string') {
      return null;
    }
    const { moves, ...rule } = v;
    return {
      kind: 'rule',
      rule: rule as unknown as Rule,
      moves: (moves as KindTotals | undefined) ?? null,
    };
  } catch {
    return null;
  }
}

/** A split with the engine's moves for the rest of the month (FR-48). */
export function withMoves(splitJson: string, moves: KindTotals): string {
  return JSON.stringify({ ...JSON.parse(splitJson), moves });
}

/** A split as chosen, without any moves made inside an earlier month. */
export function withoutMoves(splitJson: string): string {
  const v = JSON.parse(splitJson) as Record<string, unknown>;
  delete v.moves;
  return JSON.stringify(v);
}
