import React from 'react';
import { PermissionsAndroid } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type {
  SmsAccount,
  SmsItem,
  SmsRule,
  Spend,
} from '../../core/store/types';
import { SmsReviewScreen } from './screens/SmsReviewScreen';
import { SmsSettingsScreen } from './screens/SmsSettingsScreen';
import { SmsSetupScreen } from './screens/SmsSetupScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

/** An in-memory SMS inbox behind the store's JSON envelope, like PayPlanStore.kt. */
const mockDb = {
  enabled: false,
  askAfter: null as string | null,
  items: [] as SmsItem[],
  spends: [] as Spend[],
  rules: [] as SmsRule[],
  accounts: [] as SmsAccount[],
  unsorted: 0,
  catchUps: 0,
  /** Answered elsewhere (the notification) before the screen's answer lands. */
  answerElsewhere: false,
  /** The current plan month's first day; null before the first month. */
  cycleStart: null as string | null,
};

function mockHandle(method: string, r: any): unknown {
  const db = mockDb;
  const item = () => {
    const found = db.items.find(i => i.id === r.id);
    if (
      !found ||
      db.answerElsewhere ||
      (found.status !== 'pending' && found.status !== 'later')
    ) {
      db.answerElsewhere = false;
      if (found) {
        found.status = 'ignored';
      }
      throw { code: 'rejected', message: 'already answered' };
    }
    return found;
  };
  switch (method) {
    case 'sms.settings':
      return {
        enabled: db.enabled,
        askAfter: db.askAfter,
        pending: db.items.filter(i => i.status === 'pending').length,
        unsorted:
          db.unsorted || db.items.filter(i => i.status === 'unsorted').length,
      };
    case 'sms.setEnabled':
      db.enabled = r.enabled;
      db.askAfter = null;
      return null;
    case 'sms.askAfter':
      db.askAfter = r.day;
      return null;
    case 'sms.waiting':
      return db.items.filter(i => ['pending', 'later'].includes(i.status));
    case 'sms.answered':
      return db.items.filter(i =>
        [
          'tracked',
          'ignored',
          'income',
          'not_in_plan',
          'done',
          'wallet',
        ].includes(i.status),
      );
    case 'sms.unsorted':
      return db.items.filter(i => i.status === 'unsorted');
    case 'sms.dismissUnsorted': {
      const it = db.items.find(i => i.id === r.id);
      if (it && it.status === 'unsorted') {
        it.status = 'done';
      }
      return null;
    }
    case 'sms.moveToWallet': {
      const it = item();
      it.status = 'wallet';
      return null;
    }
    case 'sms.track': {
      const it = item();
      const spend: Spend = {
        id: 900 + it.id,
        amountPaise: it.amountPaise!,
        bucketName: r.bucketName,
        bucketKind: r.bucketKind,
        category: r.category,
        note: null,
        spentOn: it.sentOn,
        source: 'sms',
      };
      db.spends.push(spend);
      Object.assign(it, { status: 'tracked', spend });
      return { spendId: spend.id };
    }
    case 'sms.dontTrack':
    case 'sms.notInPlan': {
      const it = item();
      if (r.always) {
        db.rules.push({
          id: db.rules.length + 1,
          match: it.counterparty!.toLowerCase(),
        });
      }
      it.status = method === 'sms.dontTrack' ? 'ignored' : 'not_in_plan';
      return null;
    }
    case 'sms.income':
      Object.assign(item(), {
        status: 'income',
        incomeSourceId: r.incomeSourceId,
      });
      return null;
    case 'sms.later':
      item().status = 'later';
      return null;
    case 'sms.applyMatch': {
      const it = item();
      db.spends = db.spends.filter(sp => sp.id !== it.spend!.id);
      it.status = 'done';
      return null;
    }
    case 'sms.undo': {
      const it = db.items.find(i => i.id === r.id)!;
      if (it.status === 'tracked') {
        db.spends = db.spends.filter(sp => sp.id !== it.spend!.id);
        it.spend = null;
      }
      it.status = 'pending';
      return null;
    }
    case 'sms.accounts':
      return db.accounts;
    case 'sms.setAccountTracked':
      db.accounts = db.accounts.map(a =>
        a.last4 === r.last4 ? { ...a, tracked: r.tracked } : a,
      );
      return null;
    case 'cycle.current':
      return db.cycleStart === null
        ? null
        : {
            id: 1,
            scheduled: db.cycleStart,
            start: db.cycleStart,
            end: '2026-12-31',
            partial: false,
          };
    case 'sms.rules':
      return db.rules;
    case 'sms.deleteRule':
      db.rules = db.rules.filter(x => x.id !== r.id);
      return null;
  }
  throw { code: 'unknown_method', message: method };
}

