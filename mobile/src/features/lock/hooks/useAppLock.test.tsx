import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type { LockTransport } from '../../../core/lock';
import { useAppLock } from './useAppLock';

// The default transports are TurboModules, which do not exist under Jest.
jest.mock('../../../core/specs/NativePayPlanLock', () => ({}));
jest.mock('../../../core/specs/NativePayPlanStore', () => ({}));

function fakeLock(locked: boolean) {
  let listener: ((locked: boolean) => void) | null = null;
  let removed = false;
  const transport: LockTransport = {
    isAvailable: () => true,
    isLocked: () => locked,
    authenticate: async () => true,
    onLockChanged: l => {
      listener = l;
      return {
        remove: () => {
          removed = true;
        },
      };
    },
  };
  return {
    transport,
    fire: (value: boolean) => listener?.(value),
    removed: () => removed,
  };
}

const settings = { setAppLock: async () => null };

function render(lockEnabled: boolean, transport: LockTransport) {
  const seen: boolean[] = [];
  function Probe() {
    seen.push(useAppLock(lockEnabled, transport, settings).gated);
    return null;
  }
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(<Probe />);
  });
  return { seen, renderer };
}

test('follows the native lock state while the lock is on', () => {
  const lock = fakeLock(true);
  const { seen, renderer } = render(true, lock.transport);
  expect(seen.at(-1)).toBe(true);
  ReactTestRenderer.act(() => lock.fire(false));
  expect(seen.at(-1)).toBe(false);
  ReactTestRenderer.act(() => lock.fire(true));
  expect(seen.at(-1)).toBe(true);
  ReactTestRenderer.act(() => renderer.unmount());
  expect(lock.removed()).toBe(true);
});

test('never gates the app while the lock is off', () => {
  const lock = fakeLock(true);
  const { seen } = render(false, lock.transport);
  expect(seen.every(gated => !gated)).toBe(true);
});
