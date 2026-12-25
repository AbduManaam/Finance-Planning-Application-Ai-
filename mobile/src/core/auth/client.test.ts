import {
  AuthClientError,
  createAuthClient,
  isCanonicalUuidV4,
  resolveApiBaseUrl,
  type AuthSessionStorage,
  type StoredSession,
} from './index';

const VALID_DEVICE_ID = '11111111-2222-4333-8444-abcdef123456';

function makeMemoryStorage(
  initial: StoredSession | null = null,
): AuthSessionStorage & {
  current: StoredSession | null;
  clearCount: number;
} {
  return {
    current: initial,
    clearCount: 0,
    async getOrCreateInstallationId() {
      return VALID_DEVICE_ID;
    },
    async saveSession(session) {
      this.current = { ...session };
    },
    async loadSession() {
      return this.current ? { ...this.current } : null;
    },
    async clearSession() {
      this.current = null;
      this.clearCount += 1;
    },
  };
}

function makeResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  const allHeaders = new Headers({
    'content-type': 'application/json',
    ...headers,
  });
  const text = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: allHeaders,
    text: async () => text,
  } as unknown as Response;
}

describe('resolveApiBaseUrl', () => {
  it('enforces HTTPS in release and allows loopback HTTP in dev only', () => {
    expect(resolveApiBaseUrl('https://api.payplan.in/', false)).toBe(
      'https://api.payplan.in',
    );
    expect(() => resolveApiBaseUrl('http://10.0.2.2:8080', false)).toThrow(
      'HTTPS',
    );
    expect(resolveApiBaseUrl('http://10.0.2.2:8080/', true)).toBe(
      'http://10.0.2.2:8080',
    );
  });
});

describe('isCanonicalUuidV4', () => {
  it('accepts canonical lowercase UUIDv4 and rejects uppercase or non-v4', () => {
    expect(isCanonicalUuidV4(VALID_DEVICE_ID)).toBe(true);
    expect(isCanonicalUuidV4(VALID_DEVICE_ID.toUpperCase())).toBe(false);
    expect(isCanonicalUuidV4('not-a-uuid')).toBe(false);
  });
});

