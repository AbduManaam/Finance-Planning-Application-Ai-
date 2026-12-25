import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import {
  AuthClientError,
  createAuthClient,
  type AuthSessionStorage,
  type StoredSession,
} from '../../core/auth';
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

function makeJsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json', ...headers }),
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

async function press(tree: Renderer, id: string) {
  await act(async () => {
    tree.root
      .findAll(
        n => n.props.testID === id && typeof n.props.onPress === 'function',
      )[0]
      .props.onPress();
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

function textOf(tree: Renderer, id: string): string {
  const node = tree.root.findAll(n => n.props.testID === id)[0];
  if (!node) {
    return '';
  }
  return Array.isArray(node.props.children)
    ? node.props.children.join('')
    : String(node.props.children ?? '');
}

test('sign-in: persists session and calls onSignedIn without logging secrets', async () => {
  const storage = makeMemoryStorage();
  const onSignedIn = jest.fn();
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

  const client = createAuthClient({
    baseUrl: 'https://api.payplan.in',
    storage,
    fetchImpl: async () =>
      makeJsonResponse(200, {
        access_token: 'secret-access-token',
        refresh_token: 'secret-refresh-token',
        token_type: 'Bearer',
        expires_in: 900,
        session_id: 'sess-1',
        expires_at: '2027-01-10T00:00:00Z',
      }),
  });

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

  await typeText(tree!, 'email', 'Member@Example.com');
  await typeText(tree!, 'password', 'MySecretPass1!');
  await press(tree!, 'sign-in-submit');

  expect(onSignedIn).toHaveBeenCalledTimes(1);
  expect(storage.current?.accessToken).toBe('secret-access-token');
  expect(storage.current?.authMethod).toBe('password');

  const allLogs = [
    ...logSpy.mock.calls,
    ...warnSpy.mock.calls,
    ...errSpy.mock.calls,
  ]
    .flat()
    .join(' ');
  expect(allLogs).not.toContain('MySecretPass1!');
  expect(allLogs).not.toContain('secret-access-token');
  expect(allLogs).not.toContain('Member@Example.com');

  logSpy.mockRestore();
  warnSpy.mockRestore();
  errSpy.mockRestore();
});

test('sign-in: continuing without an account is always possible (FR-1)', async () => {
  const onSkip = jest.fn();
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <SignInScreen onSignedIn={jest.fn()} onSkip={onSkip} />,
    );
  });
  await press(tree!, 'skip');
  expect(onSkip).toHaveBeenCalled();
});

test('register: validates inputs and shows uniform 202 notice', async () => {
  const storage = makeMemoryStorage();
  const client = createAuthClient({
    baseUrl: 'https://api.payplan.in',
    storage,
    fetchImpl: async () =>
      makeJsonResponse(202, { message: 'Check your email' }),
  });

  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <SignInScreen
        onSignedIn={jest.fn()}
        onSkip={jest.fn()}
        authOptions={{ client }}
      />,
    );
  });

  await press(tree!, 'mode-register');
  await typeText(tree!, 'email', 'bad');
  await press(tree!, 'register-submit');
  expect(textOf(tree!, 'auth-error')).toContain('valid email');

  await typeText(tree!, 'email', 'new@example.com');
  await typeText(tree!, 'password', 'short');
  await press(tree!, 'register-submit');
  expect(textOf(tree!, 'auth-error')).toContain('10 to 128');

  await typeText(tree!, 'password', 'ValidPassword123!');
  await press(tree!, 'register-submit');
  expect(textOf(tree!, 'auth-notice')).toContain('verification link');
  await act(async () => {
    tree!.unmount();
  });
});

