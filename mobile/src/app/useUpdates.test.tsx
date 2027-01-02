import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { I18nProvider } from '../i18n';
import { useUpdates } from './useUpdates';

const mockSnapshot = jest.fn();
const mockDismiss = jest.fn();
jest.mock('../core/specs/NativePayPlanUpdates', () => ({
  __esModule: true,
  default: {
    snapshot: (...args: unknown[]) => mockSnapshot(...args),
    dismiss: (key: string) => mockDismiss(key),
  },
}));

let result: ReturnType<typeof useUpdates>;
function Probe() {
  result = useUpdates();
  return null;
}

test('cached dismissal survives a late refresh and the next notice appears', async () => {
  const value = JSON.stringify({
    calendar: false,
    streak: true,
    notices: [
      { key: 'x:ml:1', text: 'First' },
      { key: 'y:en:1', text: 'Second' },
    ],
  });
  let finish!: (s: string) => void;
  mockSnapshot.mockResolvedValueOnce(value).mockReturnValueOnce(
    new Promise<string>(resolve => {
      finish = resolve;
    }),
  );
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="ml">
        <Probe />
      </I18nProvider>,
    );
  });
  expect(mockSnapshot.mock.calls).toEqual([
    ['ml', false],
    ['ml', true],
  ]);
  expect(result.notice).toBe('First');
  expect(result.calendar).toBe(false);
  await act(async () => {
    result.dismiss();
  });
  expect(mockDismiss).toHaveBeenCalledWith('x:ml:1');
  await act(async () => {
    finish(value);
  });
  expect(result.notice).toBe('Second');
  mockSnapshot
    .mockResolvedValueOnce('{}')
    .mockRejectedValueOnce(new Error('offline'));
  await act(async () => {
    tree.update(
      <I18nProvider language="en">
        <Probe />
      </I18nProvider>,
    );
  });
  expect(result.calendar).toBe(true);
  expect(result.notice).toBeUndefined();
  await act(async () => tree.unmount());
});
