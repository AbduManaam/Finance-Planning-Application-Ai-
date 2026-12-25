// Verify environment-driven release auth gate and HTTPS enforcement (B11.6).
describe('environment auth gate & HTTPS config readiness', () => {
  const originalDev = __DEV__;
  const originalEnvUrl = process.env.PAYPLAN_API_BASE_URL;

  afterEach(() => {
    Object.assign(global, { __DEV__: originalDev });
    if (originalEnvUrl === undefined) {
      delete process.env.PAYPLAN_API_BASE_URL;
    } else {
      process.env.PAYPLAN_API_BASE_URL = originalEnvUrl;
    }
    jest.resetModules();
  });

  test('release build without configured backend URL falls back to unavailable (FR-1)', async () => {
    Object.assign(global, { __DEV__: false });
    delete process.env.PAYPLAN_API_BASE_URL;
    jest.resetModules();
    const signIn = jest.fn();
    jest.doMock('../specs/NativePayPlanGoogleSignIn', () => ({
      __esModule: true,
      default: { signIn },
    }));

    const { authGateway, authClient, getConfiguredApiBaseUrl } =
      require('./index') as typeof import('./index');

    expect(getConfiguredApiBaseUrl()).toBeNull();
    expect(await authGateway.signInWithGoogle('nonce-1')).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(signIn).not.toHaveBeenCalled();
    await expect(authClient.getProfile()).rejects.toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  test('release build rejects cleartext HTTP URLs and falls back safely', async () => {
    Object.assign(global, { __DEV__: false });
    process.env.PAYPLAN_API_BASE_URL = 'http://10.0.2.2:8080';
    jest.resetModules();

    const {
      authGateway,
      authClient,
      getConfiguredApiBaseUrl,
      resolveApiBaseUrl,
    } = require('./index') as typeof import('./index');

    expect(getConfiguredApiBaseUrl()).toBeNull();
    expect(() => resolveApiBaseUrl('http://10.0.2.2:8080', false)).toThrow(
      'API base URL must use HTTPS',
    );
    expect(await authGateway.signInWithGoogle('nonce-1')).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    await expect(
      authClient.login({ email: 'a@b.com', password: 'Password123!' }),
    ).rejects.toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  test('release build with valid HTTPS URL wires Credential Manager + real AuthClient', async () => {
    Object.assign(global, { __DEV__: false });
    process.env.PAYPLAN_API_BASE_URL = 'https://api.payplan.in/';
    jest.resetModules();
    const signIn = jest.fn(async () => ({ status: 'cancelled' }));
    jest.doMock('../specs/NativePayPlanGoogleSignIn', () => ({
      __esModule: true,
      default: { signIn },
    }));

    const {
      authGateway,
      getConfiguredApiBaseUrl,
      createEnvironmentAuthClient,
    } = require('./index') as typeof import('./index');

    expect(getConfiguredApiBaseUrl()).toBe('https://api.payplan.in');
    expect(await authGateway.signInWithGoogle('srv-nonce')).toEqual({
      ok: false,
      reason: 'cancelled',
    });
    expect(signIn).toHaveBeenCalledTimes(1);

    const fetchImpl = jest.fn(async (_url: string) => ({
      ok: true,
      status: 202,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => JSON.stringify({ message: 'ok' }),
    })) as unknown as typeof fetch;

    const client = createEnvironmentAuthClient({ fetchImpl });
    await client.forgotPassword({ email: 'user@example.com' });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.payplan.in/v1/auth/forgot-password',
      expect.any(Object),
    );
  });

  test('dev build permits loopback HTTP only and still rejects external HTTP', () => {
    Object.assign(global, { __DEV__: true });
    jest.resetModules();
    const { getConfiguredApiBaseUrl } =
      require('./index') as typeof import('./index');

    expect(getConfiguredApiBaseUrl('http://127.0.0.1:8080/', true)).toBe(
      'http://127.0.0.1:8080',
    );
    expect(getConfiguredApiBaseUrl('http://10.0.2.2:8080', true)).toBe(
      'http://10.0.2.2:8080',
    );
    expect(getConfiguredApiBaseUrl('http://api.payplan.in', true)).toBeNull();
  });
});