test('verify & recovery: handles EMAIL_NOT_VERIFIED, resend, forgot, reset, and 429', async () => {
  const storage = makeMemoryStorage();
  const client = createAuthClient({
    baseUrl: 'https://api.payplan.in',
    storage,
    fetchImpl: async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/login')) {
        return makeJsonResponse(403, {
          error: {
            code: 'EMAIL_NOT_VERIFIED',
            message: 'Verify first',
            request_id: 'r1',
          },
        });
      }
      if (url.endsWith('/v1/auth/resend-verification')) {
        return makeJsonResponse(
          429,
          {
            error: {
              code: 'RATE_LIMITED',
              message: 'Slow down',
              request_id: 'r2',
            },
          },
          { 'Retry-After': '30' },
        );
      }
      if (url.endsWith('/v1/auth/verify-email')) {
        return makeJsonResponse(200, { message: 'Verified' });
      }
      if (url.endsWith('/v1/auth/forgot-password')) {
        return makeJsonResponse(202, { message: 'Sent' });
      }
      if (url.endsWith('/v1/auth/reset-password')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        if (body.new_password === 'ReusedPass123!') {
          return makeJsonResponse(422, {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Reused',
              request_id: 'r3',
              details: [{ field: 'new_password', reason: 'password_reused' }],
            },
          });
        }
        return makeJsonResponse(200, { message: 'Reset done' });
      }
      throw new AuthClientError({
        kind: 'network',
        code: 'NETWORK_ERROR',
        message: 'offline',
      });
    },
  });

  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <SignInScreen
        onSignedIn={jest.fn()}
        onSkip={jest.fn()}
        authOptions={{ client }}
      />,
    );
  });

  await typeText(tree!, 'email', 'u@example.com');
  await typeText(tree!, 'password', 'ValidPassword123!');
  await press(tree!, 'sign-in-submit');
  expect(textOf(tree!, 'auth-error')).toContain('Verify your email');

  await press(tree!, 'go-verify-email');
  await press(tree!, 'resend-verify');
  expect(textOf(tree!, 'auth-error')).toContain('30s');

  await typeText(tree!, 'token-input', 'https://payplan.in/verify#token=tok1');
  await typeText(tree!, 'password', 'ValidPassword123!');
  await press(tree!, 'verify-submit');
  expect(textOf(tree!, 'auth-notice')).toContain('Email verified');

  await press(tree!, 'mode-forgot');
  await typeText(tree!, 'email', 'u@example.com');
  await press(tree!, 'forgot-submit');
  expect(textOf(tree!, 'auth-notice')).toContain('reset link');

  await press(tree!, 'mode-reset');
  await typeText(tree!, 'token-input', 'https://payplan.in/reset#token=rst1');
  await typeText(tree!, 'password', 'ReusedPass123!');
  await press(tree!, 'reset-submit');
  expect(textOf(tree!, 'auth-error')).toContain('new password');

  await typeText(tree!, 'password', 'BrandNewPass123!');
  await press(tree!, 'reset-submit');
  expect(textOf(tree!, 'auth-notice')).toContain('Password updated');
  await act(async () => {
    tree!.unmount();
  });
});

test('google sign-in: exchanges nonce, persists google session, and handles 409 ACCOUNT_LINK_REQUIRED', async () => {
  const storage = makeMemoryStorage();
  const onSignedIn = jest.fn();
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

  let failWithConflict = false;
  const client = createAuthClient({
    baseUrl: 'https://api.payplan.in',
    storage,
    fetchImpl: async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/google/nonce')) {
        return makeJsonResponse(200, {
          challenge_id: 'chal-g1',
          nonce: 'secret-nonce-1',
          expires_in: 300,
        });
      }
      if (url.endsWith('/v1/auth/google')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        expect(body).toMatchObject({
          id_token: 'secret-google-id-token',
          challenge_id: 'chal-g1',
          device_id: DEVICE_ID,
          platform: 'android',
        });
        if (failWithConflict) {
          return makeJsonResponse(409, {
            error: {
              code: 'ACCOUNT_LINK_REQUIRED',
              message: 'Password account exists',
              request_id: 'req-409',
            },
          });
        }
        return makeJsonResponse(200, {
          access_token: 'google-access-1',
          refresh_token: 'google-refresh-1',
          token_type: 'Bearer',
          expires_in: 900,
          session_id: 'google-sess-1',
          expires_at: '2027-01-10T00:00:00Z',
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    },
  });

  const googleProvider = jest.fn(async (nonce: string) => {
    expect(nonce).toBe('secret-nonce-1');
    return {
      ok: true as const,
      value: {
        method: 'google' as const,
        account: 'guser@gmail.com',
        idToken: 'secret-google-id-token',
      },
    };
  });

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
  expect(storage.current?.accessToken).toBe('google-access-1');

  failWithConflict = true;
  await press(tree!, 'google');
  expect(textOf(tree!, 'auth-error')).toContain('already uses a password');

  const allLogs = [
    ...logSpy.mock.calls,
    ...warnSpy.mock.calls,
    ...errSpy.mock.calls,
  ]
    .flat()
    .join(' ');
  expect(allLogs).not.toContain('secret-google-id-token');
  expect(allLogs).not.toContain('secret-nonce-1');
  expect(allLogs).not.toContain('guser@gmail.com');

  logSpy.mockRestore();
  warnSpy.mockRestore();
  errSpy.mockRestore();
});
