import { useCallback, useRef, useState } from 'react';
import {
  createAuthClient,
  requestGoogleIdToken,
  type AuthClient,
  type GoogleTokenProvider,
  type UserProfile,
} from '../../../core/auth';
import {
  mapAuthClientError,
  type AuthErrorKey,
  type MappedAuthError,
} from './useSignIn';

export interface UseLinkGoogleOptions {
  client?: AuthClient;
  googleProvider?: GoogleTokenProvider;
  onLinked?: (profile: UserProfile) => void;
}

export type LinkGoogleResult =
  | { ok: true; profile: UserProfile }
  | { ok: false; error: MappedAuthError };

/**
 * Reusable authenticated Google linking hook for Account settings (B11.3 -> B11.4).
 *
 * 1. Requests a single-use challenge from `POST /v1/account/link-google/nonce`.
 * 2. Obtains a Google ID token bound to `challenge.nonce`.
 * 3. Submits `{ consent: true, current_password, id_token, challenge_id }` to
 *    `POST /v1/account/link-google`.
 */
export function useLinkGoogle(options: UseLinkGoogleOptions = {}) {
  const clientRef = useRef<AuthClient | null>(options.client ?? null);
  if (!clientRef.current) {
    clientRef.current = createAuthClient();
  }
  const client = options.client ?? clientRef.current;
  const googleProvider = options.googleProvider ?? requestGoogleIdToken;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MappedAuthError | null>(null);

  const linkGoogle = useCallback(
    async (
      currentPassword: string,
      consent: boolean,
    ): Promise<LinkGoogleResult> => {
      if (!consent) {
        const mapped: MappedAuthError = { key: 'consent_required' };
        setError(mapped);
        return { ok: false, error: mapped };
      }
      if (currentPassword.length === 0) {
        const mapped: MappedAuthError = { key: 'password_required' };
        setError(mapped);
        return { ok: false, error: mapped };
      }
      setBusy(true);
      setError(null);
      try {
        const challenge = await client.linkGoogleNonce();
        const g = await googleProvider(challenge.nonce);
        if (!g.ok) {
          const reason = g.reason as AuthErrorKey;
          const mapped: MappedAuthError = {
            key:
              reason === 'cancelled' ||
              reason === 'unavailable' ||
              reason === 'no_google_account' ||
              reason === 'google_failed' ||
              reason === 'network'
                ? reason
                : 'google_failed',
          };
          if (reason !== 'cancelled') {
            setError(mapped);
          }
          return { ok: false, error: mapped };
        }
        const idToken = g.value.idToken?.trim();
        if (!idToken) {
          const mapped: MappedAuthError = { key: 'google_failed' };
          setError(mapped);
          return { ok: false, error: mapped };
        }
        const profile = await client.linkGoogle({
          consent: true,
          current_password: currentPassword,
          id_token: idToken,
          challenge_id: challenge.challenge_id,
        });
        options.onLinked?.(profile);
        return { ok: true, profile };
      } catch (err) {
        const mapped = mapAuthClientError(err);
        setError(mapped);
        return { ok: false, error: mapped };
      } finally {
        setBusy(false);
      }
    },
    [client, googleProvider, options],
  );

  return {
    busy,
    error,
    clearError: useCallback(() => setError(null), []),
    linkGoogle,
  };
}
