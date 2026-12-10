import { withAccountChooser } from './accounts';
import { devPreviewGateway } from './gateway';

const mockChoose = jest.fn<Promise<string>, []>();
jest.mock('../specs/NativePayPlanAccounts', () => ({
  __esModule: true,
  default: { chooseGoogleAccount: () => mockChoose() },
}));

const gateway = withAccountChooser(devPreviewGateway);

test('the picked Google account continues the sign-in', async () => {
  mockChoose.mockResolvedValueOnce('arjun@example.com');
  await expect(gateway.signInWithGoogle()).resolves.toEqual({
    ok: true,
    value: { method: 'google', account: 'arjun@example.com' },
  });
});

test('closing the chooser is a cancel, not an error', async () => {
  mockChoose.mockResolvedValueOnce('');
  await expect(gateway.signInWithGoogle()).resolves.toEqual({
    ok: false,
    reason: 'cancelled',
  });
});

test('phone sign-in is unchanged', async () => {
  await expect(gateway.verifyOtp('dev', '123456')).resolves.toEqual({
    ok: true,
    value: { method: 'phone' },
  });
});
