import { useCallback, useEffect, useState } from 'react';
import {
  onStoreChanged as appOnStoreChanged,
  store as appStore,
  type PayPlanStore,
  type StoreArea,
} from '../../../core/store';

/** An onboarding step the user skipped and can finish from Home (FR-79). */
export type SetupItem = 'about_you' | 'goals';

/**
 * The skipped optional steps: about you (age band and occupation both
 * unanswered) and goals (none yet). Fixed costs cannot be skipped. The list
 * follows the store, so finishing a step removes it.
 */
export function useFinishSetup(
  store: Pick<PayPlanStore, 'profile' | 'goals'> = appStore,
  onStoreChanged: (
    listener: (area: StoreArea) => void,
  ) => () => void = appOnStoreChanged,
): SetupItem[] {
  const [items, setItems] = useState<SetupItem[]>([]);

  const load = useCallback(async () => {
    try {
      const [profile, goals] = await Promise.all([
        store.profile(),
        store.goals(),
      ]);
      const next: SetupItem[] = [];
      if (profile && profile.ageBand === null && profile.occupation === null) {
        next.push('about_you');
      }
      if (goals.length === 0) {
        next.push('goals');
      }
      setItems(next);
    } catch {
      // The list is a reminder; a read failure just hides it.
      setItems([]);
    }
  }, [store]);

  useEffect(() => {
    load();
    return onStoreChanged(area => {
      if (area === 'profile' || area === 'inputs') {
        load();
      }
    });
  }, [load, onStoreChanged]);

  return items;
}
