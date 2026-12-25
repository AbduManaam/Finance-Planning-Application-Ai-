import { AuthClientError } from '../../core/auth';
import {
  extractTokenInput,
  isValidEmail,
  isValidNewPassword,
  mapAuthClientError,
  normalizeEmail,
} from './hooks/useSignIn';

describe('auth helpers', () => {
  it('normalizes and validates emails', () => {
    expect(normalizeEmail('  User@Example.COM  ')).toBe('user@example.com');
    expect(isValidEmail('  User@Example.COM  ')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });

  it('validates 10..128 character passwords', () => {
    expect(isValidNewPassword('short9999')).toBe(false);
    expect(isValidNewPassword('ValidPass1!')).toBe(true);
    expect(isValidNewPassword('a'.repeat(129))).toBe(false);
  });

  it('extracts tokens from URL fragments, query params, or raw strings', () => {
    expect(
      extractTokenInput('https://payplan.in/verify#token=abc123def456'),
    ).toBe('abc123def456');
    expect(extractTokenInput('https://payplan.in/reset?token=reset789')).toBe(
      'reset789',
    );
    expect(extractTokenInput('  raw-token-xyz  ')).toBe('raw-token-xyz');
    expect(extractTokenInput('   ')).toBe('');
  });

  it('maps backend and network errors without leaking details', () => {
    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'network',
          code: 'NETWORK_ERROR',
          message: 'offline',
        }),
      ),
    ).toEqual({ key: 'network' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'bad',
        }),
      ),
    ).toEqual({ key: 'invalid_credentials' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 403,
          code: 'EMAIL_NOT_VERIFIED',
          message: 'unverified',
        }),
      ),
    ).toEqual({ key: 'email_not_verified' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 403,
          code: 'ACCOUNT_BLOCKED',
          message: 'blocked',
        }),
      ),
    ).toEqual({ key: 'account_blocked' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 429,
          code: 'RATE_LIMITED',
          message: 'slow',
          retryAfterSeconds: 45,
        }),
      ),
    ).toEqual({ key: 'rate_limited', retryAfterSeconds: 45 });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'invalid',
          details: [{ field: 'new_password', reason: 'password_reused' }],
        }),
      ),
    ).toEqual({ key: 'password_reuse' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 503,
          code: 'SERVICE_UNAVAILABLE',
          message: 'down',
        }),
      ),
    ).toEqual({ key: 'service_unavailable' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 409,
          code: 'ACCOUNT_LINK_REQUIRED',
          message: 'link',
        }),
      ),
    ).toEqual({ key: 'account_link_required' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 409,
          code: 'GOOGLE_ALREADY_LINKED',
          message: 'linked',
        }),
      ),
    ).toEqual({ key: 'google_already_linked' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 409,
          code: 'EMAIL_MISMATCH',
          message: 'mismatch',
        }),
      ),
    ).toEqual({ key: 'email_mismatch' });

    expect(
      mapAuthClientError(
        new AuthClientError({
          kind: 'api',
          status: 401,
          code: 'INVALID_GOOGLE_TOKEN',
          message: 'bad google',
        }),
      ),
    ).toEqual({ key: 'google_failed' });
  });
});
