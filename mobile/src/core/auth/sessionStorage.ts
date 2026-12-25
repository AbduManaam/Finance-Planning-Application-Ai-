import NativePayPlanAuthStorage from '../specs/NativePayPlanAuthStorage';
import type { BackendAuthMethod, StoredSession } from './types';

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Storage contract for encrypted auth session tokens and installation ID. */
export interface AuthSessionStorage {
  getOrCreateInstallationId(): Promise<string>;
  saveSession(session: StoredSession): Promise<void>;
  loadSession(): Promise<StoredSession | null>;
  clearSession(): Promise<void>;
}

/** Validates canonical lowercase UUIDv4 required by backend `device_id`. */
export function isCanonicalUuidV4(value: string): boolean {
  return UUID_V4_RE.test(value);
}

/** Native Android Keystore-backed session storage bridge. */
export const nativeAuthSessionStorage: AuthSessionStorage = {
  async getOrCreateInstallationId(): Promise<string> {
    if (!NativePayPlanAuthStorage) {
      throw new Error('PayPlanAuthStorage native module is unavailable');
    }
    const id = (await NativePayPlanAuthStorage.getOrCreateInstallationId())
      .trim()
      .toLowerCase();
    if (!isCanonicalUuidV4(id)) {
      throw new Error('Invalid installation UUIDv4 from native storage');
    }
    return id;
  },

  async saveSession(session: StoredSession): Promise<void> {
    if (!NativePayPlanAuthStorage) {
      throw new Error('PayPlanAuthStorage native module is unavailable');
    }
    await NativePayPlanAuthStorage.saveSession(session);
  },

  async loadSession(): Promise<StoredSession | null> {
    if (!NativePayPlanAuthStorage) {
      return null;
    }
    const raw = await NativePayPlanAuthStorage.loadSession();
    if (!raw || !raw.accessToken || !raw.refreshToken || !raw.sessionId) {
      return null;
    }
    const authMethod: BackendAuthMethod =
      raw.authMethod === 'google' ? 'google' : 'password';
    return {
      accessToken: raw.accessToken,
      refreshToken: raw.refreshToken,
      sessionId: raw.sessionId,
      expiresAt: raw.expiresAt,
      authMethod,
    };
  },

  async clearSession(): Promise<void> {
    if (!NativePayPlanAuthStorage) {
      return;
    }
    await NativePayPlanAuthStorage.clearSession();
  },
};
