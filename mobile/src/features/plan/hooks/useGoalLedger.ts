import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onStoreChanged,
  store as appStore,
  StoreError,
  type Goal,
  type GoalContribution,
  type GoalCycleSummary,
  type GoalLedgerProblem,
  type StoreArea,
} from '../../../core/store';
import { usePlan } from './usePlan';

export type LedgerMode = 'record' | 'withdraw';

export type GoalLedgerUiProblem = GoalLedgerProblem | 'AmountInvalid';

export interface GoalLedgerState {
  loading: boolean;
  busy: boolean;
  entries: GoalContribution[];
  cycleSummary: GoalCycleSummary | null;
  reversedIds: ReadonlySet<number>;
  problem: GoalLedgerUiProblem | null;
  duplicateNotice: boolean;
  clearFeedback(): void;
  submit(
    mode: LedgerMode,
    amountPaise: number | null,
    note?: string,
  ): Promise<boolean>;
  reverse(entryId: number, note?: string): Promise<boolean>;
  reload(): Promise<void>;
}

function makeKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Coordinates authoritative goal savings ledger writes (record savings,
 * withdraw, reverse/undo) and history queries while staying within Free tier
 * and triggering Plan/Home/Roadmap/Ask/Insights refreshes via store events.
 */
export function useGoalLedger(
  goal: Goal | null,
  subscribe?: (listener: (area: StoreArea) => void) => () => void,
): GoalLedgerState {
  const plan = usePlan();
  const { store, reload: reloadPlan } = plan;
  const [entries, setEntries] = useState<GoalContribution[]>([]);
  const [cycleSummary, setCycleSummary] = useState<GoalCycleSummary | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<GoalLedgerUiProblem | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState(false);

  const pendingRef = useRef(false);
  const submitKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const goalId = goal?.id ?? null;

  const load = useCallback(async () => {
    if (goalId === null || goalId <= 0) {
      setEntries([]);
      setCycleSummary(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [history, cycle] = await Promise.all([
        store.goalContributions(goalId, 100),
        store.currentCycleGoalSaved(goalId),
      ]);
      setEntries(history);
      setCycleSummary(cycle);
    } catch (e) {
      if (!(e instanceof StoreError)) {
        throw e;
      }
    } finally {
      setLoading(false);
    }
  }, [goalId, store]);

  useEffect(() => {
    setProblem(null);
    setDuplicateNotice(false);
    submitKeyRef.current = null;
    load().catch(() => {});
  }, [load]);

  const watch = subscribe ?? (store === appStore ? onStoreChanged : undefined);
  useEffect(() => {
    if (!watch || goalId === null) {
      return undefined;
    }
    return watch(area => {
      if (area === 'inputs' || area === 'ledger') {
        load().catch(() => {});
      }
    });
  }, [watch, goalId, load]);

  const reversedIds = useMemo(() => {
    const ids = new Set<number>();
    for (const e of entries) {
      if (e.reversedEntryId !== null) {
        ids.add(e.reversedEntryId);
      }
    }
    return ids;
  }, [entries]);

  const clearFeedback = useCallback(() => {
    setProblem(null);
    setDuplicateNotice(false);
  }, []);

  const submit = useCallback(
    async (
      mode: LedgerMode,
      amountPaise: number | null,
      note?: string,
    ): Promise<boolean> => {
      if (goalId === null || goalId <= 0 || pendingRef.current) {
        return false;
      }
      if (amountPaise === null) {
        setProblem('AmountInvalid');
        setDuplicateNotice(false);
        return false;
      }
      if (amountPaise <= 0) {
        setProblem('AmountNotPositive');
        setDuplicateNotice(false);
        return false;
      }
      const cleanNote = note?.trim() || null;
      const sig = `${mode}:${goalId}:${amountPaise}:${cleanNote ?? ''}`;
      if (submitKeyRef.current?.sig !== sig) {
        submitKeyRef.current = { sig, key: makeKey(mode) };
      }
      const idempotencyKey = submitKeyRef.current.key;

      pendingRef.current = true;
      setBusy(true);
      setProblem(null);
      setDuplicateNotice(false);
      try {
        const res =
          mode === 'record'
            ? await store.recordGoalSaving({
                goalId,
                amountPaise,
                note: cleanNote,
                idempotencyKey,
              })
            : await store.recordGoalWithdrawal({
                goalId,
                amountPaise,
                note: cleanNote,
                idempotencyKey,
              });
        if ('problem' in res) {
          setProblem(res.problem);
          submitKeyRef.current = null;
          return false;
        }
        submitKeyRef.current = null;
        if ('duplicate' in res) {
          setDuplicateNotice(true);
          await load();
          return false;
        }
        await Promise.all([load(), reloadPlan()]);
        return true;
      } catch (e) {
        if (e instanceof StoreError) {
          setProblem('GoalNotFound');
          return false;
        }
        throw e;
      } finally {
        pendingRef.current = false;
        setBusy(false);
      }
    },
    [goalId, store, load, reloadPlan],
  );

  const reverse = useCallback(
    async (entryId: number, note?: string): Promise<boolean> => {
      if (goalId === null || pendingRef.current) {
        return false;
      }
      pendingRef.current = true;
      setBusy(true);
      setProblem(null);
      setDuplicateNotice(false);
      try {
        const res = await store.reverseGoalContribution({
          entryId,
          note: note?.trim() || null,
          idempotencyKey: `undo-${entryId}`,
        });
        if ('problem' in res) {
          setProblem(res.problem);
          return false;
        }
        if ('duplicate' in res) {
          setDuplicateNotice(true);
          await load();
          return false;
        }
        await Promise.all([load(), reloadPlan()]);
        return true;
      } catch (e) {
        if (e instanceof StoreError) {
          setProblem('EntryNotFound');
          return false;
        }
        throw e;
      } finally {
        pendingRef.current = false;
        setBusy(false);
      }
    },
    [goalId, store, load, reloadPlan],
  );

  return {
    loading,
    busy,
    entries,
    cycleSummary,
    reversedIds,
    problem,
    duplicateNotice,
    clearFeedback,
    submit,
    reverse,
    reload: load,
  };
}
