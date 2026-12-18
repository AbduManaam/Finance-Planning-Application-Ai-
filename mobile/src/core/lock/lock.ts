/** The lock's native entry point; the TurboModule in the app, a fake in tests. */
export interface LockTransport {
  isAvailable(): boolean;
  isLocked(): boolean;
  authenticate(title: string): Promise<boolean>;
  onLockChanged(listener: (locked: boolean) => void): { remove(): void };
  isPrivacyScreenEnabled?(): boolean;
  setPrivacyScreen?(enabled: boolean): void;
  getThemeMode?(): string;
  setThemeMode?(mode: string): void;
}
