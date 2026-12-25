import { AuthClientError } from './types';
import type { AuthClient } from './client';

/**
 * Sign-in (FR-1). Login is only needed for cloud backup, restore and paid
 * plans; the app works fully without it. Google sign-in uses Android
 * Credential Manager (google.ts) and account auth uses the backend HTTP
 * client when a valid backend URL is configured.
 */

export type AuthFailure =
  /** No sign-in backend is configured for this build. */
  | 'unavailable'
  | 'cancelled'
  /** The phone has no Google account to sign in with. */
  | 'no_google_account'
  /** Google sign-in failed for another reason (setup, Play services). */
  | 'google_failed'
  | 'network'
  | 'invalid_phone'
  | 'wrong_code'
  | 'code_expired'
  | 'too_many_attempts';

export type AuthResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: AuthFailure };

export interface Session {
  method: 'google' | 'phone';
  /** The Google account the user picked, when known. */
  account?: string;
  /** Google's signed ID token, for the backend to verify (ADR-0006). Never log or store it in plain text. */
  idToken?: string;
}

export interface OtpRequest {
  /** Opaque id the backend returns; sent back with the code. */
  requestId: string;
  /** Seconds before "Resend code" is allowed. */
  resendAfterSeconds: number;
}

export interface AuthGateway {
  signInWithGoogle(nonce?: string): Promise<AuthResult<Session>>;
  /** Legacy OTP contract kept unavailable (phone OTP removed in B11.2). */
  requestOtp(phone: string): Promise<AuthResult<OtpRequest>>;
  verifyOtp(requestId: string, code: string): Promise<AuthResult<Session>>;
}

/** True for a 10-digit Indian mobile number (starts with 6, 7, 8 or 9). */
export function isIndianMobile(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(phone);
}

/** Fallback gateway when no backend URL is configured: every call says "unavailable". */
export const unavailableGateway: AuthGateway = {
  signInWithGoogle: async () => ({ ok: false, reason: 'unavailable' }),
  requestOtp: async () => ({ ok: false, reason: 'unavailable' }),
  verifyOtp: async () => ({ ok: false, reason: 'unavailable' }),
};

/**
 * Fallback AuthClient used when no valid backend URL is configured.
 * Preserves offline-first planning (FR-1) without making network calls.
 */
export function createUnavailableAuthClient(): AuthClient {
  const fail = async (): Promise<never> => {
    throw new AuthClientError({
      kind: 'api',
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Account backend is not configured.',
    });
  };
  return {
    register: fail,
    verifyEmail: fail,
    resendVerification: fail,
    forgotPassword: fail,
    resetPassword: fail,
    login: fail,
    googleNonce: fail,
    googleLogin: fail,
    refresh: fail,
    logout: fail,
    logoutAll: fail,
    listSessions: fail,
    revokeSession: fail,
    getProfile: fail,
    updateProfile: fail,
    linkGoogleNonce: fail,
    linkGoogle: fail,
    deleteAccountNonce: fail,
    deleteAccount: fail,
    authenticatedRequest: fail,
  };
}

/**
 * @deprecated Legacy test fixture only; never wired into release or runtime auth.
 */
export const devPreviewGateway: AuthGateway = {
  signInWithGoogle: async () => ({ ok: true, value: { method: 'google' } }),
  requestOtp: async phone =>
    isIndianMobile(phone)
      ? { ok: true, value: { requestId: 'dev', resendAfterSeconds: 30 } }
      : { ok: false, reason: 'invalid_phone' },
  verifyOtp: async (_requestId, code) =>
    code === '123456'
      ? { ok: true, value: { method: 'phone' } }
      : { ok: false, reason: 'wrong_code' },
};
