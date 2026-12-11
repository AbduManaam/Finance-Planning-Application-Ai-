import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: {
    call: jest.fn(),
    contractVersion: () => 1,
  },
}));

jest.mock('../src/core/specs/NativePayPlanSms', () => ({
  __esModule: true,
  default: { catchUp: async () => 0, clearNotifications: () => {} },
}));

jest.mock('../src/core/specs/NativePayPlanAlerts', () => ({
  __esModule: true,
  default: {
    read: async () => null,
    write: async () => {},
    schedule: async () => {},
    show: async () => {},
    allowed: () => true,
    openSettings: () => {},
  },
}));

let mockProfile: object | null = null;
let mockOpenFails = 0;
jest.mock('../src/core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: {
    call: jest.fn(async (method: string) => {
      if (method === 'profile.get' && mockOpenFails > 0) {
        mockOpenFails -= 1;
        return JSON.stringify({
          error: { code: 'key_unavailable', message: '' },
        });
      }
      return JSON.stringify({
        result: method.endsWith('.get') ? mockProfile : [],
      });
    }),
    onChanged: () => ({ remove: () => {} }),
  },
}));

const mockLock = {
  locked: true,
  asked: 0,
  listener: null as ((locked: boolean) => void) | null,
};
jest.mock('../src/core/specs/NativePayPlanLock', () => ({
  __esModule: true,
  default: {
    isAvailable: () => true,
    isLocked: () => mockLock.locked,
    authenticate: async () => {
      mockLock.asked += 1;
      return false;
    },
    onLockChanged: (l: (locked: boolean) => void) => {
      mockLock.listener = l;
      return { remove: () => {} };
    },
  },
}));

const returning = (appLockEnabled: boolean) => ({
  language: 'en',
  persona: '',
  dailyFloorPaise: 20_000,
  appLockEnabled,
  ageBand: null,
  occupation: null,
  onboardingStep: 'about_you',
  noFixedCosts: false,
  planPerSource: false,
});

async function render() {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  return tree!;
}

const has = (tree: ReactTestRenderer.ReactTestRenderer, testID: string) =>
  tree.root.findAll(n => n.props.testID === testID).length > 0;

beforeEach(() => {
  mockProfile = null;
  mockOpenFails = 0;
  mockLock.locked = true;
  mockLock.asked = 0;
});

test('a fresh install opens on sign-in', async () => {
  const json = JSON.stringify((await render()).toJSON());
  expect(json).toContain('Continue with Google');
  expect(json).toContain('Continue without an account');
});

test('a returning user resumes at the saved step', async () => {
  mockProfile = returning(false);
  const tree = await render();
  expect(has(tree, 'age')).toBe(true);
  expect(has(tree, 'lock-screen')).toBe(false);
});

test('with the lock on, the app asks for unlock and opens after it', async () => {
  mockProfile = returning(true);
  const tree = await render();
  expect(has(tree, 'lock-screen')).toBe(true);
  expect(mockLock.asked).toBe(1);

  await ReactTestRenderer.act(async () => mockLock.listener?.(false));
  expect(has(tree, 'lock-screen')).toBe(false);
  expect(has(tree, 'age')).toBe(true);

  // Back from a long trip away: locked again.
  await ReactTestRenderer.act(async () => mockLock.listener?.(true));
  expect(has(tree, 'lock-screen')).toBe(true);
});

test('data that cannot be opened is said so, never replaced by a fresh start', async () => {
  mockProfile = returning(false);
  mockOpenFails = 1;
  const tree = await render();
  expect(has(tree, 'data-unavailable')).toBe(true);
  expect(has(tree, 'sign-in')).toBe(false);

  const retry = tree.root.find(
    n => n.props.testID === 'retry' && n.props.onPress,
  );
  await ReactTestRenderer.act(async () => retry.props.onPress());
  expect(has(tree, 'data-unavailable')).toBe(false);
  expect(has(tree, 'age')).toBe(true);
});
