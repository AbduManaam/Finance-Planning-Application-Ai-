import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AuthClientError,
  createEnvironmentAuthClient,
  nativeAuthSessionStorage,
  requestGoogleIdToken,
  type AuthClient,
  type AuthGateway,
  type AuthLocale,
  type AuthSessionStorage,
  type GoogleTokenProvider,
} from '../../../core/auth';

export type AuthMode =
  | 'signIn'
  | 'register'
  | 'verifyEmail'
  | 'forgotPassword'
  | 'resetPassword';

export type AuthErrorKey =
  | 'unavailable'
  | 'cancelled'
  | 'no_google_account'
  | 'google_failed'
  | 'network'
  | 'invalid_email'
  | 'invalid_password'
  | 'password_required'
  | 'token_required'
  | 'invalid_credentials'
  | 'email_not_verified'
  | 'account_link_required'
  | 'google_already_linked'
  | 'email_mismatch'
  | 'consent_required'
  | 'account_blocked'
  | 'invalid_token'
  | 'validation_error'
  | 'password_reuse'
  | 'rate_limited'
  | 'service_unavailable'
  | 'unknown';

export interface MappedAuthError {
  key: AuthErrorKey;
  retryAfterSeconds?: number;
}

export type AuthNoticeKey =
  | 'registerNotice'
  | 'forgotNotice'
  | 'verifiedNotice'
  | 'resetSuccessNotice'
  | 'resendNotice';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Normalises email input for canonical backend submission. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Checks basic email syntax and backend 320-char bound. */
export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  return email.length > 0 && email.length <= 320 && EMAIL_RE.test(email);
}

/** Checks 10..128 Unicode code-point password policy for register/reset. */
export function isValidNewPassword(password: string): boolean {
  const len = [...password].length;
  return len >= 10 && len <= 128;
}

