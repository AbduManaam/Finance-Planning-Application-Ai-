import type { Cycle, FixedCost, Spend } from '../core/store';
import { recordedEngine } from '../test/fakeEngine';
import { ARJUN } from '../test/fakeStore';
import {
  DEFAULT_ALERT_SETTINGS,
  EMPTY_MEMORY,
  afterQuiet,
  alertStateJson,
  billDueDays,
  inQuiet,
  limitLevel,
  planAlerts,
  readAlertState,
  sundays,
  timeOn,
  type AlertMemory,
  type AlertSettings,
  type AlertWords,
  type MonthState,
} from './alerts';
import { PlanMath } from './plan';

jest.mock('../core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: { call: jest.fn(), contractVersion: () => 1 },
}));
jest.mock('../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: { call: jest.fn(), onChanged: jest.fn() },
}));

jest.setTimeout(30000);

const math = new PlanMath(recordedEngine());

/** Arjun's December: 75·15·10 gives ₹20,250 Spend, pay day the 7th. */
const DECEMBER: Cycle = {
  id: 1,
  scheduled: '2026-12-07',
  start: '2026-12-07',
  end: '2027-01-06',
  partial: false,
};

const spend = (
  id: number,
  amountPaise: number,
  spentOn: string,
  bucketKind: Spend['bucketKind'] = 'spend',
): Spend => ({
  id,
  amountPaise,
  bucketName: bucketKind === 'spend' ? 'Spend' : 'Save',
  bucketKind,
  category: null,
  note: null,
  spentOn,
  source: 'manual',
});

/** Shows the paise the planner hands over, so tests see exact engine numbers. */
const words: AlertWords = {
  limit: (level, left, daily) => [`limit ${level}`, `${left} ${daily}`],
  salary: () => ['salary', ''],
  bill: (name, amount, due) => [`bill ${name}`, `${amount} ${due}`],
  weekly: (spent, left, daily) => ['weekly', `${spent} ${left} ${daily}`],
  smsUnsorted: () => ['sms unsorted', 'unsorted'],
  lowFunded: shortfall => ['low funded', `${shortfall}`],
};

const month = (over: Partial<MonthState> = {}): MonthState => ({
  cycle: DECEMBER,
  spendMonth: 2025000,
  spent: 0,
  spendLeft: 2025000,
  daily: 67500,
  spends: [],
  nextPayDay: '2027-01-07',
  ...over,
});

const only = (s: Partial<AlertSettings>): AlertSettings => ({
  ...DEFAULT_ALERT_SETTINGS,
  limits: false,
  salary: false,
  bills: false,
  weekly: false,
  ...s,
});

const plan = (input: {
  now: Date;
  settings?: AlertSettings;
  memory?: AlertMemory;
  month?: MonthState;
  fixedCosts?: FixedCost[];
  smsEnabled?: boolean;
}) =>
  planAlerts({
    settings: DEFAULT_ALERT_SETTINGS,
    memory: EMPTY_MEMORY,
    month: month(),
    fixedCosts: [],
    math,
    words,
    ...input,
  });

describe('quiet hours (FR-44)', () => {
  const quiet = DEFAULT_ALERT_SETTINGS; // 10 PM – 7 AM

  test('an alert at 11 PM waits until 7 AM the next day', () => {
    expect(afterQuiet(new Date(2026, 11, 11, 23, 0), quiet)).toEqual(
      new Date(2026, 11, 12, 7, 0),
    );
  });

  test('an alert at 6 AM waits until 7 AM the same day', () => {
    expect(afterQuiet(new Date(2026, 11, 11, 6, 0), quiet)).toEqual(
      new Date(2026, 11, 11, 7, 0),
    );
  });

  test('outside quiet hours, and with them off, nothing waits', () => {
    const noon = new Date(2026, 11, 11, 12, 0);
    expect(afterQuiet(noon, quiet)).toEqual(noon);
    const late = new Date(2026, 11, 11, 23, 0);
    expect(afterQuiet(late, { ...quiet, quiet: false })).toEqual(late);
    expect(inQuiet(late, quiet)).toBe(true);
    expect(inQuiet(noon, quiet)).toBe(false);
  });

  test('quiet hours inside one day (1 PM – 3 PM)', () => {
    const s = { ...quiet, quietFrom: 13 * 60, quietTo: 15 * 60 };
    expect(afterQuiet(new Date(2026, 11, 11, 14, 30), s)).toEqual(
      new Date(2026, 11, 11, 15, 0),
    );
    expect(afterQuiet(new Date(2026, 11, 11, 15, 0), s)).toEqual(
      new Date(2026, 11, 11, 15, 0),
    );
  });
});

