import http from 'http';
import type { AddressInfo } from 'net';
import React from 'react';
import ReactTestRenderer, { act as rtlAct } from 'react-test-renderer';
import {
  createAuthClient,
  type AuthLocale,
  type AuthSessionStorage,
  type GoogleTokenProvider,
  type SessionSummary,
  type StoredSession,
  type UserProfile,
} from '../../core/auth';
import { I18nProvider } from '../../i18n';
import { DeleteAccountScreen } from './screens/DeleteAccountScreen';
import { MyAccountScreen } from './screens/MyAccountScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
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

const DEVICE_ID = '11111111-2222-4333-8444-abcdef123456';

async function waitForTestId(
  tree: ReactTestRenderer.ReactTestRenderer,
  testID: string,
) {
  for (let i = 0; i < 40; i += 1) {
    if (tree.root.findAllByProps({ testID }).length > 0) {
      return;
    }
    await rtlAct(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 15));
    });
  }
  throw new Error(`Timed out waiting for testID=${testID}`);
}

function makeMemoryStorage(
  initial: StoredSession | null,
): AuthSessionStorage & { current: StoredSession | null } {
  return {
    current: initial ? { ...initial } : null,
    async getOrCreateInstallationId() {
      return DEVICE_ID;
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

describe('Settings Account real HTTP integration (B11.4)', () => {
  let server: http.Server;
  let baseUrl: string;
  let profile: UserProfile;
  let sessions: SessionSummary[];
  const calls: Array<{
    method: string;
    path: string;
    auth?: string;
    body?: unknown;
  }> = [];

  beforeEach(() => {
    calls.length = 0;
    profile = {
      id: 'usr-int-1',
      email: 'int@example.com',
      email_verified: true,
      preferred_locale: 'en',
      auth_methods: { password: true, google_linked: false },
      created_at: '2026-12-01T00:00:00Z',
    };
    sessions = [
      {
        id: 'sess-int-1',
        device_id: 'dev-int-1',
        platform: 'android',
        app_version: '1.0.0',
        auth_method: 'password',
        created_at: '2026-12-20T00:00:00Z',
        last_refreshed_at: '2026-12-25T00:00:00Z',
        expires_at: '2027-01-20T00:00:00Z',
        is_current: true,
      },
      {
        id: 'sess-int-2',
        device_id: 'dev-int-2',
        platform: 'android',
        app_version: '1.0.0',
        auth_method: 'google',
        created_at: '2026-12-19T00:00:00Z',
        last_refreshed_at: '2026-12-24T00:00:00Z',
        expires_at: '2027-01-19T00:00:00Z',
        is_current: false,
      },
    ];
  });

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const body = raw ? JSON.parse(raw) : undefined;
        const path = req.url ?? '';
        const auth = req.headers.authorization;
        calls.push({ method: req.method ?? '', path, auth, body });

        const send = (status: number, payload: unknown) => {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(payload === undefined ? '' : JSON.stringify(payload));
        };

        if (auth !== 'Bearer access-int-1') {
          send(401, {
            error: {
              code: 'UNAUTHORIZED',
              message: 'unauthorized',
              request_id: 'req-1',
            },
          });
          return;
        }

        if (req.method === 'GET' && path === '/v1/account/profile') {
          send(200, profile);
          return;
        }
        if (req.method === 'PATCH' && path === '/v1/account/profile') {
          const next = (body as { preferred_locale: AuthLocale })
            .preferred_locale;
          profile = { ...profile, preferred_locale: next };
          send(200, profile);
          return;
        }
        if (req.method === 'POST' && path === '/v1/account/link-google/nonce') {
          send(200, {
            challenge_id: 'ch-int-1',
            nonce: 'nonce-int-1',
            expires_in: 300,
          });
          return;
        }
        if (req.method === 'POST' && path === '/v1/account/link-google') {
          profile = {
            ...profile,
            auth_methods: { password: true, google_linked: true },
          };
          send(200, profile);
          return;
        }
        if (req.method === 'GET' && path === '/v1/auth/sessions') {
          send(200, { sessions });
          return;
        }
        if (req.method === 'DELETE' && path.startsWith('/v1/auth/sessions/')) {
          const id = path.slice('/v1/auth/sessions/'.length);
          const before = sessions.length;
          sessions = sessions.filter(s => s.id !== id);
          if (sessions.length === before) {
            send(404, {
              error: {
                code: 'SESSION_NOT_FOUND',
                message: 'not found',
                request_id: 'req-404',
              },
            });
            return;
          }
          res.writeHead(204);
          res.end();
          return;
        }
        if (req.method === 'POST' && path === '/v1/auth/logout') {
          res.writeHead(204);
          res.end();
          return;
        }
        if (req.method === 'POST' && path === '/v1/auth/logout-all') {
          res.writeHead(204);
          res.end();
          return;
        }
        if (req.method === 'POST' && path === '/v1/account/delete/nonce') {
          send(200, {
            challenge_id: 'ch-del-int-1',
            nonce: 'nonce-del-int-1',
            expires_in: 300,
          });
          return;
        }
        if (req.method === 'DELETE' && path === '/v1/account') {
          send(202, {
            deletion_request_id: 'del-req-int-77',
            status: 'queued',
            due_at: '2027-01-24T00:00:00Z',
          });
          return;
        }
        send(404, {
          error: { code: 'NOT_FOUND', message: 'not found', request_id: 'x' },
        });
      });
    });

    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  it('exercises profile, PATCH locale, Google linking, session revocation & logout over HTTP', async () => {
    const storage = makeMemoryStorage({
      accessToken: 'access-int-1',
      refreshToken: 'refresh-int-1',
      sessionId: 'sess-int-1',
      expiresAt: '2026-12-30T00:00:00Z',
      authMethod: 'password',
    });
    const client = createAuthClient({ baseUrl, storage });
    const googleProvider: GoogleTokenProvider = jest.fn(async nonce => {
      expect(nonce).toBe('nonce-int-1');
      return {
        ok: true as const,
        value: {
          method: 'google' as const,
          email: 'int@example.com',
          idToken: 'google-int-id-token',
        },
      };
    });
    const onSignedOut = jest.fn();

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await rtlAct(async () => {
      tree = ReactTestRenderer.create(
        <I18nProvider language="en">
          <MyAccountScreen
            onBack={jest.fn()}
            onSignedOut={onSignedOut}
            accountOptions={{ client, storage, googleProvider }}
          />
        </I18nProvider>,
      );
    });

    await waitForTestId(tree, 'account-email');
    expect(
      tree.root.findByProps({ testID: 'account-email' }).props.children,
    ).toBe('int@example.com');

    // PATCH preferred_locale
    await rtlAct(async () => {
      await tree.root
        .findByProps({ testID: 'account-locale-hi' })
        .props.onPress();
    });
    expect(profile.preferred_locale).toBe('hi');

    // Link Google
    await rtlAct(async () => {
      tree.root.findByProps({ testID: 'link-google-consent' }).props.onPress();
      tree.root
        .findByProps({ testID: 'link-google-password' })
        .props.onChangeText('PassWord123!');
    });
    await rtlAct(async () => {
      await tree.root
        .findByProps({ testID: 'link-google-submit' })
        .props.onPress();
    });
    expect(profile.auth_methods.google_linked).toBe(true);

    // Revoke remote session
    await rtlAct(async () => {
      tree.root
        .findByProps({ testID: 'session-revoke-sess-int-2' })
        .props.onPress();
    });
    await rtlAct(async () => {
      await tree.root.findByProps({ testID: 'dialog-confirm' }).props.onPress();
    });
    expect(sessions.map(s => s.id)).toEqual(['sess-int-1']);

    // Logout
    await rtlAct(async () => {
      await tree.root.findByProps({ testID: 'account-logout' }).props.onPress();
    });
    expect(storage.current).toBeNull();
    expect(onSignedOut).toHaveBeenCalledTimes(1);

    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(
      expect.arrayContaining([
        'GET /v1/account/profile',
        'GET /v1/auth/sessions',
        'PATCH /v1/account/profile',
        'POST /v1/account/link-google/nonce',
        'POST /v1/account/link-google',
        'DELETE /v1/auth/sessions/sess-int-2',
        'POST /v1/auth/logout',
      ]),
    );
    const linkCall = calls.find(
      c => c.method === 'POST' && c.path === '/v1/account/link-google',
    );
    expect(linkCall?.body).toEqual({
      consent: true,
      current_password: 'PassWord123!',
      id_token: 'google-int-id-token',
      challenge_id: 'ch-int-1',
    });

    await rtlAct(async () => {
      tree.unmount();
    });
  });

  it('clears local tokens on logout-all over HTTP', async () => {
    const storage = makeMemoryStorage({
      accessToken: 'access-int-1',
      refreshToken: 'refresh-int-1',
      sessionId: 'sess-int-1',
      expiresAt: '2026-12-30T00:00:00Z',
      authMethod: 'password',
    });
    const client = createAuthClient({ baseUrl, storage });
    const onSignedOut = jest.fn();

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await rtlAct(async () => {
      tree = ReactTestRenderer.create(
        <I18nProvider language="en">
          <MyAccountScreen
            onBack={jest.fn()}
            onSignedOut={onSignedOut}
            accountOptions={{ client, storage }}
          />
        </I18nProvider>,
      );
    });

    await waitForTestId(tree, 'account-logout-all');
    await rtlAct(async () => {
      tree.root.findByProps({ testID: 'account-logout-all' }).props.onPress();
    });
    await rtlAct(async () => {
      await tree.root.findByProps({ testID: 'dialog-confirm' }).props.onPress();
    });

    expect(storage.current).toBeNull();
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    expect(
      calls.some(
        c =>
          c.method === 'POST' &&
          c.path === '/v1/auth/logout-all' &&
          c.auth === 'Bearer access-int-1',
      ),
    ).toBe(true);

    await rtlAct(async () => {
      tree.unmount();
    });
  });

  it('deletes password and Google accounts via /v1/account/delete/nonce and DELETE /v1/account over HTTP', async () => {
    // 1. Password account deletion
    const pwStorage = makeMemoryStorage({
      accessToken: 'access-int-1',
      refreshToken: 'refresh-int-1',
      sessionId: 'sess-int-1',
      expiresAt: '2026-12-30T00:00:00Z',
      authMethod: 'password',
    });
    const pwClient = createAuthClient({ baseUrl, storage: pwStorage });
    const eraseLocal = jest.fn(async () => true);

    let pwTree!: ReactTestRenderer.ReactTestRenderer;
    await rtlAct(async () => {
      pwTree = ReactTestRenderer.create(
        <I18nProvider language="en">
          <DeleteAccountScreen
            onErased={jest.fn()}
            onBack={jest.fn()}
            deleteAccountOptions={{
              client: pwClient,
              storage: pwStorage,
              eraseLocalData: eraseLocal,
            }}
          />
        </I18nProvider>,
      );
    });
    await waitForTestId(pwTree, 'server-delete-password');
    await rtlAct(async () => {
      pwTree.root
        .findByProps({ testID: 'server-delete-password' })
        .props.onChangeText('PassWord123!');
      pwTree.root
        .findByProps({ testID: 'server-delete-confirm-check' })
        .props.onPress();
    });
    await rtlAct(async () => {
      await pwTree.root
        .findByProps({ testID: 'server-delete-submit' })
        .props.onPress();
    });
    expect(pwStorage.current).toBeNull();
    expect(eraseLocal).not.toHaveBeenCalled();
    expect(
      pwTree.root.findByProps({ testID: 'server-delete-ticket-id' }).props
        .children,
    ).toBe('del-req-int-77');
    const pwDeleteCall = calls.find(
      c => c.method === 'DELETE' && c.path === '/v1/account',
    );
    expect(pwDeleteCall).toMatchObject({
      auth: 'Bearer access-int-1',
      body: { confirm: true, current_password: 'PassWord123!' },
    });
    await rtlAct(async () => {
      pwTree.unmount();
    });

    // 2. Google-only account deletion via POST /v1/account/delete/nonce -> DELETE /v1/account
    calls.length = 0;
    profile = {
      ...profile,
      auth_methods: { password: false, google_linked: true },
    };
    const gStorage = makeMemoryStorage({
      accessToken: 'access-int-1',
      refreshToken: 'refresh-int-1',
      sessionId: 'sess-int-1',
      expiresAt: '2026-12-30T00:00:00Z',
      authMethod: 'google',
    });
    const gClient = createAuthClient({ baseUrl, storage: gStorage });
    const googleProvider: GoogleTokenProvider = jest.fn(async nonce => {
      expect(nonce).toBe('nonce-del-int-1');
      return {
        ok: true as const,
        value: {
          method: 'google' as const,
          email: 'int@example.com',
          idToken: 'google-del-int-token',
        },
      };
    });

    let gTree!: ReactTestRenderer.ReactTestRenderer;
    await rtlAct(async () => {
      gTree = ReactTestRenderer.create(
        <I18nProvider language="en">
          <DeleteAccountScreen
            onErased={jest.fn()}
            onBack={jest.fn()}
            deleteAccountOptions={{
              client: gClient,
              storage: gStorage,
              googleProvider,
              eraseLocalData: eraseLocal,
            }}
          />
        </I18nProvider>,
      );
    });
    await waitForTestId(gTree, 'server-delete-google-hint');
    await rtlAct(async () => {
      gTree.root
        .findByProps({ testID: 'server-delete-confirm-check' })
        .props.onPress();
    });
    await rtlAct(async () => {
      await gTree.root
        .findByProps({ testID: 'server-delete-submit' })
        .props.onPress();
    });
    expect(gStorage.current).toBeNull();
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(
      expect.arrayContaining([
        'GET /v1/account/profile',
        'POST /v1/account/delete/nonce',
        'DELETE /v1/account',
      ]),
    );
    const gDeleteCall = calls.find(
      c => c.method === 'DELETE' && c.path === '/v1/account',
    );
    expect(gDeleteCall).toMatchObject({
      auth: 'Bearer access-int-1',
      body: {
        confirm: true,
        google_id_token: 'google-del-int-token',
        challenge_id: 'ch-del-int-1',
      },
    });
    await rtlAct(async () => {
      gTree.unmount();
    });
  });
});
