import React from 'react';
import ReactTestRenderer, { act as rtlAct } from 'react-test-renderer';
import {
  AuthClientError,
  type AuthClient,
  type AuthSessionStorage,
  type GoogleTokenProvider,
  type SessionSummary,
  type StoredSession,
  type UserProfile,
} from '../../core/auth';
import { mapAccountError, useAccount } from './hooks/useAccount';

jest.mock('../../core/specs/NativePayPlanAuthStorage', () => ({
  __esModule: true,
  default: {
    getOrCreateInstallationId: jest.fn(
      async () => '11111111-2222-4333-8444-abcdef123456',
    ),
    saveSession: jest.fn(async () => {}),
    loadSession: jest.fn(async () => null),
    clearSession: jest.fn(async () => {}),
  },
}));

jest.mock('../../core/specs/NativePayPlanGoogleSignIn', () => ({
  __esModule: true,
  default: {
    signIn: jest.fn(async () => ({ status: 'cancelled' })),
  },
}));

const BASE_SESSION: StoredSession = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  sessionId: 'sess-1',
  expiresAt: '2026-12-30T00:00:00Z',
  authMethod: 'password',
};

const BASE_PROFILE: UserProfile = {
  id: 'usr-1',
  email: 'user@example.com',
  email_verified: true,
  preferred_locale: 'en',
  auth_methods: { password: true, google_linked: false },
  created_at: '2026-12-01T00:00:00Z',
};

const SESSIONS: SessionSummary[] = [
  {
    id: 'sess-1',
    device_id: 'dev-1',
    platform: 'android',
    app_version: '1.0.0',
    auth_method: 'password',
    created_at: '2026-12-20T00:00:00Z',
    last_refreshed_at: '2026-12-25T00:00:00Z',
    expires_at: '2027-01-20T00:00:00Z',
    is_current: true,
  },
  {
    id: 'sess-2',
    device_id: 'dev-2',
    platform: 'android',
    app_version: '1.0.0',
    auth_method: 'google',
    created_at: '2026-12-19T00:00:00Z',
    last_refreshed_at: '2026-12-24T00:00:00Z',
    expires_at: '2027-01-19T00:00:00Z',
    is_current: false,
  },
];

function makeStorage(
  initial: StoredSession | null = BASE_SESSION,
): AuthSessionStorage & { current: StoredSession | null } {
  return {
    current: initial ? { ...initial } : null,
    async getOrCreateInstallationId() {
      return '11111111-2222-4333-8444-abcdef123456';
    },
    async saveSession(session) {
      this.current = { ...session };
    },
    async loadSession() {
      return this.current ? { ...this.current } : null;
    },
    async clearSession() {
      this.current = null;
    },
  };
}

function makeMockClient(overrides: Partial<AuthClient> = {}): AuthClient {
  return {
    register: jest.fn(),
    login: jest.fn(),
    verifyEmail: jest.fn(),
    resendVerification: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    googleNonce: jest.fn(),
    googleLogin: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(async () => {}),
    logoutAll: jest.fn(async () => {}),
    listSessions: jest.fn(async () => ({ sessions: SESSIONS })),
    revokeSession: jest.fn(async () => {}),
    getProfile: jest.fn(async () => BASE_PROFILE),
    updateProfile: jest.fn(async req => ({
      ...BASE_PROFILE,
      preferred_locale: req.preferred_locale,
    })),
    linkGoogleNonce: jest.fn(async () => ({
      challenge_id: 'ch-link-1',
      nonce: 'nonce-link-1',
      expires_in: 300,
    })),
    linkGoogle: jest.fn(async () => ({
      ...BASE_PROFILE,
      auth_methods: { password: true, google_linked: true },
    })),
    deleteAccountNonce: jest.fn(),
    deleteAccount: jest.fn(),
    authenticatedRequest: jest.fn(),
    ...overrides,
  };
}

async function mountHook(opts: Parameters<typeof useAccount>[0]) {
  let latest!: ReturnType<typeof useAccount>;
  function Harness() {
    latest = useAccount(opts);
    return null;
  }
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await rtlAct(async () => {
    tree = ReactTestRenderer.create(React.createElement(Harness));
  });
  return {
    get: () => latest,
    unmount: async () => {
      await rtlAct(async () => {
        tree.unmount();
      });
    },
  };
}