test('limit levels: 80% and 100% (FR-42)', () => {
  expect(limitLevel(79)).toBeNull();
  expect(limitLevel(80)).toBe(80);
  expect(limitLevel(99)).toBe(80);
  expect(limitLevel(100)).toBe(100);
  expect(limitLevel(140)).toBe(100);
});

test('bill due days: monthly costs and anchored 2/3/6/12-month costs step forward cleanly', () => {
  const cost = (id: number, dueDay: number, over: Partial<FixedCost> = {}) => ({
    ...ARJUN.fixedCosts[0],
    id,
    dueDay,
    ...over,
  });
  const due = billDueDays(
    [
      cost(1, 31),
      // No anchor month: still skipped so old costs without a due month stay safe.
      cost(2, 5, { repeatMonths: 3 }),
      // Ends 31 January 2027 (epoch day 20849).
      cost(3, 10, { endsOnEpochDay: 20849 }),
      // Quarterly from Dec 2026 -> due Mar 2027 (not Jan/Feb).
      cost(4, 15, { repeatMonths: 3, nextDueYearMonth: 202612 }),
      // Yearly anchored in Apr 2027 -> not due yet in Jan–Mar.
      cost(5, 20, { repeatMonths: 12, nextDueYearMonth: 202704 }),
      // Every 2 months from Feb 2027 on day 30 -> clamped to 28 Feb 2027.
      cost(6, 30, { repeatMonths: 2, nextDueYearMonth: 202702 }),
    ],
    '2027-01-12',
    '2027-03-15',
  );
  expect(due.map(d => `${d.cost.id} ${d.due}`)).toEqual([
    '1 2027-01-31',
    '1 2027-02-28',
    '6 2027-02-28',
    '4 2027-03-15',
  ]);
});

test('Sundays in a range', () => {
  expect(sundays('2026-12-11', '2027-01-06')).toEqual([
    '2026-12-13',
    '2026-12-20',
    '2026-12-27',
    '2027-01-03',
  ]);
  expect(sundays('2026-12-13', '2026-12-13')).toEqual(['2026-12-13']);
});

describe('Spend 80% and 100% (FR-42)', () => {
  const NOON = new Date(2026, 11, 20, 12, 0);
  const at80 = month({ spent: 1650000, spendLeft: 375000, daily: 22000 });

  test('Spend at 80% sends one alert, then never again that month', async () => {
    const first = await plan({
      now: NOON,
      settings: only({ limits: true }),
      month: at80,
    });
    expect(first?.now).toEqual([
      {
        id: 'limit:2026-12-07:80',
        kind: 'limit',
        fireAt: NOON.getTime(),
        title: 'limit 80',
        body: '375000 22000',
      },
    ]);
    const again = await plan({
      now: NOON,
      settings: only({ limits: true }),
      memory: first!.memory,
      month: at80,
    });
    expect(again?.now).toEqual([]);
    expect(again?.scheduled).toEqual([]);
  });

  test('below 80%, nothing', async () => {
    const r = await plan({
      now: NOON,
      settings: only({ limits: true }),
      month: month({ spent: 1600000, spendLeft: 425000, daily: 25000 }),
    });
    expect(r?.now).toEqual([]);
    expect(r?.memory.sent).toEqual([]);
  });

  test('jumping straight past 100% sends only the 100% alert', async () => {
    const r = await plan({
      now: NOON,
      settings: only({ limits: true }),
      month: month({ spent: 2100000, spendLeft: -75000, daily: 0 }),
    });
    expect(r?.now.map(a => a.id)).toEqual(['limit:2026-12-07:100']);
    expect(r?.memory.sent).toEqual([
      'limit:2026-12-07:80',
      'limit:2026-12-07:100',
    ]);
  });

  test('during quiet hours the alert waits until they end, with current figures', async () => {
    const night = new Date(2026, 11, 20, 23, 0);
    const r = await plan({
      now: night,
      settings: only({ limits: true, quiet: true }),
      month: at80,
    });
    expect(r?.now).toEqual([]);
    const morning = new Date(2026, 11, 21, 7, 0).getTime();
    expect(r?.scheduled).toEqual([
      {
        id: 'limit:2026-12-07:80',
        kind: 'limit',
        fireAt: morning,
        title: 'limit 80',
        body: '375000 22000',
      },
    ]);
    // Planned again before 7 AM: still waiting, still once.
    const again = await plan({
      now: new Date(2026, 11, 21, 6, 0),
      settings: only({ limits: true, quiet: true }),
      memory: r!.memory,
      month: at80,
    });
    expect(again?.now).toEqual([]);
    expect(again?.scheduled.map(a => a.fireAt)).toEqual([morning]);
  });

  test('a new month starts the count again', async () => {
    const memory: AlertMemory = {
      ...EMPTY_MEMORY,
      sent: ['limit:2026-11-07:80', 'limit:2026-11-07:100'],
    };
    const r = await plan({
      now: NOON,
      settings: only({ limits: true }),
      memory,
      month: at80,
    });
    expect(r?.now.map(a => a.id)).toEqual(['limit:2026-12-07:80']);
    expect(r?.memory.sent).toEqual(['limit:2026-12-07:80']);
  });

  test('turned off, it never fires (FR-44)', async () => {
    const r = await plan({
      now: NOON,
      settings: only({}),
      month: at80,
    });
    expect(r?.now).toEqual([]);
    expect(r?.scheduled).toEqual([]);
  });
});

