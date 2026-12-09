import NativePayPlanStore from '../specs/NativePayPlanStore';
import { isStoreArea, PayPlanStore } from './store';
import type { StoreArea } from './types';

export * from './store';
export * from './types';

/** The app-wide store, backed by the native encrypted database. */
export const store = new PayPlanStore(NativePayPlanStore);

/** Calls `listener` whenever data in an area changes, whoever changed it. */
export function onStoreChanged(
  listener: (area: StoreArea) => void,
): () => void {
  const subscription = NativePayPlanStore.onChanged(area => {
    if (isStoreArea(area)) {
      listener(area);
    }
  });
  return () => subscription.remove();
}
