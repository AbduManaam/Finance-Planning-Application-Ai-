import type { LockTransport } from '../core/lock';

/** The part of the store the lock needs. */
export interface LockSettingStore {
  setAppLock(enabled: boolean): Promise<null>;
}

/** What turning the lock on returned. */
export type EnableResult = 'enabled' | 'no_screen_lock' | 'not_confirmed';

/**
 * App lock rules (FR-3). The app is gated only when the user turned the lock
 * on and an unlock is due. Turning it on needs a phone screen lock and one
 * successful unlock first, so nobody locks themselves out; turning it off is
 * always allowed.
 */
export function createAppLockController(
  lock: LockTransport,
  store: LockSettingStore,
) {
  return {
    /** True while money screens must stay hidden behind the lock screen. */
    isGated: (lockEnabled: boolean, locked: boolean) => lockEnabled && locked,

    unlock: (title: string): Promise<boolean> => lock.authenticate(title),

    enable: async (title: string): Promise<EnableResult> => {
      if (!lock.isAvailable()) {
        return 'no_screen_lock';
      }
      if (!(await lock.authenticate(title))) {
        return 'not_confirmed';
      }
      await store.setAppLock(true);
      lock.setPrivacyScreen?.(true);
      return 'enabled';
    },

    disable: async (): Promise<void> => {
      await store.setAppLock(false);
      lock.setPrivacyScreen?.(false);
    },
  };
}

export type AppLockController = ReturnType<typeof createAppLockController>;
