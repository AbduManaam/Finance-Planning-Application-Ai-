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
    | 'smsUnsorted'
    | 'smsTrack'
    | 'smsDontTrack'
    | 'smsIncome'
    | 'smsNotInPlan'
    | 'smsLater'
    | 'smsApplyMatch'
    | 'smsDismissUnsorted'
    | 'smsMoveToWallet'
    | 'smsUndo'
    | 'currentCycle'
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
  /** Bank SMS the parser couldn't read (FR-33). */
  unsortedItems: SmsItem[];
  unsorted: number;
  /** The first day of the current plan month, or null before the first one. */
  monthStart: string | null;
  /** The last answer that put a spend in a bucket, to say where it went. */
  lastTracked: { item: SmsItem; bucket: string } | null;
  /** The last answer failed to save. */
  failed: boolean;
}

/** What the user can answer for one item (FR-30, FR-31, FR-33, FR-35). */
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
  | { kind: 'dismissUnsorted' }
  | { kind: 'moveToWallet' }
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
    unsortedItems: [],
    unsorted: 0,
    monthStart: null,
    lastTracked: null,
    failed: false,
  });

  const load = useCallback(async () => {
    try {
      const [settings, waiting, answered, unsortedItems, cycle] =
        await Promise.all([
          store.smsSettings(),
          store.smsWaiting(),
          store.smsAnswered(),
          store.smsUnsorted ? store.smsUnsorted() : Promise.resolve([]),
          store.currentCycle(),
        ]);
      const order = (i: SmsItem) => (i.status === 'pending' ? 0 : 1);
      setState(s => ({
        ...s,
        loading: false,
        waiting: [...waiting].sort((a, b) => order(a) - order(b)),
        answered,
        unsortedItems,
        unsorted: settings.unsorted,
        monthStart: cycle?.start ?? null,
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
          case 'dismissUnsorted':
            await store.smsDismissUnsorted(item.id);
            break;
          case 'moveToWallet':
            await store.smsMoveToWallet(item.id);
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
      setState(s => ({
        ...s,
        failed: false,
        lastTracked:
          a.kind === 'track' ? { item, bucket: a.bucket.name } : null,
      }));
      await load();
      return true;
    },
    [store, load],
  );

  /** Waiting items from before the current plan month: they can't change it. */
  const older =
    state.monthStart === null
      ? []
      : state.waiting.filter(i => i.sentOn < state.monthStart!);

  /** "Don't track" for every older item, at the user's tap; false if one failed. */
  const skipOlder = async (): Promise<boolean> => {
    let ok = true;
    for (const item of older) {
      ok = (await answer(item, { kind: 'dontTrack', always: false })) && ok;
    }
    return ok;
  };

  return { ...state, older, answer, skipOlder, reload: load };
}
