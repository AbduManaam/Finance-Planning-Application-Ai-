// Simulate JS bundles with development mode off for both signed variants.
test.each([true, false])(
  'native preview flag %s controls only Google sign-in',
  async preview => {
    const dev = __DEV__;
    const signIn = jest.fn(async () => ({ status: 'cancelled' }));
    try {
      Object.assign(global, { __DEV__: false });
      jest.resetModules();
      jest.doMock('../specs/NativePayPlanGoogleSignIn', () => ({
        __esModule: true,
        default: { isPreview: () => preview, signIn },
      }));
      const { authGateway } = require('./index') as typeof import('./index');
      expect(await authGateway.signInWithGoogle()).toEqual({
        ok: false,
        reason: preview ? 'cancelled' : 'unavailable',
      });
      expect(signIn).toHaveBeenCalledTimes(preview ? 1 : 0);
      expect(await authGateway.requestOtp('9876543210')).toEqual({
        ok: false,
        reason: 'unavailable',
      });
    } finally {
      Object.assign(global, { __DEV__: dev });
      jest.resetModules();
    }
  },
);
