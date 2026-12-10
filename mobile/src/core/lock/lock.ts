/** The lock's native entry point; the TurboModule in the app, a fake in tests. */
export interface LockTransport {
  isAvailable(): boolean;
  isLocked(): boolean;
  authenticate(title: string): Promise<boolean>;
  onLockChanged(listener: (locked: boolean) => void): { remove(): void };
}
