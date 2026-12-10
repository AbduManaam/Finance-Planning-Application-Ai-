import type { LockTransport } from '../../../core/lock';
import { createAppLockController } from './appLockController';

function fakes(available: boolean, passes: boolean) {
  const titles: string[] = [];
  const saved: boolean[] = [];
  const lock: LockTransport = {
    isAvailable: () => available,
    isLocked: () => true,
    authenticate: async title => {
      titles.push(title);
      return passes;
    },
    onLockChanged: () => ({ remove: () => {} }),
  };
  const store = {
    setAppLock: async (enabled: boolean) => {
      saved.push(enabled);
      return null;
    },
  };
  return { controller: createAppLockController(lock, store), titles, saved };
}

test('gates the app only when the lock is on and an unlock is due', () => {
  const { controller } = fakes(true, true);
  expect(controller.isGated(true, true)).toBe(true);
  expect(controller.isGated(true, false)).toBe(false);
  expect(controller.isGated(false, true)).toBe(false);
});

test('turning the lock on needs a phone screen lock', async () => {
  const { controller, titles, saved } = fakes(false, true);
  expect(await controller.enable('Unlock PayPlan')).toBe('no_screen_lock');
  expect(titles).toEqual([]);
  expect(saved).toEqual([]);
});

test('turning the lock on needs one successful unlock first', async () => {
  const { controller, saved } = fakes(true, false);
  expect(await controller.enable('Unlock PayPlan')).toBe('not_confirmed');
  expect(saved).toEqual([]);
});

test('turns the lock on after the user passes the prompt', async () => {
  const { controller, titles, saved } = fakes(true, true);
  expect(await controller.enable('Unlock PayPlan')).toBe('enabled');
  expect(titles).toEqual(['Unlock PayPlan']);
  expect(saved).toEqual([true]);
});

test('turning the lock off is always allowed', async () => {
  const { controller, titles, saved } = fakes(false, false);
  await controller.disable();
  expect(titles).toEqual([]);
  expect(saved).toEqual([false]);
});
