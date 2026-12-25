import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/** Encrypted backend auth session fields stored in Android Keystore. */
export interface StoredAuthSession {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  expiresAt: string;
  authMethod: string;
}

/**
 * Hardware-backed Android Keystore storage for backend auth tokens and the
 * persistent canonical lowercase UUIDv4 installation identifier. Never stores
 * or touches on-device financial SQLCipher data.
 */
export interface Spec extends TurboModule {
  getOrCreateInstallationId(): Promise<string>;
  saveSession(session: StoredAuthSession): Promise<void>;
  loadSession(): Promise<StoredAuthSession | null>;
  clearSession(): Promise<void>;
}

export default TurboModuleRegistry.get<Spec>('PayPlanAuthStorage');