describe('pay day (FR-43, FR-84)', () => {
  test('8 PM on the pay day, skipped if a credit came in from 5 days before', async () => {
    const r = await plan({
      now: new Date(2027, 0, 5, 9, 0),
      settings: only({ salary: true }),
    });
    expect(r?.scheduled).toEqual([
      {
        id: 'salary:2027-01-07',
        kind: 'salary',
        fireAt: new Date(2027, 0, 7, 20, 0).getTime(),
        title: 'salary',
        body: '',
        creditSince: new Date(2027, 0, 2, 0, 0).getTime(),
      },
    ]);
  });

  test('after 8 PM on the pay day, or once it has passed, nothing is scheduled', async () => {
    for (const now of [
      new Date(2027, 0, 7, 20, 30),
      new Date(2027, 0, 8, 9, 0),
    ]) {
      const r = await plan({ now, settings: only({ salary: true }) });
      expect(r?.scheduled).toEqual([]);
    }
  });

  test('quiet hours from 7 PM move it to the next morning', async () => {
    const r = await plan({
      now: new Date(2027, 0, 5, 9, 0),
      settings: only({ salary: true, quietFrom: 19 * 60 }),
    });
    expect(r?.scheduled[0].fireAt).toBe(new Date(2027, 0, 8, 7, 0).getTime());
  });
});

describe('bills due (FR-43)', () => {
  test("Arjun's Rent, EMI and Bills: 9 AM the day before each is due", async () => {
    const r = await plan({
      now: new Date(2026, 11, 20, 12, 0),
      settings: only({ bills: true }),
      fixedCosts: ARJUN.fixedCosts,
    });
    const rent = r?.scheduled.find(a => a.id.startsWith('bill:2:'));
    expect(rent).toEqual({
      id: 'bill:2:2027-01-05',
      kind: 'bill',
      fireAt: new Date(2027, 0, 4, 9, 0).getTime(),
      title: 'bill Rent',
      body: '1200000 2027-01-05',
    });
    expect(r?.scheduled.every(a => a.kind === 'bill')).toBe(true);
    expect(r?.scheduled.length).toBe(ARJUN.fixedCosts.length);
  });
});