jest.mock('../../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: {
    call: async (method: string, request: string) => {
      try {
        return JSON.stringify({
          result: mockHandle(method, JSON.parse(request)) ?? null,
        });
      } catch (e) {
        return JSON.stringify({ error: e });
      }
    },
    onChanged: () => ({ remove: () => {} }),
  },
}));

const mockPreviewHistory = jest.fn();
const mockConfirmHistory = jest.fn();

jest.mock('../../core/specs/NativePayPlanSms', () => ({
  __esModule: true,
  default: {
    catchUp: async () => {
      mockDb.catchUps += 1;
      return 0;
    },
    clearNotifications: () => {},
    previewHistory: (days: number) => mockPreviewHistory(days),
    confirmHistory: (days: number, ids: string) =>
      mockConfirmHistory(days, ids),
  },
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;

async function render(ui: React.ReactElement) {
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(ui);
  });
  return tree!;
}

async function press(tree: Renderer, id: string) {
  const target = tree.root.findAll(
    n => n.props.testID === id && typeof n.props.onPress === 'function',
  )[0];
  if (!target) {
    throw new Error(`nothing to press: ${id}`);
  }
  await act(async () => {
    await target.props.onPress();
  });
}

const has = (tree: Renderer, id: string) =>
  tree.root.findAll(n => n.props.testID === id).length > 0;

const text = (tree: Renderer) =>
  tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => [n.props.children].flat().join(''))
    .join('\n');

const item = (over: Partial<SmsItem>): SmsItem => ({
  id: 1,
  direction: 'debit',
  kind: 'normal',
  amountPaise: 45000,
  counterparty: 'ZUDIO',
  accountLast4: '1234',
  sentOn: '2026-12-10',
  sentAtEpochMs: 0,
  status: 'pending',
  spend: null,
  incomeSourceId: null,
  ...over,
});

const BUCKETS = [
  { name: 'Spend', kind: 'spend' as const },
  { name: 'Save', kind: 'save' as const },
];
const INCOMES = [
  { id: 1, name: 'Salary', salary: true },
  { id: 2, name: 'Freelance', salary: false },
];

function review(
  over: Partial<React.ComponentProps<typeof SmsReviewScreen>> = {},
) {
  return (
    <SmsReviewScreen
      buckets={BUCKETS}
      incomes={INCOMES}
      salaryDue={false}
      onStartMonth={async () => true}
      onBack={() => {}}
      {...over}
    />
  );
}

beforeEach(() => {
  Object.assign(mockDb, {
    enabled: true,
    askAfter: null,
    items: [],
    spends: [],
    rules: [],
    accounts: [],
    unsorted: 0,
    catchUps: 0,
    answerElsewhere: false,
    cycleStart: null,
  });
});

