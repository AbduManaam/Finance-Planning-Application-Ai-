import React from 'react';
import ReactTestRenderer, { act as rtlAct } from 'react-test-renderer';
import {
  AuthClientError,
  type AuthClient,
  type AuthSessionStorage,
  type DeletionResponse,
  type GoogleTokenProvider,
  type StoredSession,
  type UserProfile,
} from '../../core/auth';
import {
  mapDeleteAccountError,
  useDeleteAccount,
} from './hooks/useDeleteAccount';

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

jest.mock('../../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: {
    call: jest.fn(async () => JSON.stringify({ ok: true, result: true })),
    onChanged: jest.fn(),
  },
}));

const PASSWORD_SESSION: StoredSession = {
  accessToken: 'access-del-1',
  refreshToken: 'refresh-del-1',
  sessionId: 'sess-del-1',
  expiresAt: '2026-12-30T00:00:00Z',
  authMethod: 'password',
};

const GOOGLE_SESSION: StoredSession = {
  ...PASSWORD_SESSION,
  authMethod: 'google',
};

const PASSWORD_PROFILE: UserProfile = {
  id: 'usr-1',
  email: 'user@example.com',
  email_verified: true,
  preferred_locale: 'en',
  auth_methods: { password: true, google_linked: false },
  created_at: '2026-12-01T00:00:00Z',
};

const GOOGLE_PROFILE: UserProfile = {
  ...PASSWORD_PROFILE,
  auth_methods: { password: false, google_linked: true },
};

const DELETION_RES: DeletionResponse = {
  deletion_request_id: 'del-req-123',
  status: 'queued',
  due_at: '2027-01-24T00:00:00Z',
};

function makeStorage(
  initial: StoredSession | null = PASSWORD_SESSION,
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

function makeClient(overrides: Partial<AuthClient> = {}): AuthClient {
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
    logout: jest.fn(),
    logoutAll: jest.fn(),
    listSessions: jest.fn(),
    revokeSession: jest.fn(),
    getProfile: jest.fn(async () => PASSWORD_PROFILE),
    updateProfile: jest.fn(),
    linkGoogleNonce: jest.fn(),
    linkGoogle: jest.fn(),
    deleteAccountNonce: jest.fn(async () => ({
      challenge_id: 'ch-del-1',
      nonce: 'nonce-del-1',
      expires_in: 300,
    })),
    deleteAccount: jest.fn(async () => DELETION_RES),
    authenticatedRequest: jest.fn(),
    ...overrides,
  };
}