function readQueryParam(query: string, key: string): string | null {
  for (const part of query.split('&')) {
    const eq = part.indexOf('=');
    if (eq < 0) {
      continue;
    }
    try {
      if (decodeURIComponent(part.slice(0, eq)) === key) {
        return decodeURIComponent(part.slice(eq + 1));
      }
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Extracts a verification or reset token from a pasted URL fragment (`#token=...`),
 * query string (`?token=...`), or raw token string.
 */
export function extractTokenInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const hashIdx = trimmed.indexOf('#');
  if (hashIdx >= 0) {
    const fromHash = readQueryParam(trimmed.slice(hashIdx + 1), 'token');
    if (fromHash) {
      return fromHash.trim();
    }
  }
  const queryIdx = trimmed.indexOf('?');
  if (queryIdx >= 0) {
    const fromQuery = readQueryParam(trimmed.slice(queryIdx + 1), 'token');
    if (fromQuery) {
      return fromQuery.trim();
    }
  }
  return trimmed;
}

/** Maps backend/network errors to localized i18n keys without exposing secrets. */
export function mapAuthClientError(err: unknown): MappedAuthError {
  if (!(err instanceof AuthClientError)) {
    return { key: 'unknown' };
  }
  if (err.kind === 'network') {
    return { key: 'network' };
  }
  switch (err.code) {
    case 'INVALID_CREDENTIALS':
      return { key: 'invalid_credentials' };
    case 'EMAIL_NOT_VERIFIED':
      return { key: 'email_not_verified' };
    case 'ACCOUNT_LINK_REQUIRED':
      return { key: 'account_link_required' };
    case 'GOOGLE_ALREADY_LINKED':
      return { key: 'google_already_linked' };
    case 'EMAIL_MISMATCH':
      return { key: 'email_mismatch' };
    case 'INVALID_GOOGLE_TOKEN':
      return { key: 'google_failed' };
    case 'ACCOUNT_BLOCKED':
      return { key: 'account_blocked' };
    case 'INVALID_EMAIL_ACTION':
    case 'TOKEN_EXPIRED':
      return { key: 'invalid_token' };
    case 'RATE_LIMITED':
      return {
        key: 'rate_limited',
        retryAfterSeconds: err.retryAfterSeconds,
      };
    case 'SERVICE_UNAVAILABLE':
      return { key: 'service_unavailable' };
    case 'VALIDATION_ERROR': {
      const hasReuse = err.details?.some(d => d.reason === 'password_reused');
      return { key: hasReuse ? 'password_reuse' : 'validation_error' };
    }
    default:
      if (err.status >= 500) {
        return { key: 'service_unavailable' };
      }
      return { key: 'unknown' };
  }
}

export interface UseSignInOptions {
  client?: AuthClient;
  gateway?: AuthGateway;
  googleProvider?: GoogleTokenProvider;
  storage?: AuthSessionStorage;
  preferredLocale?: AuthLocale;
}

/** State and actions for email/password sign-in, register, verify, and recovery. */
export function useSignIn(
  onSignedIn: () => void,
  options: UseSignInOptions = {},
) {
  const clientRef = useRef<AuthClient | null>(options.client ?? null);
  if (!clientRef.current) {
    clientRef.current = createEnvironmentAuthClient();
  }
  const client = options.client ?? clientRef.current;
  const storage = options.storage ?? nativeAuthSessionStorage;
  const customGateway = options.gateway;
  const customGoogleProvider = options.googleProvider;
  const acquireGoogleToken = useCallback(
    (nonce: string) => {
      if (customGoogleProvider) {
        return customGoogleProvider(nonce);
      }
      if (customGateway) {
        return customGateway.signInWithGoogle(nonce);
      }
      return requestGoogleIdToken(nonce);
    },
    [customGateway, customGoogleProvider],
  );

  const [mode, setModeRaw] = useState<AuthMode>('signIn');
  const [email, setEmailRaw] = useState('');
  const [password, setPasswordRaw] = useState('');
  const [tokenInput, setTokenInputRaw] = useState('');
  const [busy, setBusy] = useState<'google' | 'submit' | 'resend' | null>(null);
  const [error, setError] = useState<MappedAuthError | null>(null);
  const [notice, setNotice] = useState<AuthNoticeKey | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      return;
    }
    const timer = setTimeout(() => {
      setCooldownSeconds(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  const switchMode = useCallback((next: AuthMode, keepNotice = false) => {
    setModeRaw(next);
    setError(null);
    if (!keepNotice) {
      setNotice(null);
    }
  }, []);

  const setEmail = useCallback((text: string) => {
    setEmailRaw(text);
    setError(null);
  }, []);

  const setPassword = useCallback((text: string) => {
    setPasswordRaw(text);
    setError(null);
  }, []);

  const setTokenInput = useCallback((text: string) => {
    setTokenInputRaw(text);
    setError(null);
  }, []);

  const google = useCallback(async () => {
    setBusy('google');
    setError(null);
    setNotice(null);
    try {
      const challenge = await client.googleNonce();
      const r = await acquireGoogleToken(challenge.nonce);
      if (!r.ok) {
        if (r.reason !== 'cancelled') {
          const reason = r.reason as AuthErrorKey;
          setError({
            key:
              reason === 'unavailable' ||
              reason === 'no_google_account' ||
              reason === 'google_failed' ||
              reason === 'network'
                ? reason
                : 'google_failed',
          });
        }
        return;
      }
      const idToken = r.value.idToken?.trim();
      if (!idToken) {
        setError({ key: 'google_failed' });
        return;
      }
      await client.googleLogin({
        id_token: idToken,
        challenge_id: challenge.challenge_id,
        preferred_locale: options.preferredLocale,
      });
      onSignedIn();
    } catch (err) {
      const mapped = mapAuthClientError(err);
      setError(mapped);
      if (mapped.retryAfterSeconds) {
        setCooldownSeconds(mapped.retryAfterSeconds);
      }
    } finally {
      setBusy(null);
    }
  }, [acquireGoogleToken, client, onSignedIn, options.preferredLocale]);

  const submitSignIn = useCallback(async () => {
    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      setError({ key: 'invalid_email' });
      return;
    }
    if (password.length === 0) {
      setError({ key: 'password_required' });
      return;
    }
    setBusy('submit');
    setError(null);
    setNotice(null);
    try {
      await client.login({ email: cleanEmail, password });
      setPasswordRaw('');
      onSignedIn();
    } catch (err) {
      const mapped = mapAuthClientError(err);
      setError(mapped);
      if (mapped.retryAfterSeconds) {
        setCooldownSeconds(mapped.retryAfterSeconds);
      }
    } finally {
      setBusy(null);
    }
  }, [client, email, onSignedIn, password]);

  const submitRegister = useCallback(async () => {
    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      setError({ key: 'invalid_email' });
      return;
    }
    if (!isValidNewPassword(password)) {
      setError({ key: 'invalid_password' });
      return;
    }
    setBusy('submit');
    setError(null);
    setNotice(null);
    try {
      await client.register({ email: cleanEmail, password });
      setNotice('registerNotice');
      setCooldownSeconds(60);
    } catch (err) {
      const mapped = mapAuthClientError(err);
      setError(mapped);
      if (mapped.retryAfterSeconds) {
        setCooldownSeconds(mapped.retryAfterSeconds);
      }
    } finally {
      setBusy(null);
    }
  }, [client, email, password]);

  const submitVerifyEmail = useCallback(async () => {
    const token = extractTokenInput(tokenInput);
    if (!token) {
      setError({ key: 'token_required' });
      return;
    }
    if (password.length === 0) {
      setError({ key: 'password_required' });
      return;
    }
    setBusy('submit');
    setError(null);
    setNotice(null);
    try {
      await client.verifyEmail({ token, current_password: password });
      setTokenInputRaw('');
      setPasswordRaw('');
      setNotice('verifiedNotice');
      setModeRaw('signIn');
    } catch (err) {
      const mapped = mapAuthClientError(err);
      setError(mapped);
      if (mapped.retryAfterSeconds) {
        setCooldownSeconds(mapped.retryAfterSeconds);
      }
    } finally {
      setBusy(null);
    }
  }, [client, password, tokenInput]);

  const submitVerifyWithGoogle = useCallback(async () => {
    const token = extractTokenInput(tokenInput);
    if (!token) {
      setError({ key: 'token_required' });
      return;
    }
    setBusy('submit');
    setError(null);
    setNotice(null);
    try {
      const deviceId = await storage.getOrCreateInstallationId();
      const challenge = await client.googleNonce({
        device_id: deviceId,
        verification_token: token,
      });
      const r = await acquireGoogleToken(challenge.nonce);
      if (!r.ok) {
        if (r.reason !== 'cancelled') {
          const reason = r.reason as AuthErrorKey;
          setError({
            key:
              reason === 'unavailable' ||
              reason === 'no_google_account' ||
              reason === 'google_failed' ||
              reason === 'network'
                ? reason
                : 'google_failed',
          });
        }
        return;
      }
      const idToken = r.value.idToken?.trim();
      if (!idToken) {
        setError({ key: 'google_failed' });
        return;
      }
      await client.verifyEmail({
        token,
        id_token: idToken,
        challenge_id: challenge.challenge_id,
        device_id: deviceId,
      });
      setTokenInputRaw('');
      setPasswordRaw('');
      setNotice('verifiedNotice');
      setModeRaw('signIn');
    } catch (err) {
      const mapped = mapAuthClientError(err);
      setError(mapped);
      if (mapped.retryAfterSeconds) {
        setCooldownSeconds(mapped.retryAfterSeconds);
      }
    } finally {
      setBusy(null);
    }
  }, [acquireGoogleToken, client, storage, tokenInput]);

  const resendVerification = useCallback(async () => {
    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      setError({ key: 'invalid_email' });
      return;
    }
    setBusy('resend');
    setError(null);
    setNotice(null);
    try {
      await client.resendVerification({ email: cleanEmail });
      setNotice('resendNotice');
      setCooldownSeconds(60);
    } catch (err) {
      const mapped = mapAuthClientError(err);
      setError(mapped);
      if (mapped.retryAfterSeconds) {
        setCooldownSeconds(mapped.retryAfterSeconds);
      }
    } finally {
      setBusy(null);
    }
  }, [client, email]);

  const submitForgotPassword = useCallback(async () => {
    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) {
      setError({ key: 'invalid_email' });
      return;
    }
    setBusy('submit');
    setError(null);
    setNotice(null);
    try {
      await client.forgotPassword({ email: cleanEmail });
      setNotice('forgotNotice');
      setCooldownSeconds(60);
    } catch (err) {
      const mapped = mapAuthClientError(err);
      setError(mapped);
      if (mapped.retryAfterSeconds) {
        setCooldownSeconds(mapped.retryAfterSeconds);
      }
    } finally {
      setBusy(null);
    }
  }, [client, email]);

  const submitResetPassword = useCallback(async () => {
    const token = extractTokenInput(tokenInput);
    if (!token) {
      setError({ key: 'token_required' });
      return;
    }
    if (!isValidNewPassword(password)) {
      setError({ key: 'invalid_password' });
      return;
    }
    setBusy('submit');
    setError(null);
    setNotice(null);
    try {
      await client.resetPassword({ token, new_password: password });
      setTokenInputRaw('');
      setPasswordRaw('');
      setNotice('resetSuccessNotice');
      setModeRaw('signIn');
    } catch (err) {
      const mapped = mapAuthClientError(err);
      setError(mapped);
      if (mapped.retryAfterSeconds) {
        setCooldownSeconds(mapped.retryAfterSeconds);
      }
    } finally {
      setBusy(null);
    }
  }, [client, password, tokenInput]);

  return {
    mode,
    switchMode,
    email,
    setEmail,
    password,
    setPassword,
    tokenInput,
    setTokenInput,
    busy,
    error,
    notice,
    cooldownSeconds,
    google,
    submitSignIn,
    submitRegister,
    submitVerifyEmail,
    submitVerifyWithGoogle,
    resendVerification,
    submitForgotPassword,
    submitResetPassword,
  };
}
