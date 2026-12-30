/**
 * Shared local-data snapshot collection & sharing for Settings and Reports (FR-5).
 * Paginates deterministically by `(timestamp, id)` keyset cursor across bounded
 * Room repositories so records above single-page limits are never silently omitted,
 * and refuses to report incomplete exports as complete.
 */
import type { phoneSharer } from '../core/share';
import type {
  BalanceSnapshot,
  Cycle,
  FixedCost,
  Goal,
  GoalContribution,
  IncomeSource,
  PayPlanStore,
  Spend,
} from '../core/store';
import { buildExportCsv, type ExportSnapshot } from './exportCsv';
import { buildWorkbook } from './exportWorkbook';

/**
 * Native single-page query limits (`PlanInputsRepository`: 500,
 * `Cycles`: 100 per request / max 200, `LocalScanPayments`: 50).
 */
export const EXPORT_LIMITS = {
  goalContributions: 500,
  balanceSnapshots: 100,
  scanPayments: 50,
} as const;

export const MAX_EXPORT_PAGES = 100;

export type ExportSectionName =
  | 'goalContributions'
  | 'balanceSnapshots'
  | 'scanPayments';

export interface ExportCursor {
  beforeEpochMs: number;
  beforeId: number;
}

export interface ExportCollectionResult {
  snapshot: ExportSnapshot;
  complete: boolean;
  incompleteSections: ExportSectionName[];
}

export type ExportStore = Pick<
  PayPlanStore,
  | 'incomes'
  | 'fixedCosts'
  | 'goals'
  | 'spends'
  | 'currentCycle'
  | 'scanPayments'
> &
  Partial<Pick<PayPlanStore, 'goalContributions' | 'cycleSnapshots'>>;

async function collectPaged<T extends { id: number }>(
  fetchPage: (cursor?: ExportCursor) => Promise<T[]>,
  pageLimit: number,
  getCursor: (last: T) => ExportCursor,
  maxPages = MAX_EXPORT_PAGES,
): Promise<{ items: T[]; complete: boolean }> {
  const items: T[] = [];
  const seen = new Set<number>();
  let cursor: ExportCursor | undefined;

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    const rawPage = (await fetchPage(cursor)) ?? [];
    const unseen: T[] = [];
    for (const row of rawPage) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        unseen.push(row);
      }
    }

    if (pageIndex > 0 && rawPage.length > 0 && unseen.length === 0) {
      // Upstream returned overlapping/unpaginated rows instead of advancing cursor.
      return { items, complete: false };
    }

    items.push(...unseen);

    if (rawPage.length < pageLimit) {
      return { items, complete: true };
    }

    const tail = rawPage[rawPage.length - 1];
    cursor = getCursor(tail);
  }

  // Hit page bound after a full page; probe once more to distinguish exact cap from overflow.
  const probe = (await fetchPage(cursor)) ?? [];
  const hasMore = probe.some(row => !seen.has(row.id));
  return { items, complete: !hasMore };
}

export async function collectExportSnapshot(
  store: ExportStore,
  exportedOn: string,
  maxPages = MAX_EXPORT_PAGES,
): Promise<ExportCollectionResult> {
  const [
    incomes,
    fixedCosts,
    goals,
    contribRes,
    snapshotRes,
    spends,
    currentCycle,
    scanRes,
  ] = await Promise.all([
    store.incomes() as Promise<IncomeSource[]>,
    store.fixedCosts() as Promise<FixedCost[]>,
    store.goals() as Promise<Goal[]>,
    store.goalContributions
      ? collectPaged(
          cursor =>
            store.goalContributions!(
              undefined,
              EXPORT_LIMITS.goalContributions,
              cursor,
            ),
          EXPORT_LIMITS.goalContributions,
          row => ({ beforeEpochMs: row.recordedAtEpochMs, beforeId: row.id }),
          maxPages,
        )
      : Promise.resolve({ items: [] as GoalContribution[], complete: true }),
    store.cycleSnapshots
      ? collectPaged(
          cursor =>
            store.cycleSnapshots!(EXPORT_LIMITS.balanceSnapshots, cursor),
          EXPORT_LIMITS.balanceSnapshots,
          row => ({ beforeEpochMs: row.asOfEpochMs, beforeId: row.id }),
          maxPages,
        )
      : Promise.resolve({ items: [] as BalanceSnapshot[], complete: true }),
    store.spends('0001-01-01', '9999-12-31') as Promise<Spend[]>,
    store.currentCycle() as Promise<Cycle | null>,
    collectPaged(
      cursor =>
        cursor
          ? store.scanPayments(EXPORT_LIMITS.scanPayments, cursor)
          : store.scanPayments(),
      EXPORT_LIMITS.scanPayments,
      row => ({ beforeEpochMs: row.handedOffAtEpochMs, beforeId: row.id }),
      maxPages,
    ),
  ]);

  const incompleteSections: ExportSectionName[] = [];
  if (!contribRes.complete) incompleteSections.push('goalContributions');
  if (!snapshotRes.complete) incompleteSections.push('balanceSnapshots');
  if (!scanRes.complete) incompleteSections.push('scanPayments');

  return {
    snapshot: {
      exportedOn,
      incomes: incomes ?? [],
      fixedCosts: fixedCosts ?? [],
      goals: goals ?? [],
      goalContributions: contribRes.items,
      balanceSnapshots: snapshotRes.items,
      spends: spends ?? [],
      currentCycle: currentCycle ?? null,
      scanPayments: scanRes.items,
    },
    complete: incompleteSections.length === 0,
    incompleteSections,
  };
}

export function shareExportSnapshot(
  sharer: Pick<typeof phoneSharer, 'csv' | 'workbook'>,
  snapshot: ExportSnapshot,
  day: string,
  title: string,
  kind: 'csv' | 'excel',
): Promise<boolean> {
  if (kind === 'excel') {
    return sharer.workbook(
      JSON.stringify(buildWorkbook(snapshot)),
      `payplan-${day}.xlsx`,
      title,
    );
  }
  return sharer.csv(buildExportCsv(snapshot), `payplan-${day}.csv`, title);
}