describe('bank SMS review (UC-2, FR-27–FR-31)', () => {
  test('a debit is shown with amount, shop and account, and one tap adds it to a bucket', async () => {
    mockDb.items = [item({})];
    const tree = await render(review());
    expect(text(tree)).toContain('₹450 at ZUDIO');
    expect(text(tree)).toContain('10 December · A/c ··1234');
    expect(mockDb.catchUps).toBe(1);

    await press(tree, 'sms-item-1-bucket-Spend');
    expect(mockDb.spends).toEqual([
      expect.objectContaining({
        amountPaise: 45000,
        bucketName: 'Spend',
        bucketKind: 'spend',
        spentOn: '2026-12-10',
        source: 'sms',
      }),
    ]);
    expect(has(tree, 'sms-item-1')).toBe(false);
    expect(text(tree)).toContain('Added to Spend · 10 December');
    expect(text(tree)).toContain('Added to Spend · 10 December · A/c ··1234');

    // Undo takes the spend out again and the item waits once more.
    await press(tree, 'sms-undo-1');
    expect(mockDb.spends).toEqual([]);
    expect(has(tree, 'sms-item-1')).toBe(true);
  });

  test('Don’t track leaves the plan alone; “Never track” also remembers the sender', async () => {
    mockDb.items = [item({}), item({ id: 2, counterparty: 'RAHUL K' })];
    const tree = await render(review());
    expect(text(tree)).toContain('Never track RAHUL K');
    await press(tree, 'sms-item-1-dont-track');
    await press(tree, 'sms-item-2-never');
    expect(mockDb.spends).toEqual([]);
    expect(mockDb.items.map(i => i.status)).toEqual(['ignored', 'ignored']);
    expect(mockDb.rules).toEqual([{ id: 1, match: 'rahul k' }]);
  });

  test('an SMS from before the plan month says where it went; older ones can be skipped together', async () => {
    mockDb.cycleStart = '2026-12-01';
    mockDb.items = [
      item({ id: 1, sentOn: '2026-11-26', counterparty: 'SEVEN D OR' }),
      item({ id: 2, sentOn: '2026-11-23', counterparty: 'SACHIN P' }),
      item({ id: 3, sentOn: '2026-11-19', counterparty: 'AJFAN K' }),
      item({ id: 4, sentOn: '2026-12-05' }),
    ];
    const tree = await render(review());
    expect(text(tree)).toContain(
      '3 SMS are from before your plan started on 1 December.',
    );

    await press(tree, 'sms-item-1-bucket-Spend');
    expect(text(tree)).toContain(
      "Added to Spend · 26 November It counts in November, so this month's numbers don't change.",
    );
    expect(text(tree)).toContain(
      '2 SMS are from before your plan started on 1 December.',
    );

    // Nothing is skipped until the user taps; then only the older ones.
    await press(tree, 'sms-skip-older');
    expect(mockDb.items.map(i => i.status)).toEqual([
      'tracked',
      'ignored',
      'ignored',
      'pending',
    ]);
    expect(mockDb.rules).toEqual([]);
    expect(has(tree, 'sms-older')).toBe(false);

    // A spend in this month says nothing about another month.
    await press(tree, 'sms-item-4-bucket-Spend');
    expect(text(tree)).toContain('Added to Spend · 5 December');
    expect(text(tree)).not.toContain('It counts in');
  });

  test('a credit waits for the user: income, not part of my plan, or later (FR-30)', async () => {
    mockDb.items = [
      item({
        id: 1,
        direction: 'credit',
        counterparty: 'RAHUL K',
        amountPaise: 800000,
      }),
      item({
        id: 2,
        direction: 'credit',
        counterparty: null,
        amountPaise: 100000,
      }),
      item({
        id: 3,
        direction: 'credit',
        counterparty: 'ANU',
        amountPaise: 50000,
      }),
    ];
    const tree = await render(review());
    expect(text(tree)).toContain('₹8,000 received from RAHUL K');
    expect(text(tree)).toContain('₹1,000 received');
    // Nothing is in a bucket for a credit.
    expect(has(tree, 'sms-item-1-bucket-Spend')).toBe(false);

    await press(tree, 'sms-item-1-income-2');
    await press(tree, 'sms-item-2-not-in-plan');
    await press(tree, 'sms-item-3-later');
    expect(mockDb.items.map(i => [i.status, i.incomeSourceId])).toEqual([
      ['income', 2],
      ['not_in_plan', null],
      ['later', null],
    ]);
    // "Ask me later" stays on the list, marked as waiting.
    expect(has(tree, 'sms-item-3')).toBe(true);
    expect(text(tree)).toContain('Waiting');
    expect(has(tree, 'sms-item-3-later')).toBe(false);
    expect(mockDb.spends).toEqual([]);
  });

  test('an old salary cannot prompt a new month', async () => {
    mockDb.cycleStart = '2026-12-01';
    mockDb.items = [item({ direction: 'credit', sentOn: '2026-11-02' })];
    const tree = await render(review({ salaryDue: true }));
    await press(tree, 'sms-item-1-income-1');
    expect(has(tree, 'sms-salary')).toBe(false);
  });

  test('a salary credit near pay day offers to start the new month (FR-37, FR-83)', async () => {
    mockDb.items = [
      item({ direction: 'credit', counterparty: 'ACME', amountPaise: 4500000 }),
    ];
    const started: boolean[] = [];
    const tree = await render(
      review({
        salaryDue: true,
        onStartMonth: async () => {
          started.push(true);
          return true;
        },
      }),
    );
    expect(has(tree, 'sms-salary')).toBe(false);
    await press(tree, 'sms-item-1-income-1');
    expect(has(tree, 'sms-salary')).toBe(true);
    await press(tree, 'sms-start-month');
    expect(started).toEqual([true]);
    expect(has(tree, 'sms-salary')).toBe(false);
  });

  test('a refund puts the money back in the spend’s own bucket, only when tapped (FR-31)', async () => {
    const spend: Spend = {
      id: 77,
      amountPaise: 349900,
      bucketName: 'Spend',
      bucketKind: 'spend',
      category: null,
      note: null,
      spentOn: '2026-12-06',
      source: 'sms',
    };
    mockDb.spends = [spend];
    mockDb.items = [
      item({
        kind: 'refund',
        direction: 'credit',
        amountPaise: 349900,
        counterparty: 'AMAZON',
        spend,
      }),
    ];
    const tree = await render(review());
    expect(text(tree)).toContain('₹3,499 refund');
    expect(mockDb.spends).toHaveLength(1);
    await press(tree, 'sms-item-1-apply');
    expect(mockDb.spends).toEqual([]);
    expect(text(tree)).toContain('Applied');
    expect(has(tree, 'sms-undo-1')).toBe(false);
  });

  test('an item answered from the notification meanwhile is not an error', async () => {
    mockDb.items = [item({})];
    const tree = await render(review());
    mockDb.answerElsewhere = true;
    await press(tree, 'sms-item-1-bucket-Spend');
    expect(has(tree, 'sms-failed')).toBe(false);
    expect(has(tree, 'sms-item-1')).toBe(false);
    expect(mockDb.spends).toEqual([]);
  });

  test('nothing to sort, and SMS that could not be read, are said plainly', async () => {
    mockDb.unsorted = 2;
    const tree = await render(review());
    expect(has(tree, 'sms-empty')).toBe(true);
    expect(text(tree)).toContain('2 bank SMS could not be read');
  });

  test('ATM withdrawal shows ATM badge, moves to Cash wallet, and supports undo (FR-35)', async () => {
    mockDb.items = [
      item({
        id: 10,
        instrument: 'atm',
        amountPaise: 200000,
        counterparty: 'ATM',
      }),
    ];
    const tree = await render(review());
    expect(text(tree)).toContain('ATM');
    await press(tree, 'sms-item-10-wallet');
    expect(mockDb.spends).toEqual([]);
    expect(has(tree, 'sms-item-10')).toBe(false);
    expect(text(tree)).toContain('Moved to Cash wallet');
    await press(tree, 'sms-undo-10');
    expect(has(tree, 'sms-item-10')).toBe(true);
  });

  test('credit card swipe shows Credit card badge (FR-35)', async () => {
    mockDb.items = [
      item({
        id: 11,
        instrument: 'credit_card',
        amountPaise: 75000,
        counterparty: 'SWIGGY',
      }),
    ];
    const tree = await render(review());
    expect(text(tree)).toContain('Credit card');
  });

  test('unreadable SMS appears in unsorted list and can be marked Done (FR-33)', async () => {
    mockDb.items = [
      item({
        id: 12,
        status: 'unsorted',
        amountPaise: null,
        counterparty: null,
      }),
    ];
    const tree = await render(review());
    expect(has(tree, 'sms-unsorted-list')).toBe(true);
    expect(has(tree, 'sms-unsorted-12')).toBe(true);
    await press(tree, 'sms-unsorted-dismiss-12');
    expect(has(tree, 'sms-unsorted-list')).toBe(false);
  });
});

