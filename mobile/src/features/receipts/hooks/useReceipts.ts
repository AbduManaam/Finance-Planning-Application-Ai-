import { useCallback, useEffect, useRef, useState } from 'react';
import {
  entitlement,
  type EntitlementSource,
  type PlanTier,
} from '../../../core/entitlement';
import {
  ReceiptCameraDenied,
  receiptDevice,
  type CapturedReceiptFile,
  type ReceiptDevice,
} from '../../../core/receipts';
import {
  onStoreChanged,
  store,
  type DeleteReceiptResult,
  type NewReceipt,
  type Receipt,
  type ReceiptSaveResult,
  type StoreArea,
} from '../../../core/store';

export type { Receipt } from '../../../core/store';

export type ReceiptUiProblem =
  | 'cameraDenied'
  | 'unavailable'
  | 'titleRequired'
  | 'invalidWarranty'
  | 'invalidAmount'
  | 'deleteFailed'
  | 'shareFailed'
  | 'saveFailed';

export interface ReceiptStore {
  receipts(limit?: number): Promise<Receipt[]>;
  searchReceipts(query: string, limit?: number): Promise<Receipt[]>;
  receiptsForSpend(spendId: number): Promise<Receipt[]>;
  saveReceipt(receipt: NewReceipt): Promise<ReceiptSaveResult>;
  deleteReceipt(id: number): Promise<DeleteReceiptResult>;
}

export interface ReceiptsDeps {
  entitlement?: EntitlementSource;
  device?: ReceiptDevice;
  store?: ReceiptStore;
  subscribe?: (listener: (area: StoreArea) => void) => () => void;
}

export interface SaveReceiptDraft {
  spendId?: number | null;
  title: string;
  merchant?: string | null;
  amountPaise?: number | null;
  category?: string | null;
  warrantyUntil?: string | null;
  note?: string | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/** Manages encrypted receipt metadata & compressed on-device photos (FR-106, M13). */
export function useReceipts(deps: ReceiptsDeps = {}, initialSpendId?: number) {
  const ent = deps.entitlement ?? entitlement;
  const device = deps.device ?? receiptDevice;
  const repo = deps.store ?? store;
  const subscribe = deps.subscribe ?? onStoreChanged;

  const [tier, setTier] = useState<PlanTier | 'loading'>('loading');
  const [items, setItems] = useState<Receipt[]>([]);
  const [query, setQuery] = useState('');
  const [pendingFile, setPendingFile] = useState<CapturedReceiptFile | null>(
    null,
  );
  const [problem, setProblem] = useState<ReceiptUiProblem | null>(null);
  const [busy, setBusy] = useState(false);

  const request = useRef(0);
  const loadList = useCallback(
    async (q: string) => {
      const latest = ++request.current;
      const trimmed = q.trim();
      try {
        const rows =
          initialSpendId !== undefined
            ? await repo.receiptsForSpend(initialSpendId)
            : trimmed
            ? await repo.searchReceipts(trimmed)
            : await repo.receipts();
        if (latest !== request.current) return;
        const needle = trimmed.toLowerCase();
        setItems(
          initialSpendId !== undefined && needle
            ? rows.filter(row =>
                [row.title, row.category, row.merchant, row.note].some(v =>
                  v?.toLowerCase().includes(needle),
                ),
              )
            : rows,
        );
      } catch {
        if (latest === request.current) setProblem('unavailable');
      }
    },
    [repo, initialSpendId],
  );

  useEffect(() => {
    let live = true;
    ent
      .tier()
      .then(t => {
        if (live) setTier(t);
      })
      .catch(() => {
        if (live) setTier('free');
      });
    return () => {
      live = false;
    };
  }, [ent]);

  useEffect(() => {
    if (tier === 'loading' || tier === 'free') {
      return;
    }
    let live = true;
    loadList(query).catch(() => {});
    const unsub = subscribe(area => {
      if (area === 'ledger' && live) {
        loadList(query).catch(() => {});
      }
    });
    return () => {
      live = false;
      request.current += 1;
      unsub();
    };
  }, [tier, query, loadList, subscribe]);

  const captureFromCamera = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    try {
      const file = await device.capturePhoto();
      if (file) {
        setPendingFile(file);
      }
    } catch (e) {
      setProblem(
        e instanceof ReceiptCameraDenied ? 'cameraDenied' : 'unavailable',
      );
    } finally {
      setBusy(false);
    }
  }, [device]);

  const pickFromGallery = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    try {
      const file = await device.pickPhoto();
      if (file) {
        setPendingFile(file);
      }
    } catch {
      setProblem('unavailable');
    } finally {
      setBusy(false);
    }
  }, [device]);

  const discardPending = useCallback(async () => {
    if (pendingFile) {
      await device.deleteFile(pendingFile.filePath).catch(() => false);
      setPendingFile(null);
    }
    setProblem(null);
  }, [pendingFile, device]);

  const saveDraft = useCallback(
    async (draft: SaveReceiptDraft): Promise<boolean> => {
      if (!pendingFile) {
        setProblem('unavailable');
        return false;
      }
      const title = draft.title.trim();
      if (!title) {
        setProblem('titleRequired');
        return false;
      }
      const warranty = draft.warrantyUntil?.trim() ?? '';
      if (warranty && !isValidIsoDate(warranty)) {
        setProblem('invalidWarranty');
        return false;
      }
      setBusy(true);
      setProblem(null);
      try {
        const res = await repo.saveReceipt({
          spendId: draft.spendId ?? initialSpendId ?? null,
          title,
          merchant: draft.merchant?.trim() || null,
          amountPaise: draft.amountPaise ?? null,
          category: draft.category || null,
          warrantyUntil: warranty || null,
          note: draft.note?.trim() || null,
          filePath: pendingFile.filePath,
          fileSizeBytes: pendingFile.fileSizeBytes,
        });
        if ('problems' in res) {
          setProblem(
            res.problems.includes('TitleMissing')
              ? 'titleRequired'
              : 'saveFailed',
          );
          return false;
        }
        setPendingFile(null);
        await loadList(query);
        return true;
      } catch {
        setProblem('saveFailed');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [pendingFile, initialSpendId, repo, loadList, query],
  );

  const shareItem = useCallback(
    async (item: Receipt, chooserTitle: string) => {
      setProblem(null);
      if (
        !(await device
          .shareReceipt(item.filePath, chooserTitle)
          .catch(() => false))
      ) {
        setProblem('shareFailed');
      }
    },
    [device],
  );

  const deleteItem = useCallback(
    async (id: number) => {
      setBusy(true);
      try {
        const res = await repo.deleteReceipt(id);
        if (
          !res.deleted ||
          !res.filePath ||
          !(await device.deleteFile(res.filePath).catch(() => false))
        ) {
          setProblem('deleteFailed');
        } else {
          setProblem(null);
        }
        await loadList(query);
      } catch {
        setProblem('deleteFailed');
      } finally {
        setBusy(false);
      }
    },
    [repo, device, loadList, query],
  );

  return {
    tier,
    items,
    query,
    setQuery,
    pendingFile,
    problem,
    setProblem,
    busy,
    captureFromCamera,
    pickFromGallery,
    discardPending,
    saveDraft,
    shareItem,
    deleteItem,
  };
}
