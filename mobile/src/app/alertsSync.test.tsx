import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { AlertDevice, DeviceAlert } from '../core/alerts';
import { PlanMath } from '../domain/plan';
import type { HomeState } from '../features/plan/hooks/useHome';
import { I18nProvider } from '../i18n';
import { recordedEngine } from '../test/fakeEngine';
import { ARJUN } from '../test/fakeStore';
import { replanAlerts, useAlertsSync } from './alertsSync';

jest.mock('../core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: { call: jest.fn(), contractVersion: () => 1 },
}));
jest.mock('../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: { call: jest.fn(), onChanged: jest.fn() },
}));
jest.mock('../core/specs/NativePayPlanAlerts', () => ({}));

jest.setTimeout(30000);

const math = new PlanMath(recordedEngine());

function phone(allowed = false) {
  const log = {
    state: null as string | null,
    shown: [] as DeviceAlert[],
    scheduled: [] as DeviceAlert[],
    asked: 0,
  };
  const device: AlertDevice = {
    read: async () => log.state,
    write: async json => {
      log.state = json;
    },
    schedule: async alerts => {
      log.scheduled = alerts;
    },
    show: async alerts => {
      log.shown.push(...alerts);
    },
    allowed: () => allowed,
    ask: async () => {
      log.asked += 1;
      return true;
    },
    openSettings: () => {},
  };
  return { device, log };
}

/** Arjun on 20 December at noon: ₹16,500 of ₹20,250 spent (81%). */
const home = {
  loading: false,
  failed: false,
  spendMonth: 2025000,
  spent: 1650000,
  spendLeft: 375000,
  daily: 22000,
  spends: [],
  cycle: {
    id: 1,
    scheduled: '2026-12-07',
    start: '2026-12-07',
    end: '2027-01-06',
    partial: false,
  },
  nextPayDay: '2027-01-07',
} as unknown as HomeState;

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  act(() => mounted.splice(0).forEach(r => r.unmount()));
});

async function mount(device: AlertDevice) {
  const ref: { sync: ((h: HomeState) => void) | null } = { sync: null };
  function Probe() {
    ref.sync = useAlertsSync(math, {
      device,
      store: { fixedCosts: async () => ARJUN.fixedCosts },
      now: () => new Date(2026, 11, 20, 12, 0),
    });
    return null;
  }
  await act(async () => {
    mounted.push(
      ReactTestRenderer.create(
        <I18nProvider language="en">
          <Probe />
        </I18nProvider>,
      ),
    );
  });
  return async (h: HomeState) => {
    await act(async () => {
      ref.sync!(h);
      await new Promise(r => setTimeout(r, 0));
    });
  };
}

test('Spend at 80% shows one alert in the app language, with engine amounts', async () => {
  const { device, log } = phone(true);
  const sync = await mount(device);
  await sync(home);
  expect(log.shown).toEqual([
    {
      id: 'limit:2026-12-07:80',
      kind: 'limit',
      fireAt: new Date(2026, 11, 20, 12, 0).getTime(),
      title: 'Spend is 80% used',
      body: '₹3,750 left this month, ₹220 a day.',
    },
  ]);
  await sync({ ...home });
  expect(log.shown.length).toBe(1);
});

test('bills and the pay-day reminder are scheduled, in the words the user reads', async () => {
  const { device, log } = phone(true);
  const sync = await mount(device);
  await sync(home);
  const rent = log.scheduled.find(a => a.id === 'bill:2:2027-01-05');
  expect(rent?.title).toBe('Rent is due tomorrow');
  expect(rent?.body).toBe('₹12,000 due on 5 January.');
  const salary = log.scheduled.find(a => a.kind === 'salary');
  expect(salary?.title).toBe('Pay day today');
  expect(salary?.fireAt).toBe(new Date(2027, 0, 7, 20, 0).getTime());
});

test("Android's notification prompt is shown once", async () => {
  const { device, log } = phone(false);
  const sync = await mount(device);
  await sync(home);
  await sync({ ...home });
  expect(log.asked).toBe(1);
});

test('80%/100% alerts stay unsent while permission is off and fire once permission is granted', async () => {
  let allowed = false;
  const log = {
    state: null as string | null,
    shown: [] as DeviceAlert[],
    scheduled: [] as DeviceAlert[],
  };
  const device: AlertDevice = {
    read: async () => log.state,
    write: async json => {
      log.state = json;
    },
    schedule: async alerts => {
      log.scheduled = alerts;
    },
    show: async alerts => {
      log.shown.push(...alerts);
    },
    allowed: () => allowed,
    ask: async () => false,
    openSettings: () => {},
  };
  const sync = await mount(device);
  await sync(home);
  expect(log.shown).toEqual([]);
  expect(JSON.parse(log.state!).memory.sent).toEqual([]);

  allowed = true;
  await sync({ ...home });
  expect(log.shown).toHaveLength(1);
  expect(log.shown[0].id).toBe('limit:2026-12-07:80');
  expect(JSON.parse(log.state!).memory.sent).toEqual(['limit:2026-12-07:80']);
});

test('a settings change plans again with the last figures', async () => {
  const { device, log } = phone(true);
  const sync = await mount(device);
  await sync(home);
  log.state = JSON.stringify({
    ...JSON.parse(log.state!),
    settings: { bills: false, salary: false, weekly: false },
  });
  await act(async () => {
    replanAlerts();
    await new Promise(r => setTimeout(r, 0));
  });
  expect(log.scheduled).toEqual([]);
});

test('nothing is planned while Home is loading or failed', async () => {
  const { device, log } = phone(true);
  const sync = await mount(device);
  await sync({ ...home, loading: true });
  await sync({ ...home, failed: true });
  expect(log.state).toBeNull();
});