describe('weekly summary (FR-43)', () => {
  test('each Sunday at 7 PM this month: the week spent, Spend left, a day for the days left', async () => {
    const r = await plan({
      now: new Date(2026, 11, 18, 12, 0),
      settings: only({ weekly: true }),
      month: month({
        spent: 700000,
        spendLeft: 1325000,
        daily: 66250,
        spends: [
          spend(1, 300000, '2026-12-10'),
          spend(2, 250000, '2026-12-15'),
          spend(3, 150000, '2026-12-18'),
          spend(4, 500000, '2026-12-16', 'save'),
        ],
      }),
    });
    expect(r?.scheduled.map(a => [a.id, a.body])).toEqual([
      // 14–20 Dec: ₹2,500 + ₹1,500; ₹13,250 over 18 days = ₹736.
      ['weekly:2026-12-20', '400000 1325000 73600'],
      ['weekly:2026-12-27', '0 1325000 120400'],
      ['weekly:2027-01-03', '0 1325000 331200'],
    ]);
    expect(r?.scheduled[0].fireAt).toBe(
      new Date(2026, 11, 20, 19, 0).getTime(),
    );
  });
});

describe('weekly unsorted SMS reminder (FR-33)', () => {
  test('schedules Sunday 7 PM reminders when SMS tracking is enabled', async () => {
    const off = await plan({
      now: new Date(2026, 11, 18, 12, 0),
      settings: only({}),
    });
    expect(off?.scheduled).toEqual([]);

    const on = await plan({
      now: new Date(2026, 11, 18, 12, 0),
      settings: only({}),
      smsEnabled: true,
    });
    expect(on?.scheduled.map(a => [a.id, a.kind])).toEqual([
      ['sms_unsorted:2026-12-20', 'sms_unsorted'],
      ['sms_unsorted:2026-12-27', 'sms_unsorted'],
      ['sms_unsorted:2027-01-03', 'sms_unsorted'],
    ]);
    expect(on?.scheduled[0].fireAt).toBe(
      new Date(2026, 11, 20, 19, 0).getTime(),
    );
  });
});

test('saved state reads back, and bad values fall back to defaults', () => {
  const state = {
    settings: { ...DEFAULT_ALERT_SETTINGS, weekly: false, quietFrom: 1290 },
    memory: {
      sent: ['limit:2026-12-07:80'],
      deferred: { id: 'limit:2026-12-07:80', level: 80 as const, fireAt: 5 },
      asked: true,
    },
  };
  expect(readAlertState(alertStateJson(state))).toEqual(state);
  expect(readAlertState(null)).toEqual({
    settings: DEFAULT_ALERT_SETTINGS,
    memory: EMPTY_MEMORY,
  });
  expect(
    readAlertState(
      '{"settings":{"quietFrom":99999,"limits":"yes"},"memory":{"sent":[1]}}',
    ),
  ).toEqual({ settings: DEFAULT_ALERT_SETTINGS, memory: EMPTY_MEMORY });
  expect(readAlertState('not json').settings).toEqual(DEFAULT_ALERT_SETTINGS);
  expect(timeOn('2026-12-20', 19 * 60)).toEqual(new Date(2026, 11, 20, 19, 0));
});

describe('low funded cycle shortfall alert (ADR-0011)', () => {
  test('fires once per cycle when reported funds fall below protected obligations, respecting quiet hours', async () => {
    const r = await plan({
      now: new Date(2026, 11, 18, 12, 0),
      settings: only({ limits: true }),
      month: month({
        spent: 1_600_000,
        spendLeft: 425_000,
        daily: 25_000,
        fundedShortfall: 300_000,
      }),
    });
    expect(r?.now.map(a => [a.id, a.kind, a.body])).toEqual([
      ['low_funded:2026-12-07', 'low_funded', '300000'],
    ]);

    const second = await plan({
      now: new Date(2026, 11, 18, 14, 0),
      settings: only({ limits: true }),
      memory: r?.memory,
      month: month({
        spent: 1_600_000,
        spendLeft: 425_000,
        daily: 25_000,
        fundedShortfall: 300_000,
      }),
    });
    expect(second?.now).toEqual([]);

    const quiet = await plan({
      now: new Date(2026, 11, 18, 22, 30),
      settings: only({ limits: true, quiet: true }),
      month: month({
        spent: 1_600_000,
        spendLeft: 425_000,
        daily: 25_000,
        fundedShortfall: 250_000,
      }),
    });
    expect(quiet?.now).toEqual([]);
    expect(quiet?.scheduled.map(a => [a.id, a.kind])).toEqual([
      ['low_funded:2026-12-07', 'low_funded'],
    ]);
  });
});