describe('turning SMS tracking on (FR-27, Play disclosure)', () => {
  const ask = (granted: boolean) =>
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      'android.permission.RECEIVE_SMS': granted ? 'granted' : 'denied',
      'android.permission.READ_SMS': granted ? 'granted' : 'denied',
    } as never);

  beforeEach(() => {
    mockDb.enabled = false;
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  });
  afterEach(() => jest.restoreAllMocks());

  test('the disclosure comes first; Allow asks Android, turns tracking on and reads this month', async () => {
    const asked = ask(true);
    const done: boolean[] = [];
    const tree = await render(
      <SmsSetupScreen
        onDone={on => done.push(on)}
        onBack={() => {}}
        onOpenPhoneSettings={() => {}}
      />,
    );
    expect(text(tree)).toContain('SMS text never leaves your phone');
    expect(asked).not.toHaveBeenCalled();
    await press(tree, 'sms-allow');
    expect(asked).toHaveBeenCalledTimes(1);
    expect(mockDb.enabled).toBe(true);
    expect(mockDb.catchUps).toBe(1);
    expect(done).toEqual([true]);
  });

  test('if Android says no, tracking stays off and the way to the phone settings is shown', async () => {
    ask(false);
    const done: boolean[] = [];
    const tree = await render(
      <SmsSetupScreen
        onDone={on => done.push(on)}
        onBack={() => {}}
        onOpenPhoneSettings={() => {}}
      />,
    );
    await press(tree, 'sms-allow');
    expect(mockDb.enabled).toBe(false);
    expect(has(tree, 'sms-denied')).toBe(true);
    expect(done).toEqual([]);
  });

  test('Not now asks again in a week', async () => {
    const asked = ask(true);
    const done: boolean[] = [];
    const tree = await render(
      <SmsSetupScreen
        onDone={on => done.push(on)}
        onBack={() => {}}
        onOpenPhoneSettings={() => {}}
      />,
    );
    await press(tree, 'sms-not-now');
    expect(asked).not.toHaveBeenCalled();
    expect(mockDb.askAfter).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const days =
      (Date.parse(mockDb.askAfter!) -
        Date.parse(new Date().toISOString().slice(0, 10))) /
      86400000;
    expect(days).toBeGreaterThanOrEqual(6);
    expect(days).toBeLessThanOrEqual(8);
    expect(done).toEqual([false]);
  });
});

