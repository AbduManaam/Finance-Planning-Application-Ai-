import NativePayPlanGoogleSignIn, {
  type Spec,
} from '../specs/NativePayPlanGoogleSignIn';
import type { AuthGateway, AuthResult, Session } from './gateway';

/**
 * PayPlan's OAuth web client (Google Cloud project payplan-517208). The ID
 * token is issued for this client so the backend can verify it. A client ID
 * is public; the client secret never enters the app or the repository.
 */
export const GOOGLE_WEB_CLIENT_ID =
  '571474804601-a6m67pu2cdlo997v5g2cuaerfm8osab3.apps.googleusercontent.com';

export type GoogleTokenProvider = (
  nonce: string,
) => Promise<AuthResult<Session>>;

/**
 * Requests a Google ID token from Android Credential Manager bound to a
 * server-issued single-use `nonce`. Never logs tokens or nonces.
 */
export async function requestGoogleIdToken(
  nonce: string,
  native: Pick<Spec, 'signIn'> | null | undefined = NativePayPlanGoogleSignIn,
): Promise<AuthResult<Session>> {
  if (native == null) {
    return { ok: false, reason: 'unavailable' };
  }
  const cleanNonce = nonce.trim();
  if (!cleanNonce) {
    return { ok: false, reason: 'google_failed' };
  }
  const r = await native
    .signIn(GOOGLE_WEB_CLIENT_ID, cleanNonce)
    .catch(() => null);
  if (!r || (r.status === 'ok' && !r.idToken?.trim())) {
    return { ok: false, reason: 'google_failed' };
  }
  switch (r.status) {
    case 'ok':
      return {
        ok: true,
        value: { method: 'google', account: r.email, idToken: r.idToken },
      };
    case 'cancelled':
    case 'busy':
      return { ok: false, reason: 'cancelled' };
    case 'no_account':
      return { ok: false, reason: 'no_google_account' };
    default:
      return { ok: false, reason: 'google_failed' };
  }
}

/**
 * Real "Sign in with Google" through Android Credential Manager. Phone sign-in
 * stays with `base`. Without the native module (tests, other hosts) Google
 * sign-in is unavailable.
 */
export function withGoogleSignIn(
  base: AuthGateway,
  native: Pick<Spec, 'signIn'> | null | undefined = NativePayPlanGoogleSignIn,
): AuthGateway {
  return {
    ...base,
    signInWithGoogle: async (nonce = ''): Promise<AuthResult<Session>> => {
      if (native == null) {
        return { ok: false, reason: 'unavailable' };
      }
      const r = await native
        .signIn(GOOGLE_WEB_CLIENT_ID, nonce)
        .catch(() => null);
      if (!r || (r.status === 'ok' && !r.idToken?.trim())) {
        return { ok: false, reason: 'google_failed' };
      }
      switch (r.status) {
        case 'ok':
          return {
            ok: true,
            value: { method: 'google', account: r.email, idToken: r.idToken },
          };
        case 'cancelled':
        case 'busy':
          return { ok: false, reason: 'cancelled' };
        case 'no_account':
          return { ok: false, reason: 'no_google_account' };
        default:
          return { ok: false, reason: 'google_failed' };
      }
    },
  };
}