describe('mapAccountError', () => {
  it('maps backend error codes and network/unauthenticated states', () => {
    expect(mapAccountError(new Error('boom'))).toEqual({ key: 'unknown' });
    expect(
      mapAccountError(
        new AuthClientError({
          kind: 'network',
          code: 'NETWORK_ERROR',
          message: 'offline',
        }),
      ),
    ).toEqual({ key: 'network' });
    expect(
      mapAccountError(
        new AuthClientError({
          kind: 'unauthenticated',
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'unauth',
        }),
      ),
    ).toEqual({ key: 'unauthorized' });
    expect(
      mapAccountError(
        new AuthClientError({
          kind: 'api',
          status: 404,
          code: 'SESSION_NOT_FOUND',
          message: 'missing',
        }),
      ),
    ).toEqual({ key: 'session_not_found' });
    expect(
      mapAccountError(
        new AuthClientError({
          kind: 'api',
          status: 429,
          code: 'RATE_LIMITED',
          message: 'slow down',
          retryAfterSeconds: 45,
        }),
      ),
    ).toEqual({ key: 'rate_limited', retryAfterSeconds: 45 });
    expect(
      mapAccountError(
        new AuthClientError({
          kind: 'api',
          status: 409,
          code: 'GOOGLE_ALREADY_LINKED',
          message: 'linked',
        }),
      ),
    ).toEqual({ key: 'google_already_linked' });
    expect(
      mapAccountError(
        new AuthClientError({
          kind: 'api',
          status: 403,
          code: 'EMAIL_MISMATCH',
          message: 'mismatch',
        }),
      ),
    ).toEqual({ key: 'email_mismatch' });
    expect(
      mapAccountError(
        new AuthClientError({
          kind: 'api',
          status: 503,
          code: 'SERVICE_UNAVAILABLE',
          message: 'down',
        }),
      ),
    ).toEqual({ key: 'service_unavailable' });
  });
});

