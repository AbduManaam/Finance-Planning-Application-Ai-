import type { GoogleSignInResult } from '../specs/NativePayPlanGoogleSignIn';
import { GOOGLE_WEB_CLIENT_ID, withGoogleSignIn } from './google';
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
  const signIn = jest.fn(async (_clientId: string) => r);
  return { signIn, gateway: withGoogleSignIn(devPreviewGateway, { signIn }) };
}

test('Google sign-in asks for a token for PayPlan’s web client and keeps it in the session', async () => {
  const { signIn, gateway } = gatewayReturning(
    result({ email: 'arjun@example.com', idToken: 'token' }),
  );
  await expect(gateway.signInWithGoogle()).resolves.toEqual({
    ok: true,
    value: { method: 'google', account: 'arjun@example.com', idToken: 'token' },
  });
  expect(signIn).toHaveBeenCalledWith(GOOGLE_WEB_CLIENT_ID);
});

test.each([
  ['cancelled', 'cancelled'],
  ['busy', 'cancelled'],
  ['no_account', 'no_google_account'],
  ['error', 'google_failed'],
])('a %s result is reported as %s', async (status, reason) => {
  const { gateway } = gatewayReturning(result({ status }));
  await expect(gateway.signInWithGoogle()).resolves.toEqual({
    ok: false,
    reason,
  });
});

test('without a native picker Google cannot create a preview session', async () => {
  await expect(
    withGoogleSignIn(devPreviewGateway).signInWithGoogle(),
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
  await expect(gateway.signInWithGoogle()).resolves.toEqual({
    ok: false,
    reason: 'google_failed',
  });
});
