/**
 * Sign-in (FR-1). Login is only needed for cloud backup, restore and paid
 * plans; the app works fully without it. The real gateway (Google Sign-In
 * and the backend phone OTP on feat/FR-1-google-otp-auth) plugs in here.
 */

export type AuthFailure =
  /** This build has no sign-in backend yet. */
  | 'unavailable'
  | 'cancelled'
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
}

export interface OtpRequest {
  /** Opaque id the backend returns; sent back with the code. */
  requestId: string;
  /** Seconds before "Resend code" is allowed. */
  resendAfterSeconds: number;
}

export interface AuthGateway {
  signInWithGoogle(): Promise<AuthResult<Session>>;
  /** `phone` is 10 digits without +91. */
  requestOtp(phone: string): Promise<AuthResult<OtpRequest>>;
  verifyOtp(requestId: string, code: string): Promise<AuthResult<Session>>;
}

/** True for a 10-digit Indian mobile number (starts with 6, 7, 8 or 9). */
export function isIndianMobile(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(phone);
}

/** Release builds until the backend is wired: every call says "unavailable". */
export const unavailableGateway: AuthGateway = {
  signInWithGoogle: async () => ({ ok: false, reason: 'unavailable' }),
  requestOtp: async () => ({ ok: false, reason: 'unavailable' }),
  verifyOtp: async () => ({ ok: false, reason: 'unavailable' }),
};

/**
 * Debug and preview (demo) builds only, so the screens can be reviewed end
 * to end: Google succeeds, any valid number gets a code, and the code
 * "123456" verifies. Never reaches a release build.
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