async function mountHook(opts: Parameters<typeof useDeleteAccount>[0]) {
  let latest!: ReturnType<typeof useDeleteAccount>;
  function Harness() {
    latest = useDeleteAccount(opts);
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

describe('mapDeleteAccountError', () => {
  it('maps deletion error codes cleanly', () => {
    expect(mapDeleteAccountError(new Error('oops'))).toEqual({
      key: 'unknown',
    });
    expect(
      mapDeleteAccountError(
        new AuthClientError({
          kind: 'network',
          code: 'NETWORK_ERROR',
          message: 'offline',
        }),
      ),
    ).toEqual({ key: 'network' });
    expect(
      mapDeleteAccountError(
        new AuthClientError({
          kind: 'api',
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'bad pass',
        }),
      ),
    ).toEqual({ key: 'invalid_credentials' });
    expect(
      mapDeleteAccountError(
        new AuthClientError({
          kind: 'api',
          status: 401,
          code: 'INVALID_GOOGLE_TOKEN',
          message: 'bad google',
        }),
      ),
    ).toEqual({ key: 'google_failed' });
    expect(
      mapDeleteAccountError(
        new AuthClientError({
          kind: 'api',
          status: 403,
          code: 'ACCOUNT_BLOCKED',
          message: 'blocked',
        }),
      ),
    ).toEqual({ key: 'account_blocked' });
    expect(
      mapDeleteAccountError(
        new AuthClientError({
          kind: 'api',
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'invalid',
        }),
      ),
    ).toEqual({ key: 'validation_error' });
    expect(
      mapDeleteAccountError(
        new AuthClientError({
          kind: 'api',
          status: 429,
          code: 'RATE_LIMITED',
          message: 'limit',
          retryAfterSeconds: 30,
        }),
      ),
    ).toEqual({ key: 'rate_limited', retryAfterSeconds: 30 });
    expect(
      mapDeleteAccountError(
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

describe('useDeleteAccount', () => {
  it('deletes password account with confirm=true, clears tokens, preserves local DB by default', async () => {
    const storage = makeStorage(PASSWORD_SESSION);
    const client = makeClient();
    const eraseLocalData = jest.fn(async () => true);
    const onAccountDeleted = jest.fn();

    const h = await mountHook({
      client,
      storage,
      eraseLocalData,
      onAccountDeleted,
    });
    expect(h.get().signedIn).toBe(true);
    expect(h.get().authMethods).toEqual({
      password: true,
      google_linked: false,
    });

    let res: DeletionResponse | null = null;
    await rtlAct(async () => {
      res = await h.get().deleteAccount({
        currentPassword: 'MySecretPass1!',
        confirm: false,
        wipeLocalData: false,
      });
    });
    expect(res).toBeNull();
    expect(h.get().error).toEqual({ key: 'confirm_required' });

    await rtlAct(async () => {
      res = await h.get().deleteAccount({
        currentPassword: '',
        confirm: true,
        wipeLocalData: false,
      });
    });
    expect(res).toBeNull();
    expect(h.get().error).toEqual({ key: 'password_required' });

    await rtlAct(async () => {
      res = await h.get().deleteAccount({
        currentPassword: 'MySecretPass1!',
        confirm: true,
        wipeLocalData: false,
      });
    });
    expect(res).toEqual(DELETION_RES);
    expect(client.deleteAccount).toHaveBeenCalledWith({
      confirm: true,
      current_password: 'MySecretPass1!',
    });
    expect(storage.current).toBeNull();
    expect(eraseLocalData).not.toHaveBeenCalled();
    expect(h.get().localDataWiped).toBe(false);
    expect(h.get().signedIn).toBe(false);
    expect(onAccountDeleted).toHaveBeenCalledTimes(1);
    await h.unmount();
  });

  it('deletes Google-only account via /delete/nonce + Google proof and wipes local DB when requested', async () => {
    const storage = makeStorage(GOOGLE_SESSION);
    const client = makeClient({
      getProfile: jest.fn(async () => GOOGLE_PROFILE),
    });
    const googleProvider: GoogleTokenProvider = jest.fn(async nonce => {
      expect(nonce).toBe('nonce-del-1');
      return {
        ok: true as const,
        value: {
          method: 'google' as const,
          email: 'user@example.com',
          idToken: 'google-del-id-token',
        },
      };
    });
    const eraseLocalData = jest.fn(async () => true);

    const h = await mountHook({
      client,
      storage,
      googleProvider,
      eraseLocalData,
    });
    expect(h.get().authMethods).toEqual({
      password: false,
      google_linked: true,
    });

    await rtlAct(async () => {
      await h.get().deleteAccount({
        proofMethod: 'google',
        confirm: true,
        wipeLocalData: true,
      });
    });

    expect(client.deleteAccountNonce).toHaveBeenCalledTimes(1);
    expect(client.deleteAccount).toHaveBeenCalledWith({
      confirm: true,
      google_id_token: 'google-del-id-token',
      challenge_id: 'ch-del-1',
    });
    expect(eraseLocalData).toHaveBeenCalledTimes(1);
    expect(h.get().localDataWiped).toBe(true);
    expect(storage.current).toBeNull();
    await h.unmount();
  });

  it('keeps local session and surfaces error when credentials or network fail', async () => {
    const storage = makeStorage(PASSWORD_SESSION);
    const client = makeClient({
      deleteAccount: jest.fn(async () => {
        throw new AuthClientError({
          kind: 'api',
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'wrong password',
        });
      }),
    });
    const h = await mountHook({ client, storage });

    await rtlAct(async () => {
      await h.get().deleteAccount({
        currentPassword: 'WrongPass1!',
        confirm: true,
        wipeLocalData: true,
      });
    });

    expect(h.get().error).toEqual({ key: 'invalid_credentials' });
    expect(storage.current).not.toBeNull();
    expect(h.get().deletedResult).toBeNull();
    await h.unmount();
  });
});
