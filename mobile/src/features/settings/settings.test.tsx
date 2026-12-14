import React from 'react';
import ReactTestRenderer, { act as rtlAct } from 'react-test-renderer';
import type { LockTransport } from '../../core/lock';
import type { Font, Language } from '../../core/store';
import { I18nProvider } from '../../i18n';
import { useSettings, type SettingsDeps } from './hooks/useSettings';
import { SettingsScreen } from './screens/SettingsScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
// The default dependencies are TurboModules, which do not exist under Jest.
jest.mock('../../core/specs/NativePayPlanLock', () => ({
  __esModule: true,
  default: {
    isAvailable: () => false,
    isLocked: () => false,
    authenticate: async () => false,
    onLockChanged: () => ({ remove: () => {} }),
  },
}));
jest.mock('../../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: {
    call: jest.fn(async () =>
      JSON.stringify({
        ok: true,
        result: { language: 'en', font: 'system', appLockEnabled: false },
      }),
    ),
    onChanged: jest.fn(),
  },
}));

function fakes(opts: {
  available: boolean;
  passes: boolean;
  lockOn?: boolean;
}) {
  const calls: string[] = [];
  const lock: LockTransport = {
    isAvailable: () => opts.available,
    isLocked: () => false,
    authenticate: async title => {
      calls.push(`prompt:${title}`);
      return opts.passes;
    },
    onLockChanged: () => ({ remove: () => {} }),
  };
  let failNext = false;
  const store = {
    profile: async () =>
      ({ language: 'ml', appLockEnabled: opts.lockOn ?? false } as never),
    setLanguage: async (l: Language) => {
      if (failNext) {
        throw new Error('disk');
      }
      calls.push(`language:${l}`);
      return null;
    },
    setAppLock: async (enabled: boolean) => {
      calls.push(`lock:${enabled}`);
      return null;
    },
    setFont: async (font: Font) => {
      calls.push(`font:${font}`);
      return null;
    },
    setDailyFloor: async (paise: number) => {
      if (failNext) {
        throw new Error('disk');
      }
      calls.push(`floor:${paise}`);
      return null;
    },
  };
  const deps: SettingsDeps = {
    lock,
    store,
    openSecuritySettings: async () => {
      calls.push('security');
    },
  };
  return { deps, calls, failSaves: () => (failNext = true) };
}

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  ReactTestRenderer.act(() => mounted.splice(0).forEach(r => r.unmount()));
});

async function render(
  deps: SettingsDeps,
  onLanguage = (_: Language) => {},
  onFont = (_: Font) => {},
) {
  const ref: { current: ReturnType<typeof useSettings> | null } = {
    current: null,
  };
  function Probe() {
    ref.current = useSettings(onLanguage, deps, onFont);
    return null;
  }
  await ReactTestRenderer.act(async () => {
    mounted.push(ReactTestRenderer.create(<Probe />));
  });
  const act = (f: (s: ReturnType<typeof useSettings>) => unknown) =>
    ReactTestRenderer.act(async () => {
      await f(ref.current!);
    });
  return { get: () => ref.current!, act };
}

test('shows the saved language and lock setting', async () => {
  const { deps } = fakes({ available: true, passes: true, lockOn: true });
  const { get } = await render(deps);
  expect(get().loaded).toBe(true);
  expect(get().language).toBe('ml');
  expect(get().lockEnabled).toBe(true);
});

test('choosing a language saves it and switches the strings', async () => {
  const { deps, calls } = fakes({ available: true, passes: true });
  const chosen: Language[] = [];
  const { get, act } = await render(deps, l => chosen.push(l));
  await act(s => s.chooseLanguage('en'));
  expect(calls).toEqual(['language:en']);
  expect(chosen).toEqual(['en']);
  expect(get().language).toBe('en');
});

test("the font is the phone's own until another is chosen, then redraws the app", async () => {
  const { deps, calls } = fakes({ available: true, passes: true });
  const chosen: Font[] = [];
  const { get, act } = await render(deps, undefined, f => chosen.push(f));
  expect(get().font).toBe('system');
  await act(s => s.chooseFont('serif'));
  expect(calls).toEqual(['font:serif']);
  expect(chosen).toEqual(['serif']);
  expect(get().font).toBe('serif');
});

test('a failed save says so and keeps the old language', async () => {
  const { deps, failSaves } = fakes({ available: true, passes: true });
  const { get, act } = await render(deps);
  failSaves();
  await act(s => s.chooseLanguage('en'));
  expect(get().failed).toBe(true);
  expect(get().language).toBe('ml');
});

test('with no screen lock, the switch explains and saves nothing', async () => {
  const { deps, calls } = fakes({ available: false, passes: true });
  const { get, act } = await render(deps);
  await act(s => s.setLock(true, 'Confirm'));
  expect(get().explaining).toBe(true);
  expect(get().lockEnabled).toBe(false);
  expect(calls).toEqual([]);

  await act(s => s.openSecuritySettings());
  expect(get().explaining).toBe(false);
  expect(calls).toEqual(['security']);
});

test('turning the lock on needs one successful unlock', async () => {
  const failed = fakes({ available: true, passes: false });
  const a = await render(failed.deps);
  await a.act(s => s.setLock(true, 'Confirm'));
  expect(failed.calls).toEqual(['prompt:Confirm']);
  expect(a.get().lockEnabled).toBe(false);

  const passed = fakes({ available: true, passes: true });
  const b = await render(passed.deps);
  await b.act(s => s.setLock(true, 'Confirm'));
  expect(passed.calls).toEqual(['prompt:Confirm', 'lock:true']);
  expect(b.get().lockEnabled).toBe(true);
});

test('turning the lock off is always allowed, even without a screen lock', async () => {
  const { deps, calls } = fakes({
    available: false,
    passes: false,
    lockOn: true,
  });
  const { get, act } = await render(deps);
  await act(s => s.setLock(false, 'Confirm'));
  expect(calls).toEqual(['lock:false']);
  expect(get().lockEnabled).toBe(false);
  expect(get().explaining).toBe(false);
});

test('Settings exposes Income, Fixed costs and Goal rows', async () => {
  const onIncomes = jest.fn();
  const onFixedCosts = jest.fn();
  const onGoals = jest.fn();
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await rtlAct(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <SettingsScreen
          onLanguage={jest.fn()}
          onBack={jest.fn()}
          onIncomes={onIncomes}
          onFixedCosts={onFixedCosts}
          onGoals={onGoals}
        />
      </I18nProvider>,
    );
    mounted.push(tree);
  });
  const tap = async (id: string) => {
    await rtlAct(async () => {
      tree!.root.findByProps({ testID: id }).props.onPress();
    });
  };
  await tap('open-income');
  await tap('open-fixed-costs');
  await tap('open-goals');
  expect(onIncomes).toHaveBeenCalledTimes(1);
  expect(onFixedCosts).toHaveBeenCalledTimes(1);
  expect(onGoals).toHaveBeenCalledTimes(1);
});

test('daily spend floor saves and resets to default ₹200 (FR-18)', async () => {
  const { deps, calls } = fakes({ available: true, passes: true });
  const { get, act } = await render(deps);
  expect(get().dailyFloorPaise).toBe(20000);
  await act(s => s.saveDailyFloor(35000));
  expect(calls).toEqual(['floor:35000']);
  expect(get().dailyFloorPaise).toBe(35000);
});
