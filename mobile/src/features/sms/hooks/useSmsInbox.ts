import { useCallback, useEffect, useState } from 'react';
import { smsDevice, type SmsDevice } from '../../../core/sms';
import {
  onStoreChanged,
  store as appStore,
  StoreError,
  type BucketKind,
  type PayPlanStore,
  type SmsItem,
  type StoreArea,
} from '../../../core/store';

export type { SmsItem } from '../../../core/store';

/** What the review list needs from outside; real modules in the app, fakes in tests. */
export interface SmsInboxDeps {
  store: Pick<
    PayPlanStore,
    | 'smsSettings'
    | 'smsWaiting'
    | 'smsAnswered'
    | 'smsTrack'
    | 'smsDontTrack'
    | 'smsIncome'
    | 'smsNotInPlan'
    | 'smsLater'
    | 'smsApplyMatch'
    | 'smsUndo'
  >;
  device: Pick<SmsDevice, 'catchUp' | 'clearNotifications'>;
  subscribe: (listener: (area: StoreArea) => void) => () => void;
}

const defaults: SmsInboxDeps = {
  store: appStore,
  device: smsDevice,
  subscribe: onStoreChanged,
};

export interface SmsInboxState {
  loading: boolean;
  /** Pending first, then "Ask me later"; newest first within each. */
  waiting: SmsItem[];
  /** Recent answers, for undo. */
  answered: SmsItem[];
  unsorted: number;
  /** The last answer failed to save. */
  failed: boolean;
}

/** What the user can answer for one item (FR-30, FR-31). */
export type SmsAnswer =
  | {
      kind: 'track';
      bucket: { name: string; kind: BucketKind };
      category: string | null;
    }
  | { kind: 'dontTrack'; always: boolean }
  | { kind: 'income'; incomeSourceId: number }
  | { kind: 'notInPlan'; always: boolean }
  | { kind: 'later' }
  | { kind: 'applyMatch' }
  | { kind: 'undo' };

/**
 * The bank SMS review list (UC-2, FR-27–FR-31). Every change to the plan is
 * one of the user's answers here; nothing is added by itself.
 */
export function useSmsInbox(deps: SmsInboxDeps = defaults) {
  const { store, device, subscribe } = deps;
  const [state, setState] = useState<SmsInboxState>({
    loading: true,
    waiting: [],
    answered: [],
    unsorted: 0,
    failed: false,
  });

  const load = useCallback(async () => {
    try {
      const [settings, waiting, answered] = await Promise.all([
        store.smsSettings(),
        store.smsWaiting(),
        store.smsAnswered(),
      ]);
      const order = (i: SmsItem) => (i.status === 'pending' ? 0 : 1);
      setState(s => ({
        ...s,
        loading: false,
        waiting: [...waiting].sort((a, b) => order(a) - order(b)),
        answered,
        unsorted: settings.unsorted,
      }));
    } catch (e) {
      if (!(e instanceof StoreError)) {
        throw e;
      }
      setState(s => ({ ...s, loading: false, failed: true }));
    }
  }, [store]);

  useEffect(() => {
    device.clearNotifications();
    load();
    // New SMS may have arrived while the app was closed (FR-78).
    device
      .catchUp()
      .then(n => (n > 0 ? load() : undefined))
      .catch(() => {});
    return subscribe(area => {
      if (area === 'sms') {
        load();
      }
    });
  }, [device, load, subscribe]);

  /** Saves one answer; false when it could not be saved. */
  const answer = useCallback(
    async (item: SmsItem, a: SmsAnswer): Promise<boolean> => {
      try {
        switch (a.kind) {
          case 'track':
            await store.smsTrack(item.id, a.bucket, a.category);
            break;
          case 'dontTrack':
            await store.smsDontTrack(item.id, a.always);
            break;
          case 'income':
            await store.smsIncome(item.id, a.incomeSourceId);
            break;
          case 'notInPlan':
            await store.smsNotInPlan(item.id, a.always);
            break;
          case 'later':
            await store.smsLater(item.id);
            break;
          case 'applyMatch':
            await store.smsApplyMatch(item.id);
            break;
          case 'undo':
            await store.smsUndo(item.id);
            break;
        }
      } catch (e) {
        if (!(e instanceof StoreError)) {
          throw e;
        }
        // `rejected`: answered meanwhile (for example from the notification);
        // the list is read again and shows where it stands.
        await load();
        setState(s => ({ ...s, failed: e.code !== 'rejected' }));
        return false;
      }
      setState(s => ({ ...s, failed: false }));
      await load();
      return true;
    },
    [store, load],
  );

  return { ...state, answer, reload: load };
}
