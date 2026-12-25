import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AuthClientError,
  createEnvironmentAuthClient,
  nativeAuthSessionStorage,
  requestGoogleIdToken,
  type AuthClient,
  type AuthMethodsSummary,
  type AuthSessionStorage,
  type DeletionResponse,
  type GoogleTokenProvider,
} from '../../../core/auth';
import { store } from '../../../core/store';

export type DeleteProofMethod = 'password' | 'google';

export type DeleteAccountErrorKey =
  | 'confirm_required'
  | 'password_required'
  | 'invalid_credentials'
  | 'google_failed'
  | 'account_blocked'
  | 'validation_error'
  | 'rate_limited'
  | 'network'
  | 'service_unavailable'
  | 'unauthorized'
  | 'unknown';

export interface MappedDeleteAccountError {
  key: DeleteAccountErrorKey;
  retryAfterSeconds?: number;
}

const TERMINAL_AUTH_CODES = new Set([
  'UNAUTHORIZED',
  'TOKEN_REVOKED',
  'TOKEN_EXPIRED',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'INVALID_REFRESH_TOKEN',
  'TOKEN_REUSE_DETECTED',
]);

/** Maps backend/network errors during DELETE /v1/account to localized error keys. */
export function mapDeleteAccountError(err: unknown): MappedDeleteAccountError {
  if (!(err instanceof AuthClientError)) {
    return { key: 'unknown' };
  }
  if (err.kind === 'network') {
    return { key: 'network' };
  }
  switch (err.code) {
    case 'INVALID_CREDENTIALS':
      return { key: 'invalid_credentials' };
    case 'INVALID_GOOGLE_TOKEN':
      return { key: 'google_failed' };
    case 'ACCOUNT_BLOCKED':
      return { key: 'account_blocked' };
    case 'VALIDATION_ERROR':
      return { key: 'validation_error' };
    case 'RATE_LIMITED':
      return {
        key: 'rate_limited',
        retryAfterSeconds: err.retryAfterSeconds,
      };
    case 'SERVICE_UNAVAILABLE':
      return { key: 'service_unavailable' };
    default:
      if (err.kind === 'unauthenticated' || TERMINAL_AUTH_CODES.has(err.code)) {
        return { key: 'unauthorized' };
      }
      if (err.status >= 500) {
        return { key: 'service_unavailable' };
      }
      return { key: 'unknown' };
  }
}

export interface UseDeleteAccountOptions {
  client?: AuthClient;
  storage?: AuthSessionStorage;
  googleProvider?: GoogleTokenProvider;
  eraseLocalData?: () => Promise<boolean>;
  onAccountDeleted?: () => void;
  autoLoad?: boolean;
}

export interface DeleteAccountSubmitInput {
  proofMethod?: DeleteProofMethod;
  currentPassword?: string;
  confirm: boolean;
  wipeLocalData: boolean;
}

/** Handles authenticated DELETE /v1/account (password or Google nonce proof) & conditional local wipe. */
export function useDeleteAccount(options: UseDeleteAccountOptions = {}) {
  const storage = options.storage ?? nativeAuthSessionStorage;
  const googleProvider = options.googleProvider ?? requestGoogleIdToken;
  const customEraseLocalData = options.eraseLocalData;
  const onAccountDeleted = options.onAccountDeleted;
  const autoLoad = options.autoLoad ?? true;

  const clientRef = useRef<AuthClient | null>(options.client ?? null);
  if (!clientRef.current) {
    clientRef.current = createEnvironmentAuthClient({ storage });
  }
  const client = options.client ?? clientRef.current;

  const [loading, setLoading] = useState(autoLoad);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [authMethods, setAuthMethods] = useState<AuthMethodsSummary>({
    password: false,
    google_linked: false,
  });
  const [error, setError] = useState<MappedDeleteAccountError | null>(null);
  const [deletedResult, setDeletedResult] = useState<DeletionResponse | null>(
    null,
  );
  const [localDataWiped, setLocalDataWiped] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const stored = await storage.loadSession();
      if (!stored) {
        setSignedIn(false);
        setAuthMethods({ password: false, google_linked: false });
        return;
      }
      setSignedIn(true);
      setAuthMethods({
        password: stored.authMethod === 'password',
        google_linked: stored.authMethod === 'google',
      });
      try {
        const profile = await client.getProfile();
        setAuthMethods(profile.auth_methods);
      } catch (err) {
        const mapped = mapDeleteAccountError(err);
        if (mapped.key === 'unauthorized' || mapped.key === 'account_blocked') {
          await storage.clearSession();
          setSignedIn(false);
          setError(mapped);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [client, storage]);

  useEffect(() => {
    if (autoLoad) {
      load().catch(() => {});
    }
  }, [autoLoad, load]);

  const deleteAccount = useCallback(
    async (
      input: DeleteAccountSubmitInput,
    ): Promise<DeletionResponse | null> => {
      if (!input.confirm) {
        setError({ key: 'confirm_required' });
        return null;
      }
      const method: DeleteProofMethod =
        input.proofMethod ??
        (authMethods.password || !authMethods.google_linked
          ? 'password'
          : 'google');

      if (method === 'password' && !(input.currentPassword ?? '').length) {
        setError({ key: 'password_required' });
        return null;
      }

      setBusy(true);
      setError(null);
      try {
        let res: DeletionResponse;
        if (method === 'password') {
          res = await client.deleteAccount({
            confirm: true,
            current_password: input.currentPassword,
          });
        } else {
          const challenge = await client.deleteAccountNonce();
          const g = await googleProvider(challenge.nonce);
          if (!g.ok) {
            if (g.reason !== 'cancelled') {
              setError({
                key: g.reason === 'network' ? 'network' : 'google_failed',
              });
            }
            return null;
          }
          const idToken = g.value.idToken?.trim();
          if (!idToken) {
            setError({ key: 'google_failed' });
            return null;
          }
          res = await client.deleteAccount({
            confirm: true,
            google_id_token: idToken,
            challenge_id: challenge.challenge_id,
          });
        }

        await storage.clearSession();
        let wiped = false;
        if (input.wipeLocalData) {
          const erase = customEraseLocalData ?? (() => store.deleteAllData());
          wiped = (await erase()) === true;
        }
        setLocalDataWiped(wiped);
        setSignedIn(false);
        setDeletedResult(res);
        onAccountDeleted?.();
        return res;
      } catch (err) {
        const mapped = mapDeleteAccountError(err);
        if (mapped.key === 'unauthorized') {
          await storage.clearSession();
          setSignedIn(false);
        }
        setError(mapped);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [
      authMethods.google_linked,
      authMethods.password,
      client,
      customEraseLocalData,
      googleProvider,
      onAccountDeleted,
      storage,
    ],
  );

  return {
    loading,
    busy,
    signedIn,
    authMethods,
    error,
    deletedResult,
    localDataWiped,
    load,
    deleteAccount,
  };
}
