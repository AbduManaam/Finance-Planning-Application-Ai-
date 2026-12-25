import http from 'http';
import type { AddressInfo } from 'net';
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import {
  createAuthClient,
  type AuthSessionStorage,
  type StoredSession,
} from '../../core/auth';
import { useLinkGoogle } from './hooks/useLinkGoogle';
import { SignInScreen } from './screens/SignInScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

type Renderer = ReactTestRenderer.ReactTestRenderer;

jest.setTimeout(30000);

const DEVICE_ID = '11111111-2222-4333-8444-abcdef123456';

function makeMemoryStorage(): AuthSessionStorage & {
  current: StoredSession | null;
} {
  return {
    current: null,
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

async function press(tree: Renderer, id: string) {
  await act(async () => {
    const btn = tree.root.findAll(
      n => n.props.testID === id && typeof n.props.onPress === 'function',
    )[0];
    await btn.props.onPress();
    await new Promise<void>(resolve => setTimeout(resolve, 25));
  });
}

async function typeText(tree: Renderer, id: string, value: string) {
  await act(async () => {
    tree.root
      .findAll(
        n =>
          n.props.testID === id && typeof n.props.onChangeText === 'function',
      )[0]
      .props.onChangeText(value);
  });
}

describe('Auth UI + AuthClient loopback HTTP integration', () => {
  let server: http.Server;
  let baseUrl: string;
  let verified = false;
  let storedPassword = 'InitialPassword1!';

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const body = raw ? JSON.parse(raw) : {};
        res.setHeader('Content-Type', 'application/json');

        if (req.url === '/v1/auth/register' && req.method === 'POST') {
          expect(body.email).toBe('user@example.com');
          expect(body.password).toBe(storedPassword);
          res.writeHead(202);
          res.end(JSON.stringify({ message: 'Accepted' }));
          return;
        }
        if (
          req.url === '/v1/auth/resend-verification' &&
          req.method === 'POST'
        ) {
          expect(body.email).toBe('user@example.com');
          res.writeHead(202);
          res.end(JSON.stringify({ message: 'Resent' }));
          return;
        }
        if (req.url === '/v1/auth/google/nonce' && req.method === 'POST') {
          expect(body.device_id).toBe(DEVICE_ID);
          res.writeHead(200);
          res.end(
            JSON.stringify({
              challenge_id: body.verification_token
                ? 'chal-verify-g'
                : 'chal-login-g',
              nonce: body.verification_token
                ? 'nonce-verify-g'
                : 'nonce-login-g',
              expires_in: 300,
            }),
          );
          return;
        }
        if (req.url === '/v1/auth/google' && req.method === 'POST') {
          expect(body).toMatchObject({
            id_token: 'idtok-login-g',
            challenge_id: 'chal-login-g',
            device_id: DEVICE_ID,
            platform: 'android',
          });
          res.writeHead(200);
          res.end(
            JSON.stringify({
              access_token: 'http-google-access',
              refresh_token: 'http-google-refresh',
              token_type: 'Bearer',
              expires_in: 900,
              session_id: 'http-google-sess',
              expires_at: '2027-01-10T00:00:00Z',
            }),
          );
          return;
        }
        if (
          req.url === '/v1/account/link-google/nonce' &&
          req.method === 'POST'
        ) {
          expect(req.headers.authorization).toBe('Bearer http-access-1');
          res.writeHead(200);
          res.end(
            JSON.stringify({
              challenge_id: 'chal-link-g',
              nonce: 'nonce-link-g',
              expires_in: 300,
            }),
          );
          return;
        }
        if (req.url === '/v1/account/link-google' && req.method === 'POST') {
          expect(req.headers.authorization).toBe('Bearer http-access-1');
          expect(body).toEqual({
            consent: true,
            current_password: storedPassword,
            id_token: 'idtok-link-g',
            challenge_id: 'chal-link-g',
          });
          res.writeHead(200);
          res.end(
            JSON.stringify({
              id: 'user-1',
              email: 'user@example.com',
              email_verified: true,
              preferred_locale: 'en',
              auth_methods: { password: true, google_linked: true },
              created_at: '2026-12-20T00:00:00Z',
            }),
          );
          return;
        }
        if (req.url === '/v1/auth/verify-email' && req.method === 'POST') {
          if (body.id_token) {
            expect(body).toEqual({
              token: 'verify-g-tok',
              id_token: 'idtok-verify-g',
              challenge_id: 'chal-verify-g',
              device_id: DEVICE_ID,
            });
          } else {
            expect(body).toEqual({
              token: 'verify-tok-123',
              current_password: storedPassword,
            });
          }
          verified = true;
          res.writeHead(200);
          res.end(JSON.stringify({ message: 'Verified' }));
          return;
        }
        if (req.url === '/v1/auth/forgot-password' && req.method === 'POST') {
          expect(body.email).toBe('user@example.com');
          res.writeHead(202);
          res.end(JSON.stringify({ message: 'Accepted' }));
          return;
        }
        if (req.url === '/v1/auth/reset-password' && req.method === 'POST') {
          expect(body.token).toBe('reset-tok-456');
          storedPassword = body.new_password;
          res.writeHead(200);
          res.end(JSON.stringify({ message: 'Reset' }));
          return;
        }
        if (req.url === '/v1/auth/login' && req.method === 'POST') {
          expect(body.device_id).toBe(DEVICE_ID);
          if (!verified) {
            res.writeHead(403);
            res.end(
              JSON.stringify({
                error: {
                  code: 'EMAIL_NOT_VERIFIED',
                  message: 'Verify email',
                  request_id: 'req-v',
                },
              }),
            );
            return;
          }
          if (body.password !== storedPassword) {
            res.writeHead(401);
            res.end(
              JSON.stringify({
                error: {
                  code: 'INVALID_CREDENTIALS',
                  message: 'Bad creds',
                  request_id: 'req-c',
                },
              }),
            );
            return;
          }
          res.writeHead(200);
          res.end(
            JSON.stringify({
              access_token: 'http-access-1',
              refresh_token: 'http-refresh-1',
              token_type: 'Bearer',
              expires_in: 900,
              session_id: 'http-sess-1',
              expires_at: '2027-01-10T00:00:00Z',
            }),
          );
          return;
        }

        res.writeHead(404);
        res.end(
          JSON.stringify({
            error: { code: 'NOT_FOUND', message: 'Not found', request_id: 'r' },
          }),
        );
      });
    });

    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()));
    });
  });

  it('completes register -> verify -> forgot/reset -> login over real HTTP and persists session', async () => {
    const storage = makeMemoryStorage();
    const onSignedIn = jest.fn();
    const client = createAuthClient({ baseUrl, isDev: true, storage });

    let tree: Renderer | undefined;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <SignInScreen
          onSignedIn={onSignedIn}
          onSkip={jest.fn()}
          authOptions={{ client }}
        />,
      );
    });

    await press(tree!, 'mode-register');
    await typeText(tree!, 'email', '  User@Example.COM ');
    await typeText(tree!, 'password', 'InitialPassword1!');
    await press(tree!, 'register-submit');

    await press(tree!, 'mode-verify');
    await typeText(
      tree!,
      'token-input',
      'https://payplan.in/verify#token=verify-tok-123',
    );
    await typeText(tree!, 'password', 'InitialPassword1!');
    await press(tree!, 'verify-submit');

    await press(tree!, 'mode-forgot');
    await press(tree!, 'forgot-submit');
    await press(tree!, 'mode-reset');
    await typeText(
      tree!,
      'token-input',
      'https://payplan.in/reset#token=reset-tok-456',
    );
    await typeText(tree!, 'password', 'UpdatedPassword2!');
    await press(tree!, 'reset-submit');

    await typeText(tree!, 'password', 'UpdatedPassword2!');
    await press(tree!, 'sign-in-submit');

    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(storage.current).toEqual({
      accessToken: 'http-access-1',
      refreshToken: 'http-refresh-1',
      sessionId: 'http-sess-1',
      expiresAt: '2027-01-10T00:00:00Z',
      authMethod: 'password',
    });
    await act(async () => {
      tree!.unmount();
    });
  });

  it('completes Google nonce/exchange, Google email verification, and explicit linking over real HTTP', async () => {
    const storage = makeMemoryStorage();
    const onSignedIn = jest.fn();
    const client = createAuthClient({ baseUrl, isDev: true, storage });

    const googleProvider = jest.fn(async (nonce: string) => ({
      ok: true as const,
      value: {
        method: 'google' as const,
        account: 'user@example.com',
        idToken:
          nonce === 'nonce-verify-g'
            ? 'idtok-verify-g'
            : nonce === 'nonce-link-g'
            ? 'idtok-link-g'
            : 'idtok-login-g',
      },
    }));

    let tree: Renderer | undefined;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <SignInScreen
          onSignedIn={onSignedIn}
          onSkip={jest.fn()}
          authOptions={{ client, googleProvider, storage }}
        />,
      );
    });

    await press(tree!, 'google');
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(storage.current?.authMethod).toBe('google');
    expect(storage.current?.accessToken).toBe('http-google-access');

    await press(tree!, 'mode-register');
    await press(tree!, 'mode-verify');
    await typeText(
      tree!,
      'token-input',
      'https://payplan.in/verify#token=verify-g-tok',
    );
    await press(tree!, 'verify-google-submit');

    await act(async () => {
      tree!.unmount();
    });

    // Explicit linking from an authenticated password session
    await storage.saveSession({
      accessToken: 'http-access-1',
      refreshToken: 'http-refresh-1',
      sessionId: 'http-sess-1',
      expiresAt: '2027-01-10T00:00:00Z',
      authMethod: 'password',
    });

    let hookApi: ReturnType<typeof useLinkGoogle> | undefined;
    function LinkHarness() {
      hookApi = useLinkGoogle({ client, googleProvider });
      return null;
    }

    let linkTree: Renderer | undefined;
    await act(async () => {
      linkTree = ReactTestRenderer.create(<LinkHarness />);
    });

    let res: Awaited<ReturnType<NonNullable<typeof hookApi>['linkGoogle']>>;
    await act(async () => {
      res = await hookApi!.linkGoogle(storedPassword, true);
    });
    expect(res!.ok).toBe(true);
    if (res!.ok) {
      expect(res!.profile.auth_methods.google_linked).toBe(true);
    }

    await act(async () => {
      linkTree!.unmount();
    });
  });
});
