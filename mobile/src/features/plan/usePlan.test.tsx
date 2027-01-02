import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { PlanProvider, usePlan } from './hooks/usePlan';
import { PayPlanStore, StoreError } from '../../core/store';
import { PlanMath } from '../../domain/plan';
import { recordedEngine } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';

jest.mock('../../core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: { call: jest.fn(), contractVersion: () => 1 },
}));
jest.mock('../../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: { call: jest.fn(), onChanged: jest.fn() },
}));

function fakeEngine(): PlanMath {
  return new PlanMath(recordedEngine());
}

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

test('usePlan saves, trims, caps, clears local displayName, preserves financial math, and handles storage failures safely', async () => {
  const store = new PayPlanStore(fakeStoreTransport(ARJUN).transport);
  let latest: ReturnType<typeof usePlan> | undefined;
  function Probe() {
    latest = usePlan();
    return null;
  }

  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(
      <PlanProvider
        store={store}
        math={fakeEngine()}
        today={new Date(2026, 11, 1)}
      >
        <Probe />
      </PlanProvider>,
    );
  });
  await flush();

  expect(latest?.loading).toBe(false);
  expect(latest?.base?.toPlan).toBe(2_700_000);
  expect(latest?.profile?.language).toBe('en');

  let ok = false;
  await act(async () => {
    ok = await latest!.saveDisplayName('  അർജുൻ കെ പി ✨  ');
  });
  await flush();
  expect(ok).toBe(true);
  expect(latest?.profile?.displayName).toBe('അർജുൻ കെ പി ✨');
  expect(latest?.base?.toPlan).toBe(2_700_000);
  expect(latest?.profile?.language).toBe('en');

  await act(async () => {
    ok = await latest!.saveDisplayName('B'.repeat(80));
  });
  await flush();
  expect(ok).toBe(true);
  expect(latest?.profile?.displayName).toBe('B'.repeat(60));

  await act(async () => {
    ok = await latest!.saveDisplayName('   ');
  });
  await flush();
  expect(ok).toBe(true);
  expect(latest?.profile?.displayName).toBeNull();

  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  jest
    .spyOn(store, 'setDisplayName')
    .mockRejectedValueOnce(new StoreError('storage', 'storage failure'));

  await act(async () => {
    ok = await latest!.saveDisplayName('Private Name');
  });
  expect(ok).toBe(false);
  expect(warnSpy).not.toHaveBeenCalled();
  expect(logSpy).not.toHaveBeenCalled();

  warnSpy.mockRestore();
  logSpy.mockRestore();
  await act(async () => {
    tree.unmount();
  });
});
