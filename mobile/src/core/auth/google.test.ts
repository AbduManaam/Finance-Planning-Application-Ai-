import type { GoogleSignInResult } from '../specs/NativePayPlanGoogleSignIn';
import {
  GOOGLE_WEB_CLIENT_ID,
  requestGoogleIdToken,
  withGoogleSignIn,
} from './google';
import { devPreviewGateway } from './gateway';

jest.mock('../specs/NativePayPlanGoogleSignIn', () => ({
  __esModule: true,
  default: null,
}));

const result = (r: Partial<GoogleSignInResult>): GoogleSignInResult => ({
  status: 'ok',
  email: '',
  idToken: '',
  errorType: '',
  ...r,
});

function gatewayReturning(r: GoogleSignInResult) {
  const signIn = jest.fn(async (_clientId: string, _nonce: string) => r);
  return { signIn, gateway: withGoogleSignIn(devPreviewGateway, { signIn }) };
}

test('Google sign-in passes server nonce for PayPlan’s web client and keeps token', async () => {
  const { signIn, gateway } = gatewayReturning(
    result({ email: 'arjun@example.com', idToken: 'token' }),
  );
  await expect(gateway.signInWithGoogle('srv-nonce-1')).resolves.toEqual({
    ok: true,
    value: { method: 'google', account: 'arjun@example.com', idToken: 'token' },
  });
  expect(signIn).toHaveBeenCalledWith(GOOGLE_WEB_CLIENT_ID, 'srv-nonce-1');
});

test('requestGoogleIdToken rejects blank nonce cleanly', async () => {
  const signIn = jest.fn(async () =>
    result({ email: 'a@b.com', idToken: 'tok' }),
  );
  await expect(requestGoogleIdToken('   ', { signIn })).resolves.toEqual({
    ok: false,
    reason: 'google_failed',
  });
  expect(signIn).not.toHaveBeenCalled();
});

test.each([
  ['cancelled', 'cancelled'],
  ['busy', 'cancelled'],
  ['no_account', 'no_google_account'],
  ['error', 'google_failed'],
])('a %s result is reported as %s', async (status, reason) => {
  const { gateway } = gatewayReturning(result({ status }));
  await expect(gateway.signInWithGoogle('srv-nonce-1')).resolves.toEqual({
    ok: false,
    reason,
  });
});

test('without a native picker Google cannot create a preview session', async () => {
  await expect(
    withGoogleSignIn(devPreviewGateway).signInWithGoogle('srv-nonce-1'),
  ).resolves.toEqual({ ok: false, reason: 'unavailable' });
});

test('phone sign-in is unchanged', async () => {
  const { gateway } = gatewayReturning(result({}));
  await expect(gateway.verifyOtp('dev', '123456')).resolves.toEqual({
    ok: true,
    value: { method: 'phone' },
  });
});

test('a missing Google token cannot complete sign-in', async () => {
  const { gateway } = gatewayReturning(result({ idToken: '' }));
  await expect(gateway.signInWithGoogle('srv-nonce-1')).resolves.toEqual({
    ok: false,
    reason: 'google_failed',
  });
});
