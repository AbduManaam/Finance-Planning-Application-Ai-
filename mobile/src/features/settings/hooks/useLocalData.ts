import { useRef, useState } from 'react';
import { phoneSharer } from '../../../core/share';
import { store } from '../../../core/store';
import { homeWidget } from '../../../core/widget';
import { isoDay } from '../../../domain/cycle';
import {
  collectExportSnapshot,
  shareExportSnapshot,
} from '../../../domain/exportSnapshot';
import { useStrings } from '../../../i18n';

type Action = 'excel' | 'export' | 'erase';

async function shareData(title: string, excel: boolean) {
  const day = isoDay(new Date());
  const snapshot = await collectExportSnapshot(store, day);
  return shareExportSnapshot(
    phoneSharer,
    snapshot,
    day,
    title,
    excel ? 'excel' : 'csv',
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
          homeWidget.clear();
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
      homeWidget.clear();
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
