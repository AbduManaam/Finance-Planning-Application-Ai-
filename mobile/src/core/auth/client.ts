import { resolveApiBaseUrl } from './config';
import {
  nativeAuthSessionStorage,
  type AuthSessionStorage,
} from './sessionStorage';
import {
  AuthClientError,
  type ApiErrorEnvelope,
  type BackendAuthMethod,
  type DeleteAccountRequest,
  type DeletionResponse,
  type ForgotPasswordRequest,
  type GoogleLoginRequest,
  type GoogleNonceRequest,
  type GoogleNonceResponse,
  type LinkGoogleRequest,
  type LoginRequest,
  type MessageResponse,
  type RegisterRequest,
  type ResendVerificationRequest,
  type ResetPasswordRequest,
  type SessionListResponse,
  type StoredSession,
  type TokenResponse,
  type UpdateProfileRequest,
  type UserProfile,
  type VerifyEmailRequest,
} from './types';

const NEAR_EXPIRY_SKEW_MS = 30_000;

const TERMINAL_REFRESH_CODES = new Set([
  'INVALID_REFRESH_TOKEN',
  'TOKEN_REUSE_DETECTED',
  'SESSION_EXPIRED',
  'SESSION_REVOKED',
  'ACCOUNT_BLOCKED',
  'EMAIL_NOT_VERIFIED',
  'TOKEN_REVOKED',
  'UNAUTHORIZED',
]);

export interface AuthClientOptions {
  baseUrl?: string;
  isDev?: boolean;
  storage?: AuthSessionStorage;
  fetchImpl?: typeof fetch;
  appVersion?: string;
  now?: () => number;
  onSessionCleared?: (reasonCode: string) => void;
}

export interface AuthClient {
  register(req: RegisterRequest): Promise<MessageResponse>;
  verifyEmail(req: VerifyEmailRequest): Promise<MessageResponse>;
  resendVerification(req: ResendVerificationRequest): Promise<MessageResponse>;
  forgotPassword(req: ForgotPasswordRequest): Promise<MessageResponse>;
  resetPassword(req: ResetPasswordRequest): Promise<MessageResponse>;
  login(req: LoginRequest): Promise<TokenResponse>;
  googleNonce(req?: GoogleNonceRequest): Promise<GoogleNonceResponse>;
  googleLogin(req: GoogleLoginRequest): Promise<TokenResponse>;
  refresh(): Promise<StoredSession>;
  logout(): Promise<void>;
  logoutAll(): Promise<void>;
  listSessions(): Promise<SessionListResponse>;
  revokeSession(sessionId: string): Promise<void>;
  getProfile(): Promise<UserProfile>;
  updateProfile(req: UpdateProfileRequest): Promise<UserProfile>;
  linkGoogleNonce(): Promise<GoogleNonceResponse>;
  linkGoogle(req: LinkGoogleRequest): Promise<UserProfile>;
  deleteAccountNonce(): Promise<GoogleNonceResponse>;
  deleteAccount(req: DeleteAccountRequest): Promise<DeletionResponse>;
  authenticatedRequest<T>(path: string, init?: RequestInit): Promise<T>;
}

