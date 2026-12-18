import { useEffect, useMemo, useState } from 'react';
import { lock, type LockTransport } from '../../../core/lock';
import { store } from '../../../core/store';
import {
  createAppLockController,
  type LockSettingStore,
} from '../../../domain/lock';

/**
 * Lock state for the app shell (FR-3). `gated` is true while the lock screen
 * must cover everything; pass the profile's `appLockEnabled`.
 */
export function useAppLock(
  lockEnabled: boolean,
  transport: LockTransport = lock,
  settings: LockSettingStore = store,
) {
  const [locked, setLocked] = useState(() => transport.isLocked());
  const controller = useMemo(
    () => createAppLockController(transport, settings),
    [transport, settings],
  );

  useEffect(() => {
    const subscription = transport.onLockChanged(setLocked);
    // The state may have changed between the first render and subscribing.
    setLocked(transport.isLocked());
    return () => subscription.remove();
  }, [transport]);

  return {
    gated: controller.isGated(lockEnabled, locked),
    unlock: controller.unlock,
    enable: controller.enable,
    disable: controller.disable,
    privacyScreenEnabled: () => transport.isPrivacyScreenEnabled?.() ?? true,
    setPrivacyScreen: (enabled: boolean) =>
      transport.setPrivacyScreen?.(enabled),
  };
}
