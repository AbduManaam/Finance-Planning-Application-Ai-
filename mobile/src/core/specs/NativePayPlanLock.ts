import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native binding to the app lock (FR-3, ADR-0007): the phone's own unlock
 * prompt and whether an unlock is due. Implemented in Kotlin by
 * PayPlanLockModule. Whether the lock is turned on lives in the profile.
 */
export interface Spec extends TurboModule {
  /** False if the phone has no screen lock: the app lock cannot be turned on. */
  isAvailable(): boolean;
  /** True when the app was just started or has been away for a minute or more. */
  isLocked(): boolean;
  /** True when Android FLAG_SECURE hides app content in Recent Apps switcher. */
  isPrivacyScreenEnabled(): boolean;
  /** Controls Android FLAG_SECURE to mask Recent Apps snapshots. */
  setPrivacyScreen(enabled: boolean): void;
  /** Returns saved appearance theme preference: 'system' | 'light' | 'dark'. */
  getThemeMode(): string;
  /** Saves appearance theme preference: 'system' | 'light' | 'dark'. */
  setThemeMode(mode: string): void;
  /** Shows the phone's unlock prompt; true if the user passed it. */
  authenticate(title: string): Promise<boolean>;
  /** Fires whenever an unlock becomes due or is done. */
  readonly onLockChanged: CodegenTypes.EventEmitter<boolean>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('PayPlanLock');
