import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { smsDevice } from '../core/sms';
import { onStoreChanged, store, StoreError } from '../core/store';
import { isoDay } from '../domain/cycle';

/**
 * Bank SMS on Home (FR-27, FR-78): how many items wait, and whether to offer
 * setting tracking up. Each time the app comes to the front, SMS the
 * receiver could not see (after a restart) are read in.
 */
export function useSmsHome(): { pending: number; offerSetup: boolean } {
  const [state, setState] = useState({ pending: 0, offerSetup: false });

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const s = await store.smsSettings();
        const today = isoDay(new Date());
        if (live) {
          setState({
            pending: s.pending,
            offerSetup:
              !s.enabled && (s.askAfter === null || s.askAfter <= today),
          });
        }
        return s.enabled;
      } catch (e) {
        if (!(e instanceof StoreError)) {
          throw e;
        }
        return false;
      }
    };
    const catchUp = async () => {
      if (await load()) {
        const added = await smsDevice.catchUp().catch(() => 0);
        if (live && added > 0) await load();
      }
    };
    catchUp();
    const unsubscribe = onStoreChanged(area => {
      if (area === 'sms') {
        load();
      }
    });
    const app = AppState.addEventListener('change', next => {
      if (next === 'active') {
        catchUp();
      }
    });
    return () => {
      live = false;
      unsubscribe();
      app.remove();
    };
  }, []);

  return state;
}