/** Creates the typed backend auth & account HTTP client with single-flight refresh. */
export function createAuthClient(options: AuthClientOptions = {}): AuthClient {
  const baseUrl = resolveApiBaseUrl(options.baseUrl, options.isDev);
  const storage = options.storage ?? nativeAuthSessionStorage;
  const fetchFn = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => Date.now());
  let inflightRefresh: Promise<StoredSession> | null = null;

  async function requestJson<T>(
    path: string,
    init: {
      method: string;
      body?: unknown;
      bearerToken?: string;
      allowEmpty?: boolean;
    },
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    let serializedBody: string | undefined;
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serializedBody = JSON.stringify(init.body);
    }
    if (init.bearerToken) {
      headers.Authorization = `Bearer ${init.bearerToken}`;
    }

    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, {
        method: init.method,
        headers,
        body: serializedBody,
      });
    } catch {
      throw new AuthClientError({
        kind: 'network',
        code: 'NETWORK_ERROR',
        message: 'Unable to reach PayPlan servers. Check your connection.',
      });
    }

    if (response.status === 204 && init.allowEmpty) {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type') ?? '';
    const text = await response.text();
    let parsed: unknown;
    if (text.length > 0) {
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new AuthClientError({
          kind: 'invalid_response',
          status: response.status,
          code: 'INVALID_RESPONSE',
          message: 'Unexpected response format from server.',
        });
      }
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new AuthClientError({
          kind: 'invalid_response',
          status: response.status,
          code: 'INVALID_RESPONSE',
          message: 'Malformed JSON response from server.',
        });
      }
    }

    if (!response.ok) {
      throw parseApiError(response, parsed);
    }

    return parsed as T;
  }

  async function persistTokens(
    tokens: TokenResponse,
    authMethod: BackendAuthMethod,
  ): Promise<StoredSession> {
    const session: StoredSession = {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      sessionId: tokens.session_id,
      expiresAt: tokens.expires_at,
      authMethod,
    };
    await storage.saveSession(session);
    return session;
  }

  async function performRefresh(
    failedAccessToken?: string,
  ): Promise<StoredSession> {
    const current = await storage.loadSession();
    if (!current) {
      throw new AuthClientError({
        kind: 'unauthenticated',
        code: 'UNAUTHENTICATED',
        message: 'No active session.',
      });
    }
    // Another concurrent caller already rotated the token while our request was in flight.
    if (failedAccessToken && current.accessToken !== failedAccessToken) {
      return current;
    }
    const deviceId = await storage.getOrCreateInstallationId();
    try {
      const rotated = await requestJson<TokenResponse>('/v1/auth/refresh', {
        method: 'POST',
        body: {
          refresh_token: current.refreshToken,
          device_id: deviceId,
        },
      });
      return await persistTokens(rotated, current.authMethod);
    } catch (err) {
      if (
        err instanceof AuthClientError &&
        TERMINAL_REFRESH_CODES.has(err.code)
      ) {
        await storage.clearSession();
        options.onSessionCleared?.(err.code);
      }
      throw err;
    }
  }

  function refreshSingleFlight(
    failedAccessToken?: string,
  ): Promise<StoredSession> {
    if (!inflightRefresh) {
      inflightRefresh = performRefresh(failedAccessToken).finally(() => {
        inflightRefresh = null;
      });
    }
    return inflightRefresh;
  }

  async function authenticatedRequest<T>(
    path: string,
    init: { method?: string; body?: unknown; allowEmpty?: boolean } = {},
  ): Promise<T> {
    let session = await storage.loadSession();
    if (!session) {
      throw new AuthClientError({
        kind: 'unauthenticated',
        code: 'UNAUTHENTICATED',
        message: 'No active session.',
      });
    }

    if (isAccessTokenNearExpiry(session.accessToken, now())) {
      session = await refreshSingleFlight(session.accessToken);
    }

    const method = init.method ?? 'GET';
    try {
      return await requestJson<T>(path, {
        method,
        body: init.body,
        bearerToken: session.accessToken,
        allowEmpty: init.allowEmpty,
      });
    } catch (err) {
      if (
        err instanceof AuthClientError &&
        err.status === 401 &&
        (err.code === 'TOKEN_EXPIRED' || err.code === 'UNAUTHORIZED')
      ) {
        const refreshed = await refreshSingleFlight(session.accessToken);
        return await requestJson<T>(path, {
          method,
          body: init.body,
          bearerToken: refreshed.accessToken,
          allowEmpty: init.allowEmpty,
        });
      }
      throw err;
    }
  }

  return {
    register: req =>
      requestJson('/v1/auth/register', { method: 'POST', body: req }),
    verifyEmail: req =>
      requestJson('/v1/auth/verify-email', { method: 'POST', body: req }),
    resendVerification: req =>
      requestJson('/v1/auth/resend-verification', {
        method: 'POST',
        body: req,
      }),
    forgotPassword: req =>
      requestJson('/v1/auth/forgot-password', { method: 'POST', body: req }),
    resetPassword: req =>
      requestJson('/v1/auth/reset-password', { method: 'POST', body: req }),

    async login(req) {
      const deviceId =
        req.device_id ?? (await storage.getOrCreateInstallationId());
      const tokens = await requestJson<TokenResponse>('/v1/auth/login', {
        method: 'POST',
        body: {
          ...req,
          device_id: deviceId,
          platform: req.platform ?? 'android',
          ...(req.app_version ?? options.appVersion
            ? { app_version: req.app_version ?? options.appVersion }
            : {}),
        },
      });
      await persistTokens(tokens, 'password');
      return tokens;
    },

    async googleNonce(req = {}) {
      const deviceId =
        req.device_id ?? (await storage.getOrCreateInstallationId());
      return requestJson('/v1/auth/google/nonce', {
        method: 'POST',
        body: {
          ...req,
          device_id: deviceId,
        },
      });
    },

    async googleLogin(req) {
      const deviceId =
        req.device_id ?? (await storage.getOrCreateInstallationId());
      const tokens = await requestJson<TokenResponse>('/v1/auth/google', {
        method: 'POST',
        body: {
          ...req,
          device_id: deviceId,
          platform: req.platform ?? 'android',
          ...(req.app_version ?? options.appVersion
            ? { app_version: req.app_version ?? options.appVersion }
            : {}),
        },
      });
      await persistTokens(tokens, 'google');
      return tokens;
    },

    refresh: refreshSingleFlight,

    async logout() {
      try {
        await authenticatedRequest<void>('/v1/auth/logout', {
          method: 'POST',
          allowEmpty: true,
        });
      } catch (err) {
        // Offline or already-expired logout still clears local tokens cleanly (04-api-authentication.md §9.5).
        if (
          !(err instanceof AuthClientError) ||
          (err.kind !== 'network' && err.status !== 401 && err.status < 500)
        ) {
          await storage.clearSession();
          options.onSessionCleared?.('LOGOUT');
          throw err;
        }
      }
      await storage.clearSession();
      options.onSessionCleared?.('LOGOUT');
    },

    async logoutAll() {
      await authenticatedRequest<void>('/v1/auth/logout-all', {
        method: 'POST',
        allowEmpty: true,
      });
      await storage.clearSession();
      options.onSessionCleared?.('LOGOUT_ALL');
    },

    listSessions: () => authenticatedRequest('/v1/auth/sessions'),
    revokeSession: sessionId =>
      authenticatedRequest(
        `/v1/auth/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: 'DELETE',
          allowEmpty: true,
        },
      ),
    getProfile: () => authenticatedRequest('/v1/account/profile'),
    updateProfile: req =>
      authenticatedRequest('/v1/account/profile', {
        method: 'PATCH',
        body: req,
      }),
    linkGoogleNonce: () =>
      authenticatedRequest('/v1/account/link-google/nonce', {
        method: 'POST',
        body: {},
      }),
    linkGoogle: req =>
      authenticatedRequest('/v1/account/link-google', {
        method: 'POST',
        body: req,
      }),
    deleteAccountNonce: () =>
      authenticatedRequest('/v1/account/delete/nonce', {
        method: 'POST',
        body: {},
      }),
    async deleteAccount(req) {
      const res = await authenticatedRequest<DeletionResponse>('/v1/account', {
        method: 'DELETE',
        body: req,
      });
      await storage.clearSession();
      options.onSessionCleared?.('ACCOUNT_DELETED');
      return res;
    },
    authenticatedRequest: (path, init) =>
      authenticatedRequest(path, {
        method: init?.method,
        body: init?.body,
      }),
  };
}

function parseApiError(response: Response, parsed: unknown): AuthClientError {
  const retryAfter = parseRetryAfter(response.headers.get('retry-after'));
  if (
    parsed &&
    typeof parsed === 'object' &&
    'error' in parsed &&
    parsed.error &&
    typeof parsed.error === 'object'
  ) {
    const env = parsed as ApiErrorEnvelope;
    return new AuthClientError({
      kind: 'api',
      status: response.status,
      code: typeof env.error.code === 'string' ? env.error.code : 'API_ERROR',
      message:
        typeof env.error.message === 'string'
          ? env.error.message
          : 'Request failed.',
      requestId:
        typeof env.error.request_id === 'string'
          ? env.error.request_id
          : undefined,
      details: Array.isArray(env.error.details) ? env.error.details : undefined,
      retryAfterSeconds: retryAfter,
    });
  }
  return new AuthClientError({
    kind: 'api',
    status: response.status,
    code: 'HTTP_ERROR',
    message: `Request failed with status ${response.status}.`,
    retryAfterSeconds: retryAfter,
  });
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) {
    return undefined;
  }
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds);
  }
  return undefined;
}

function isAccessTokenNearExpiry(token: string, nowMs: number): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return false;
  }
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const decoded =
      typeof globalThis.atob === 'function'
        ? globalThis.atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(decoded) as { exp?: unknown };
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
      return payload.exp * 1000 - nowMs <= NEAR_EXPIRY_SKEW_MS;
    }
  } catch {
    return false;
  }
  return false;
}