describe('useAccount', () => {
  it('loads profile and sessions when a stored session exists', async () => {
    const storage = makeStorage();
    const client = makeMockClient();
    const h = await mountHook({ client, storage });

    expect(h.get().loading).toBe(false);
    expect(h.get().signedIn).toBe(true);
    expect(h.get().profile?.email).toBe('user@example.com');
    expect(h.get().sessions).toHaveLength(2);
    await h.unmount();
  });

  it('stays signed out cleanly when storage has no session', async () => {
    const storage = makeStorage(null);
    const client = makeMockClient();
    const h = await mountHook({ client, storage });

    expect(h.get().signedIn).toBe(false);
    expect(h.get().profile).toBeNull();
    expect(client.getProfile).not.toHaveBeenCalled();
    await h.unmount();
  });

  it('clears session and calls onSignedOut on 401/403 terminal load errors', async () => {
    const storage = makeStorage();
    const onSignedOut = jest.fn();
    const client = makeMockClient({
      getProfile: jest.fn(async () => {
        throw new AuthClientError({
          kind: 'api',
          status: 403,
          code: 'ACCOUNT_BLOCKED',
          message: 'blocked',
        });
      }),
    });
    const h = await mountHook({ client, storage, onSignedOut });

    expect(storage.current).toBeNull();
    expect(h.get().signedIn).toBe(false);
    expect(h.get().error).toEqual({ key: 'account_blocked' });
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    await h.unmount();
  });

  it('updates preferred_locale via PATCH /v1/account/profile', async () => {
    const storage = makeStorage();
    const client = makeMockClient();
    const h = await mountHook({ client, storage });

    await rtlAct(async () => {
      await h.get().updateLocale('ml');
    });

    expect(client.updateProfile).toHaveBeenCalledWith({
      preferred_locale: 'ml',
    });
    expect(h.get().profile?.preferred_locale).toBe('ml');
    await h.unmount();
  });

  it('validates consent and password before linking Google, then links cleanly', async () => {
    const storage = makeStorage();
    const client = makeMockClient();
    const googleProvider: GoogleTokenProvider = jest.fn(async () => ({
      ok: true as const,
      value: {
        method: 'google' as const,
        email: 'user@example.com',
        idToken: 'google-id-token',
      },
    }));
    const h = await mountHook({ client, storage, googleProvider });

    let ok = true;
    await rtlAct(async () => {
      ok = await h.get().linkGoogle('MyStrongPass1!', false);
    });
    expect(ok).toBe(false);
    expect(h.get().error).toEqual({ key: 'consent_required' });

    await rtlAct(async () => {
      ok = await h.get().linkGoogle('', true);
    });
    expect(ok).toBe(false);
    expect(h.get().error).toEqual({ key: 'password_required' });

    await rtlAct(async () => {
      ok = await h.get().linkGoogle('MyStrongPass1!', true);
    });
    expect(ok).toBe(true);
    expect(googleProvider).toHaveBeenCalledWith('nonce-link-1');
    expect(client.linkGoogle).toHaveBeenCalledWith({
      consent: true,
      current_password: 'MyStrongPass1!',
      id_token: 'google-id-token',
      challenge_id: 'ch-link-1',
    });
    expect(h.get().profile?.auth_methods.google_linked).toBe(true);
    expect(h.get().notice).toBe('linkGoogleSuccess');
    await h.unmount();
  });

  it('revokes remote session without signing out, and removes 404 SESSION_NOT_FOUND from list', async () => {
    const storage = makeStorage();
    const onSignedOut = jest.fn();
    const client = makeMockClient();
    const h = await mountHook({ client, storage, onSignedOut });

    await rtlAct(async () => {
      await h.get().revokeSession('sess-2');
    });
    expect(client.revokeSession).toHaveBeenCalledWith('sess-2');
    expect(h.get().sessions.map(s => s.id)).toEqual(['sess-1']);
    expect(h.get().notice).toBe('sessionRevokedNotice');
    expect(onSignedOut).not.toHaveBeenCalled();

    // Also test 404 SESSION_NOT_FOUND removes stale session & surfaces error
    const client404 = makeMockClient({
      revokeSession: jest.fn(async () => {
        throw new AuthClientError({
          kind: 'api',
          status: 404,
          code: 'SESSION_NOT_FOUND',
          message: 'gone',
        });
      }),
    });
    const h2 = await mountHook({ client: client404, storage: makeStorage() });
    await rtlAct(async () => {
      await h2.get().revokeSession('sess-2');
    });
    expect(h2.get().sessions.map(s => s.id)).toEqual(['sess-1']);
    expect(h2.get().error).toEqual({ key: 'session_not_found' });

    await h.unmount();
    await h2.unmount();
  });

  it('revoking current session clears local storage and triggers onSignedOut', async () => {
    const storage = makeStorage();
    const onSignedOut = jest.fn();
    const client = makeMockClient();
    const h = await mountHook({ client, storage, onSignedOut });

    await rtlAct(async () => {
      await h.get().revokeSession('sess-1');
    });
    expect(storage.current).toBeNull();
    expect(h.get().signedIn).toBe(false);
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    await h.unmount();
  });

  it('logout and logoutAll clear local tokens even when offline/network error occurs', async () => {
    const storage1 = makeStorage();
    const onSignedOut1 = jest.fn();
    const offlineClient = makeMockClient({
      logout: jest.fn(async () => {
        throw new AuthClientError({
          kind: 'network',
          code: 'NETWORK_ERROR',
          message: 'offline',
        });
      }),
      logoutAll: jest.fn(async () => {
        throw new AuthClientError({
          kind: 'network',
          code: 'NETWORK_ERROR',
          message: 'offline',
        });
      }),
    });
    const h1 = await mountHook({
      client: offlineClient,
      storage: storage1,
      onSignedOut: onSignedOut1,
    });
    await rtlAct(async () => {
      await h1.get().logout();
    });
    expect(storage1.current).toBeNull();
    expect(h1.get().signedIn).toBe(false);
    expect(onSignedOut1).toHaveBeenCalledTimes(1);

    const storage2 = makeStorage();
    const onSignedOut2 = jest.fn();
    const h2 = await mountHook({
      client: offlineClient,
      storage: storage2,
      onSignedOut: onSignedOut2,
    });
    await rtlAct(async () => {
      await h2.get().logoutAll();
    });
    expect(storage2.current).toBeNull();
    expect(h2.get().signedIn).toBe(false);
    expect(onSignedOut2).toHaveBeenCalledTimes(1);

    await h1.unmount();
    await h2.unmount();
  });
});