describe('createAuthClient', () => {
  it('saves session on login and omits Authorization on public auth endpoints', async () => {
    const storage = makeMemoryStorage();
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock: typeof fetch = async (input, init = {}) => {
      calls.push({ url: String(input), init });
      if (String(input).endsWith('/v1/auth/register')) {
        return makeResponse(202, { message: 'Check your email' });
      }
      return makeResponse(200, {
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        token_type: 'Bearer',
        expires_in: 900,
        session_id: 'sess-1',
        expires_at: '2027-01-10T00:00:00Z',
      });
    };

    const client = createAuthClient({
      baseUrl: 'https://api.payplan.in',
      storage,
      fetchImpl: fetchMock,
      appVersion: '1.0.0',
    });

    await client.register({ email: 'u@example.com', password: 'Password123!' });
    const regHeaders = calls[0].init.headers as Record<string, string>;
    expect(regHeaders.Authorization).toBeUndefined();
    expect(regHeaders['Content-Type']).toBe('application/json');

    const tok = await client.login({
      email: 'u@example.com',
      password: 'Password123!',
    });
    expect(tok.access_token).toBe('access-1');
    expect(storage.current).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      sessionId: 'sess-1',
      expiresAt: '2027-01-10T00:00:00Z',
      authMethod: 'password',
    });
    const loginBody = JSON.parse(String(calls[1].init.body));
    expect(loginBody.device_id).toBe(VALID_DEVICE_ID);
    expect(loginBody.platform).toBe('android');
    expect(loginBody.app_version).toBe('1.0.0');
  });

  it('uses single-flight refresh for 5 concurrent 401 responses and retries all 5', async () => {
    const storage = makeMemoryStorage({
      accessToken: 'stale-access',
      refreshToken: 'refresh-1',
      sessionId: 'sess-1',
      expiresAt: '2027-01-10T00:00:00Z',
      authMethod: 'password',
    });

    let refreshCount = 0;
    const fetchMock: typeof fetch = async (input, init = {}) => {
      const url = String(input);
      const headers = (init.headers ?? {}) as Record<string, string>;
      if (url.endsWith('/v1/auth/refresh')) {
        refreshCount += 1;
        expect(headers.Authorization).toBeUndefined();
        const body = JSON.parse(String(init.body));
        expect(body).toEqual({
          refresh_token: 'refresh-1',
          device_id: VALID_DEVICE_ID,
        });
        return makeResponse(200, {
          access_token: 'fresh-access',
          refresh_token: 'refresh-2',
          token_type: 'Bearer',
          expires_in: 900,
          session_id: 'sess-1',
          expires_at: '2027-01-10T00:00:00Z',
        });
      }
      if (headers.Authorization === 'Bearer stale-access') {
        return makeResponse(401, {
          error: {
            code: 'TOKEN_EXPIRED',
            message: 'Access token expired',
            request_id: 'req-1',
          },
        });
      }
      expect(headers.Authorization).toBe('Bearer fresh-access');
      return makeResponse(200, {
        id: 'user-1',
        email: 'u@example.com',
        email_verified: true,
        preferred_locale: 'en',
        auth_methods: { password: true, google_linked: false },
        created_at: '2026-12-20T00:00:00Z',
      });
    };

    const client = createAuthClient({
      baseUrl: 'https://api.payplan.in',
      storage,
      fetchImpl: fetchMock,
    });

    const results = await Promise.all([
      client.getProfile(),
      client.getProfile(),
      client.getProfile(),
      client.getProfile(),
      client.getProfile(),
    ]);

    expect(refreshCount).toBe(1);
    expect(results).toHaveLength(5);
    expect(storage.current?.accessToken).toBe('fresh-access');
    expect(storage.current?.refreshToken).toBe('refresh-2');
  });

  it.each([
    'TOKEN_REUSE_DETECTED',
    'SESSION_REVOKED',
    'ACCOUNT_BLOCKED',
    'INVALID_REFRESH_TOKEN',
  ])('clears local tokens on terminal refresh error %s', async code => {
    const storage = makeMemoryStorage({
      accessToken: 'stale-access',
      refreshToken: 'refresh-1',
      sessionId: 'sess-1',
      expiresAt: '2027-01-10T00:00:00Z',
      authMethod: 'google',
    });
    const cleared: string[] = [];

    const fetchMock: typeof fetch = async input => {
      if (String(input).endsWith('/v1/auth/refresh')) {
        return makeResponse(401, {
          error: {
            code,
            message: 'Terminal session error',
            request_id: 'req-term',
          },
        });
      }
      return makeResponse(401, {
        error: {
          code: 'TOKEN_EXPIRED',
          message: 'Expired',
          request_id: 'req-exp',
        },
      });
    };

    const client = createAuthClient({
      baseUrl: 'https://api.payplan.in',
      storage,
      fetchImpl: fetchMock,
      onSessionCleared: reason => cleared.push(reason),
    });

    await expect(client.getProfile()).rejects.toMatchObject({
      kind: 'api',
      code,
    });
    expect(storage.current).toBeNull();
    expect(storage.clearCount).toBe(1);
    expect(cleared).toEqual([code]);
  });

  it('preserves session on 503/network/429 errors and parses Retry-After', async () => {
    const initial: StoredSession = {
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      sessionId: 'sess-1',
      expiresAt: '2027-01-10T00:00:00Z',
      authMethod: 'password',
    };
    const storage = makeMemoryStorage(initial);

    const client429 = createAuthClient({
      baseUrl: 'https://api.payplan.in',
      storage,
      fetchImpl: async () =>
        makeResponse(
          429,
          {
            error: {
              code: 'RATE_LIMITED',
              message: 'Slow down',
              request_id: 'req-429',
            },
          },
          { 'Retry-After': '42' },
        ),
    });

    await expect(client429.getProfile()).rejects.toMatchObject({
      kind: 'api',
      status: 429,
      code: 'RATE_LIMITED',
      retryAfterSeconds: 42,
    });
    expect(storage.current).toEqual(initial);

    const clientOffline = createAuthClient({
      baseUrl: 'https://api.payplan.in',
      storage,
      fetchImpl: async () => {
        throw new Error('Network request failed');
      },
    });

    await expect(clientOffline.getProfile()).rejects.toBeInstanceOf(
      AuthClientError,
    );
    expect(storage.current).toEqual(initial);
    expect(storage.clearCount).toBe(0);
  });

  it('clears local session on logout even when offline', async () => {
    const storage = makeMemoryStorage({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      sessionId: 'sess-1',
      expiresAt: '2027-01-10T00:00:00Z',
      authMethod: 'password',
    });
    const client = createAuthClient({
      baseUrl: 'https://api.payplan.in',
      storage,
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });

    await client.logout();
    expect(storage.current).toBeNull();
    expect(storage.clearCount).toBe(1);
  });
});
