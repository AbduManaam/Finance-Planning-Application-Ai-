import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AuthClientError,
  createEnvironmentAuthClient,
  nativeAuthSessionStorage,
  requestGoogleIdToken,
  type AuthClient,
  type AuthLocale,
  type AuthSessionStorage,
  type GoogleTokenProvider,
  type SessionSummary,
  type UserProfile,
} from '../../../core/auth';

export type { AuthLocale, SessionSummary } from '../../../core/auth';

export type AccountErrorKey =
  | 'session_not_found'
  | 'rate_limited'
  | 'network'
  | 'service_unavailable'
  | 'unauthorized'
  | 'account_blocked'
  | 'invalid_credentials'
  | 'google_already_linked'
  | 'email_mismatch'
  | 'google_failed'
  | 'consent_required'
  | 'password_required'
  | 'unknown';

export interface MappedAccountError {
  key: AccountErrorKey;
  retryAfterSeconds?: number;
}

export type AccountNoticeKey = 'linkGoogleSuccess' | 'sessionRevokedNotice';

const TERMINAL_AUTH_CODES = new Set([
  'UNAUTHORIZED',
  'TOKEN_REVOKED',
  'TOKEN_EXPIRED',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'INVALID_REFRESH_TOKEN',
  'TOKEN_REUSE_DETECTED',
]);

/** Maps backend/network errors to localized account error keys without leaking secrets. */
export function mapAccountError(err: unknown): MappedAccountError {
  if (!(err instanceof AuthClientError)) {
    return { key: 'unknown' };
  }
  if (err.kind === 'network') {
    return { key: 'network' };
  }
  if (err.kind === 'unauthenticated' || TERMINAL_AUTH_CODES.has(err.code)) {
    return { key: 'unauthorized' };
  }
  switch (err.code) {
    case 'SESSION_NOT_FOUND':
      return { key: 'session_not_found' };
    case 'RATE_LIMITED':
      return {
        key: 'rate_limited',
        retryAfterSeconds: err.retryAfterSeconds,
      };
    case 'ACCOUNT_BLOCKED':
      return { key: 'account_blocked' };
    case 'INVALID_CREDENTIALS':
      return { key: 'invalid_credentials' };
    case 'GOOGLE_ALREADY_LINKED':
      return { key: 'google_already_linked' };
    case 'EMAIL_MISMATCH':
      return { key: 'email_mismatch' };
    case 'INVALID_GOOGLE_TOKEN':
      return { key: 'google_failed' };
    case 'SERVICE_UNAVAILABLE':
      return { key: 'service_unavailable' };
    default:
      if (err.status >= 500) {
        return { key: 'service_unavailable' };
      }
      return { key: 'unknown' };
  }
}

export interface UseAccountOptions {
  client?: AuthClient;
  storage?: AuthSessionStorage;
  googleProvider?: GoogleTokenProvider;
  onSignedOut?: () => void;
  autoLoad?: boolean;
}

