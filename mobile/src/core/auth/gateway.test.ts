import {
  createUnavailableAuthClient,
  devPreviewGateway,
  isIndianMobile,
  unavailableGateway,
} from './gateway';

test('isIndianMobile accepts 10 digits starting 6–9 only', () => {
  expect(isIndianMobile('9876543210')).toBe(true);
  expect(isIndianMobile('6000000000')).toBe(true);
  expect(isIndianMobile('5876543210')).toBe(false);
  expect(isIndianMobile('987654321')).toBe(false);
  expect(isIndianMobile('98765432101')).toBe(false);
});

test('the release gateway refuses everything as unavailable', async () => {
  expect(await unavailableGateway.signInWithGoogle()).toEqual({
    ok: false,
    reason: 'unavailable',
  });
  expect(await unavailableGateway.requestOtp('9876543210')).toEqual({
    ok: false,
    reason: 'unavailable',
  });
  expect(await unavailableGateway.verifyOtp('x', '123456')).toEqual({
    ok: false,
    reason: 'unavailable',
  });
});

test('the dev preview gateway checks the number and the code', async () => {
  expect(await devPreviewGateway.requestOtp('123')).toEqual({
    ok: false,
    reason: 'invalid_phone',
  });
  const sent = await devPreviewGateway.requestOtp('9876543210');
  expect(sent.ok).toBe(true);
  expect(await devPreviewGateway.verifyOtp('dev', '000000')).toEqual({
    ok: false,
    reason: 'wrong_code',
  });
  expect(await devPreviewGateway.verifyOtp('dev', '123456')).toEqual({
    ok: true,
    value: { method: 'phone' },
  });
});

test('unavailable auth client rejects cleanly with SERVICE_UNAVAILABLE', async () => {
  const client = createUnavailableAuthClient();
  await expect(client.getProfile()).rejects.toMatchObject({
    kind: 'api',
    status: 503,
    code: 'SERVICE_UNAVAILABLE',
  });
  await expect(client.deleteAccount({ confirm: true })).rejects.toMatchObject({
    kind: 'api',
    status: 503,
    code: 'SERVICE_UNAVAILABLE',
  });
});
