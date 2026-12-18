/**
 * Shared local-data snapshot collection & sharing for Settings and Reports (FR-5).
 * Ensures CSV and Excel workbook exports include identical tables (including
 * goal_contributions and balance_snapshots) regardless of entry screen.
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
  ScanPayment,
  Spend,
} from '../core/store';
import { buildExportCsv, type ExportSnapshot } from './exportCsv';
import { buildWorkbook } from './exportWorkbook';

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

export async function collectExportSnapshot(
  store: ExportStore,
  exportedOn: string,
): Promise<ExportSnapshot> {
  const [
    incomes,
    fixedCosts,
    goals,
    goalContributions,
    balanceSnapshots,
    spends,
    currentCycle,
    scanPayments,
  ] = await Promise.all([
    store.incomes() as Promise<IncomeSource[]>,
    store.fixedCosts() as Promise<FixedCost[]>,
    store.goals() as Promise<Goal[]>,
    store.goalContributions
      ? (store.goalContributions(undefined, 500) as Promise<GoalContribution[]>)
      : Promise.resolve([]),
    store.cycleSnapshots
      ? (store.cycleSnapshots(100) as Promise<BalanceSnapshot[]>)
      : Promise.resolve([]),
    store.spends('0001-01-01', '9999-12-31') as Promise<Spend[]>,
    store.currentCycle() as Promise<Cycle | null>,
    store.scanPayments() as Promise<ScanPayment[]>,
  ]);

  return {
    exportedOn,
    incomes,
    fixedCosts,
    goals,
    goalContributions,
    balanceSnapshots,
    spends,
    currentCycle,
    scanPayments,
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
