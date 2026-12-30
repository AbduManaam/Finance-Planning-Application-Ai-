import NativePayPlanLock from '../specs/NativePayPlanLock';
import type { LockTransport } from './lock';

export * from './lock';

/** The app-wide lock, backed by the phone's own unlock (FR-3). */
export const lock: LockTransport = {
  isAvailable: () => NativePayPlanLock.isAvailable(),
  isLocked: () => NativePayPlanLock.isLocked(),
  authenticate: title => NativePayPlanLock.authenticate(title),
  onLockChanged: listener => NativePayPlanLock.onLockChanged(listener),
  isPrivacyScreenEnabled: () =>
    NativePayPlanLock.isPrivacyScreenEnabled?.() ?? false,
  setPrivacyScreen: enabled => NativePayPlanLock.setPrivacyScreen?.(enabled),
  getThemeMode: () => NativePayPlanLock.getThemeMode?.() ?? 'system',
  setThemeMode: mode => NativePayPlanLock.setThemeMode?.(mode),
};