/** Account profile, preferred language, Google linking, active sessions & logout hook (B11.4). */
export function useAccount(options: UseAccountOptions = {}) {
  const storage = options.storage ?? nativeAuthSessionStorage;
  const googleProvider = options.googleProvider ?? requestGoogleIdToken;
  const onSignedOut = options.onSignedOut;
  const autoLoad = options.autoLoad ?? true;

  const clientRef = useRef<AuthClient | null>(options.client ?? null);
  if (!clientRef.current) {
    clientRef.current = createEnvironmentAuthClient({ storage });
  }
  const client = options.client ?? clientRef.current;

  const [loading, setLoading] = useState(autoLoad);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [error, setError] = useState<MappedAccountError | null>(null);
  const [notice, setNotice] = useState<AccountNoticeKey | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const stored = await storage.loadSession();
      if (!stored) {
        setSignedIn(false);
        setCurrentSessionId(null);
        setProfile(null);
        setSessions([]);
        return;
      }
      setCurrentSessionId(stored.sessionId);
      const [prof, sessRes] = await Promise.all([
        client.getProfile(),
        client.listSessions(),
      ]);
      setProfile(prof);
      setSessions(sessRes.sessions);
      setSignedIn(true);
    } catch (err) {
      const mapped = mapAccountError(err);
      if (mapped.key === 'unauthorized' || mapped.key === 'account_blocked') {
        await storage.clearSession();
        setSignedIn(false);
        setProfile(null);
        setSessions([]);
        onSignedOut?.();
      }
      setError(mapped);
    } finally {
      setLoading(false);
    }
  }, [client, onSignedOut, storage]);

  useEffect(() => {
    if (autoLoad) {
      load().catch(() => {});
    }
  }, [autoLoad, load]);

  const updateLocale = useCallback(
    async (locale: AuthLocale) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const updated = await client.updateProfile({
          preferred_locale: locale,
        });
        setProfile(updated);
      } catch (err) {
        setError(mapAccountError(err));
      } finally {
        setBusy(false);
      }
    },
    [client],
  );

  const linkGoogle = useCallback(
    async (currentPassword: string, consent: boolean): Promise<boolean> => {
      if (!consent) {
        setError({ key: 'consent_required' });
        return false;
      }
      if (currentPassword.length === 0) {
        setError({ key: 'password_required' });
        return false;
      }
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const challenge = await client.linkGoogleNonce();
        const g = await googleProvider(challenge.nonce);
        if (!g.ok) {
          if (g.reason !== 'cancelled') {
            setError({
              key: g.reason === 'network' ? 'network' : 'google_failed',
            });
          }
          return false;
        }
        const idToken = g.value.idToken?.trim();
        if (!idToken) {
          setError({ key: 'google_failed' });
          return false;
        }
        const updated = await client.linkGoogle({
          consent: true,
          current_password: currentPassword,
          id_token: idToken,
          challenge_id: challenge.challenge_id,
        });
        setProfile(updated);
        setNotice('linkGoogleSuccess');
        return true;
      } catch (err) {
        setError(mapAccountError(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [client, googleProvider],
  );

  const revokeSession = useCallback(
    async (sessionId: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      const isCurrent =
        sessionId === currentSessionId ||
        sessions.some(s => s.id === sessionId && s.is_current);
      try {
        await client.revokeSession(sessionId);
        if (isCurrent) {
          await storage.clearSession();
          setSignedIn(false);
          setProfile(null);
          setSessions([]);
          onSignedOut?.();
          return;
        }
        setSessions(prev => prev.filter(s => s.id !== sessionId));
        setNotice('sessionRevokedNotice');
      } catch (err) {
        const mapped = mapAccountError(err);
        if (mapped.key === 'session_not_found') {
          setSessions(prev => prev.filter(s => s.id !== sessionId));
        }
        setError(mapped);
      } finally {
        setBusy(false);
      }
    },
    [client, currentSessionId, onSignedOut, sessions, storage],
  );

  const logout = useCallback(async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await client.logout();
    } catch {
      await storage.clearSession();
    } finally {
      setSignedIn(false);
      setProfile(null);
      setSessions([]);
      setBusy(false);
      onSignedOut?.();
    }
  }, [client, onSignedOut, storage]);

  const logoutAll = useCallback(async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await client.logoutAll();
    } catch {
      // Always wipe local auth tokens on logout-all even if offline/server fails, preserving local financial data.
      await storage.clearSession();
    } finally {
      setSignedIn(false);
      setProfile(null);
      setSessions([]);
      setBusy(false);
      onSignedOut?.();
    }
  }, [client, onSignedOut, storage]);

  return {
    loading,
    busy,
    signedIn,
    profile,
    sessions,
    error,
    notice,
    load,
    updateLocale,
    linkGoogle,
    revokeSession,
    logout,
    logoutAll,
  };
}