describe('SMS settings (app-spec §5A)', () => {
  beforeEach(() => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  });
  afterEach(() => jest.restoreAllMocks());

  const settings = () => (
    <SmsSettingsScreen
      onTurnOn={() => {}}
      onBack={() => {}}
      onOpenPhoneSettings={() => {}}
    />
  );
  test('manual history requires permission and tracking', async () => {
    mockDb.enabled = false;
    expect(has(await render(settings()), 'sms-history')).toBe(false);
    mockDb.enabled = true;
    jest.mocked(PermissionsAndroid.check).mockResolvedValue(false);
    expect(has(await render(settings()), 'sms-history')).toBe(false);
  });
  test('history only commits selected hashes after explicit confirmation, then rescans', async () => {
    mockPreviewHistory.mockReset();
    mockConfirmHistory.mockReset();
    const alert = {
      id: 'first',
      amountPaise: 12000,
      account: '1234',
      who: 'STORE',
      direction: 'debit',
      date: '2026-11-01',
      atm: false,
    };
    mockPreviewHistory.mockResolvedValue(
      JSON.stringify({
        scanned: 12,
        other: 2,
        ignored: 5,
        duplicates: 3,
        items: [alert, { ...alert, id: 'second', atm: true }],
      }),
    );
    mockConfirmHistory.mockResolvedValue(1);
    const tree = await render(settings());
    expect(mockPreviewHistory).not.toHaveBeenCalled();
    await press(tree, 'history-scan');
    expect(mockPreviewHistory).toHaveBeenCalledWith(30);
    expect(text(tree)).toContain('Duplicates 3');
    expect(text(tree)).toContain('Ignored 5');
    expect(text(tree)).toContain('Other SMS 2');
    await press(tree, 'history-item-0');
    await press(tree, 'history-cancel');
    expect(mockConfirmHistory).not.toHaveBeenCalled();
    await press(tree, 'history-days-60');
    await press(tree, 'history-scan');
    expect(mockPreviewHistory).toHaveBeenLastCalledWith(60);
    await press(tree, 'history-days-90');
    expect(has(tree, 'history-confirm')).toBe(false);
    await press(tree, 'history-scan');
    await press(tree, 'history-item-1');
    await press(tree, 'history-confirm');
    expect(mockConfirmHistory).toHaveBeenCalledWith(
      90,
      JSON.stringify(['second']),
    );
    expect(mockDb.spends).toEqual([]);
    expect(text(tree)).toContain('Scan again');
    mockPreviewHistory.mockResolvedValueOnce(
      JSON.stringify({
        scanned: 12,
        other: 2,
        ignored: 5,
        duplicates: 5,
        items: [],
      }),
    );
    await press(tree, 'history-scan');
    expect(has(tree, 'history-confirm')).toBe(false);
    expect(text(tree)).toContain('Duplicates 5');
  });

  test('a denied scan can be retried and does not show stale data', async () => {
    mockPreviewHistory.mockRejectedValueOnce(new Error('permission'));
    const tree = await render(settings());
    await press(tree, 'history-scan');
    expect(text(tree)).toContain('Check SMS permission');
    expect(has(tree, 'history-confirm')).toBe(false);
  });

  test('accounts can be left out, ignored senders forgiven, and tracking turned off', async () => {
    mockDb.accounts = [
      { last4: '1234', tracked: true },
      { last4: '5678', tracked: true },
    ];
    mockDb.rules = [{ id: 1, match: 'rahul k' }];
    const tree = await render(
      <SmsSettingsScreen
        onTurnOn={() => {}}
        onBack={() => {}}
        onOpenPhoneSettings={() => {}}
      />,
    );
    await press(tree, 'sms-account-5678');
    expect(mockDb.accounts[1].tracked).toBe(false);
    await press(tree, 'sms-rule-1');
    expect(mockDb.rules).toEqual([]);
    await press(tree, 'sms-turn-off');
    expect(mockDb.enabled).toBe(false);
    expect(has(tree, 'sms-turn-on')).toBe(true);
  });

  test('turning on goes through the disclosure, never straight to Android', async () => {
    mockDb.enabled = false;
    const opened: boolean[] = [];
    const asked = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    const tree = await render(
      <SmsSettingsScreen
        onTurnOn={() => opened.push(true)}
        onBack={() => {}}
        onOpenPhoneSettings={() => {}}
      />,
    );
    await press(tree, 'sms-turn-on');
    expect(opened).toEqual([true]);
    expect(asked).not.toHaveBeenCalled();
  });

  test('tracking on without Android’s permission says so', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    const tree = await render(
      <SmsSettingsScreen
        onTurnOn={() => {}}
        onBack={() => {}}
        onOpenPhoneSettings={() => {}}
      />,
    );
    expect(has(tree, 'sms-no-permission')).toBe(true);
  });
});
