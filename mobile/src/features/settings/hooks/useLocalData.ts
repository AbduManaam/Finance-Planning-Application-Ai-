import { useRef, useState } from 'react';
import { phoneSharer } from '../../../core/share';
import { store } from '../../../core/store';
import { isoDay } from '../../../domain/cycle';
import { buildWorkbook } from '../../../domain/exportWorkbook';
import { buildExportCsv } from '../../../domain/exportCsv';
import { useStrings } from '../../../i18n';

type Action = 'excel' | 'export' | 'erase';

async function shareData(title: string, excel: boolean) {
  const day = isoDay(new Date());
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
    store.incomes(),
    store.fixedCosts(),
    store.goals(),
    store.goalContributions
      ? store.goalContributions(undefined, 500)
      : Promise.resolve([]),
    store.cycleSnapshots ? store.cycleSnapshots(100) : Promise.resolve([]),
    store.spends('0001-01-01', '9999-12-31'),
    store.currentCycle(),
    store.scanPayments(),
  ]);
  const snapshot = {
    exportedOn: day,
    incomes,
    fixedCosts,
    goals,
    goalContributions,
    balanceSnapshots,
    spends,
    currentCycle,
    scanPayments,
  };
  if (excel)
    return phoneSharer.workbook(
      JSON.stringify(buildWorkbook(snapshot)),
      'payplan-' + day + '.xlsx',
      title,
    );
  return phoneSharer.csv(
    buildExportCsv(snapshot),
    'payplan-' + day + '.csv',
    title,
  );
}

export function useLocalData(onErased: () => void) {
  const s = useStrings();
  const t = s.localData;
  const [action, choose] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Action | null>(null);
  const pending = useRef(false);
  const confirm = async () => {
    if (!action || pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      if (action === 'erase') {
        if ((await store.deleteAllData()) !== true) {
          setFailure(action);
        } else {
          onErased();
        }
      } else if (!(await shareData(t[action], action === 'excel'))) {
        setFailure(action);
      }
    } catch {
      setFailure(action);
    } finally {
      pending.current = false;
      setBusy(false);
      choose(null);
    }
  };
  const cancel = () => {
    if (!pending.current) choose(null);
  };
  const eraseNow = async (): Promise<boolean> => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      if ((await store.deleteAllData()) !== true) {
        setFailure('erase');
        return false;
      }
      onErased();
      return true;
    } catch {
      setFailure('erase');
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return { action, choose, busy, failure, confirm, cancel, eraseNow };
}
