import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { PlanTier } from '../../core/entitlement';
import {
  CameraPermissionDenied,
  NoQrInImage,
  ScannerUnavailable,
  type UpiOutcome,
} from '../../core/scanpay';
import { StoreError } from '../../core/store';
import type {
  ScanPayment,
  ScanStart,
  Spend,
  StoreArea,
} from '../../core/store/types';
import { PlanMath } from '../../domain/plan';
import { recordedEngine } from '../../test/fakeEngine';
import type { ScanPayDeps } from './hooks/useScanPay';
import { ScanPayScreen } from './screens/ScanPayScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../../core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: { call: jest.fn(), contractVersion: () => 1 },
}));
jest.mock('../../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: { call: jest.fn(), onChanged: jest.fn() },
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;

const FRESH_MART =
  'upi://pay?pa=freshmart@okaxis&pn=Fresh%20Mart&mc=5411&tr=TX1&am=540.00&cu=INR';
const RAVI = 'upi://pay?pa=ravi@ybl&pn=Ravi';

/** Spend left ₹2,400 with 10 days to go (FR-68 acceptance), from the recorded engine. */
const math = new PlanMath(recordedEngine());
const check = (price: number) => math.afford(price, 240000, 10, 20000);
const BUCKETS = [
  { name: 'Spend', kind: 'spend' as const },
  { name: 'Invest', kind: 'invest' as const },
  { name: 'Save', kind: 'save' as const },
];

/** An in-memory Scan & Pay store and phone, like PayPlanStore.kt and the native module. */
function fakes(
  opts: {
    tier?: PlanTier;
    scanned?: string | Error;
    galleryScanned?: string | Error;
    outcome?: UpiOutcome;
    hasUpiApp?: boolean;
    smsOn?: boolean;
  } = {},
) {
  const db = {
    payments: [] as ScanPayment[],
    spends: [] as Spend[],
    links: [] as string[],
    copied: [] as string[],
    starts: [] as ScanStart[],
    openedSettings: 0,
    listener: null as ((area: StoreArea) => void) | null,
  };
  const deliverQr = (value: string | Error | undefined) => {
    const r = value ?? FRESH_MART;
    if (r instanceof Error) {
      throw r;
    }
    return r;
  };
  const deps: ScanPayDeps = {
    entitlement: { tier: async () => opts.tier ?? 'trial' },
    subscribe: l => {
      db.listener = l;
      return () => {
        db.listener = null;
      };
    },
    device: {
      scanQr: async () => deliverQr(opts.scanned),
      scanQrFromGallery: async () => deliverQr(opts.galleryScanned),
      hasUpiApp: async () => opts.hasUpiApp ?? true,
      pay: async link => {
        db.links.push(link);
        return opts.outcome ?? 'success';
      },
      openSettings: async () => {
        db.openedSettings += 1;
      },
      copyText: (text: string) => {
        db.copied.push(text);
      },
    },
    store: {
      smsSettings: async () => ({
        enabled: opts.smsOn ?? true,
        askAfter: null,
        pending: 0,
        unsorted: 0,
      }),
      scanPayments: async () => [...db.payments].reverse(),
      scanStart: async start => {
        db.starts.push(start);
        const id = db.payments.length + 1;
        db.payments.push({
          ...start,
          id,
          status: 'opened',
          spendId: null,
          handedOffOn: '2026-12-10',
          handedOffAtEpochMs: 0,
        });
        return { id };
      },
      scanConfirm: async (id, paid) => {
        const p = db.payments.find(x => x.id === id)!;
        if (p.status !== 'opened') {
          throw new StoreError('rejected', 'already answered');
        }
        if (paid) {
          const spendId = 900 + id;
          db.spends.push({
            id: spendId,
            amountPaise: p.amountPaise,
            bucketName: p.bucketName,
            bucketKind: p.bucketKind,
            category: null,
            note: p.payeeName,
            spentOn: p.handedOffOn,
            source: 'scan',
          });
          Object.assign(p, { status: 'pending', spendId });
        } else {
          p.status = 'cancelled';
        }
        return { ...p };
      },
    },
  };
  return { db, deps };
}

async function render(deps: ScanPayDeps, onBack = () => {}) {
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <ScanPayScreen
        buckets={BUCKETS}
        spendLeft={240000}
        check={check}
        onBack={onBack}
        deps={deps}
      />,
    );
  });
  return tree!;
}

async function press(tree: Renderer, id: string) {
  await act(async () => {
    tree.root
      .findAll(
        n => n.props.testID === id && typeof n.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
}

async function type(tree: Renderer, id: string, text: string) {
  await act(async () => {
    tree.root
      .findAll(
        n =>
          n.props.testID === id && typeof n.props.onChangeText === 'function',
      )[0]
      .props.onChangeText(text);
  });
}

const shown = (tree: Renderer, id: string) =>
  tree.root
    .findAll(
      n =>
        typeof n.type === 'string' &&
        n.props.testID === id &&
        n.props.children !== undefined,
    )
    .map(n => n.props.children)
    .flat()
    .join('');

const has = (tree: Renderer, id: string) =>
  tree.root.findAll(n => n.props.testID === id).length > 0;

const allText = (tree: Renderer) =>
  tree.root
    .findAll(n => typeof n.type === 'string')
    .flatMap(n => [n.props.children])
    .flat()
    .filter(c => typeof c === 'string')
    .join(' ');

test('Free shows the upgrade prompt instead of the scanner (FR-68, FR-92)', async () => {
  const { deps } = fakes({ tier: 'free' });
  const tree = await render(deps);
  expect(has(tree, 'scan-upgrade')).toBe(true);
  expect(has(tree, 'scan-qr')).toBe(false);
});

test('Fresh Mart ₹540: Spend ₹2,400 → ₹1,860 shown before paying (FR-68)', async () => {
  const { deps, db } = fakes();
  const tree = await render(deps);
  await press(tree, 'scan-qr');

  expect(allText(tree)).toContain('Pay Fresh Mart');
  expect(shown(tree, 'scan-spend-change')).toBe('Spend left: ₹2,400 → ₹1,860');
  expect(shown(tree, 'scan-verdict')).toContain('Tight');
  expect(allText(tree)).toContain('Safe to spend today: ₹240 → ₹186');
  // The QR fixes the amount: the field cannot be changed.
  const field = tree.root.findAll(
    n => n.props.testID === 'scan-amount' && n.props.editable !== undefined,
  )[0];
  expect(field.props.editable).toBe(false);
  // Nothing is recorded until the user taps Pay.
  expect(db.starts).toHaveLength(0);
});

test('paying hands the QR to the UPI app unchanged; only “I paid” adds the spend (FR-69, FR-70)', async () => {
  const { deps, db } = fakes({ outcome: 'success' });
  const tree = await render(deps);
  await press(tree, 'scan-qr');
  await press(tree, 'scan-pay-now');

  expect(db.links).toEqual([FRESH_MART]);
  expect(db.starts).toEqual([
    {
      payeeName: 'Fresh Mart',
      amountPaise: 54000,
      bucketName: 'Spend',
      bucketKind: 'spend',
      category: null,
    },
  ]);
  expect(db.spends).toHaveLength(0);
  expect(shown(tree, 'scan-app-said')).toBe(
    'Your UPI app says it went through.',
  );

  await press(tree, 'scan-paid');
  expect(db.spends).toEqual([
    expect.objectContaining({
      amountPaise: 54000,
      bucketName: 'Spend',
      source: 'scan',
      note: 'Fresh Mart',
    }),
  ]);
  expect(allText(tree)).toContain('₹540 added to Spend.');
  expect(shown(tree, 'scan-confirm-note')).toBe(
    'It will be confirmed when your bank SMS arrives.',
  );
});

test('a typed amount goes into the link; “not paid” adds nothing', async () => {
  const { deps, db } = fakes({ scanned: RAVI, outcome: 'unknown' });
  const tree = await render(deps);
  await press(tree, 'scan-qr');
  await type(tree, 'scan-amount', '100');
  expect(shown(tree, 'scan-verdict')).toBe('Fits your plan.');
  expect(shown(tree, 'scan-spend-change')).toBe('Spend left: ₹2,400 → ₹2,300');

  await press(tree, 'scan-pay-now');
  expect(db.links).toEqual(['upi://pay?pa=ravi@ybl&pn=Ravi&am=100.00&cu=INR']);
  expect(shown(tree, 'scan-app-said')).toBe('Your UPI app did not say.');

  await press(tree, 'scan-not-paid');
  expect(db.spends).toHaveLength(0);
  expect(db.payments[0].status).toBe('cancelled');
  expect(shown(tree, 'scan-status-1')).toBe('Spend · Not paid');
});

test('no amount typed: nothing is recorded and the UPI app stays closed', async () => {
  const { deps, db } = fakes({ scanned: RAVI });
  const tree = await render(deps);
  await press(tree, 'scan-qr');
  await press(tree, 'scan-pay-now');
  expect(shown(tree, 'scan-problem')).toBe(
    'Enter an amount in rupees, like 540.',
  );
  expect(db.starts).toHaveLength(0);
  expect(db.links).toHaveLength(0);
});

test('from Save: no Spend check, and today’s amount is said to stay', async () => {
  const { deps } = fakes();
  const tree = await render(deps);
  await press(tree, 'scan-qr');
  await press(tree, 'scan-bucket-Save');
  expect(has(tree, 'scan-verdict')).toBe(false);
  expect(shown(tree, 'scan-not-spend')).toBe(
    'Paid from Save: today’s safe-to-spend stays the same.',
  );
});

test('a QR that is not UPI, no scanner, or no UPI app is said plainly', async () => {
  let tree = await render(fakes({ scanned: 'https://example.com' }).deps);
  await press(tree, 'scan-qr');
  expect(shown(tree, 'scan-problem')).toContain('not a UPI payment code');

  tree = await render(fakes({ scanned: new ScannerUnavailable() }).deps);
  await press(tree, 'scan-qr');
  expect(shown(tree, 'scan-problem')).toContain(
    'camera scanner could not open',
  );
  expect(has(tree, 'scan-open-settings')).toBe(false);

  const denied = fakes({ scanned: new CameraPermissionDenied() });
  tree = await render(denied.deps);
  await press(tree, 'scan-qr');
  expect(shown(tree, 'scan-problem')).toContain('Camera access is off');
  await press(tree, 'scan-open-settings');
  expect(denied.db.openedSettings).toBe(1);

  const noApp = fakes({ hasUpiApp: false });
  tree = await render(noApp.deps);
  await press(tree, 'scan-qr');
  await press(tree, 'scan-pay-now');
  expect(shown(tree, 'scan-problem')).toContain('No UPI app was found');
  expect(noApp.db.starts).toHaveLength(0);
});

test('closing the scanner changes nothing', async () => {
  const { deps } = fakes({ scanned: '' });
  const tree = await render(deps);
  await press(tree, 'scan-qr');
  expect(has(tree, 'scan-qr')).toBe(true);
  expect(has(tree, 'scan-problem')).toBe(false);
});

test('choosing a QR from the gallery opens details, and missing QR or cancel behaves cleanly', async () => {
  let tree = await render(fakes({ galleryScanned: RAVI }).deps);
  await press(tree, 'scan-gallery');
  expect(allText(tree)).toContain('Pay Ravi');

  tree = await render(fakes({ galleryScanned: '' }).deps);
  await press(tree, 'scan-gallery');
  expect(has(tree, 'scan-gallery')).toBe(true);
  expect(has(tree, 'scan-problem')).toBe(false);

  tree = await render(fakes({ galleryScanned: new NoQrInImage() }).deps);
  await press(tree, 'scan-gallery');
  expect(shown(tree, 'scan-problem')).toContain(
    'No QR code was found in that image',
  );
});

test('an unanswered hand-off waits in the list; a bank SMS then confirms it (FR-70)', async () => {
  const { deps, db } = fakes({ outcome: 'success', smsOn: false });
  let tree = await render(deps);
  await press(tree, 'scan-qr');
  await press(tree, 'scan-pay-now');
  // The app was closed in the UPI app: on return, the list asks.
  tree = await render(deps);
  expect(shown(tree, 'scan-status-1')).toBe('Spend · Did you pay?');

  await press(tree, 'scan-paid-1');
  expect(allText(tree)).toContain('Turn on bank SMS tracking');
  await press(tree, 'scan-another');
  expect(shown(tree, 'scan-status-1')).toBe('Spend · Waiting for bank SMS');

  // The native side matched the bank SMS and announced the ledger change.
  db.payments[0].status = 'matched';
  await act(async () => db.listener?.('ledger'));
  expect(shown(tree, 'scan-status-1')).toBe('Spend · Confirmed by SMS');
});

test('UPI ID can be copied before paying and when a UPI app declines or leaves outcome unknown', async () => {
  const { deps, db } = fakes({ scanned: RAVI, outcome: 'failure' });
  const tree = await render(deps);
  await press(tree, 'scan-qr');
  expect(shown(tree, 'scan-upi-id')).toBe('UPI ID: ravi@ybl');
  await press(tree, 'scan-copy-upi');
  expect(db.copied).toEqual(['ravi@ybl']);

  await type(tree, 'scan-amount', '150');
  await press(tree, 'scan-pay-now');
  expect(shown(tree, 'scan-app-said')).toBe('Your UPI app says it failed.');
  expect(has(tree, 'scan-direct-fallback')).toBe(true);
  await press(tree, 'scan-copy-upi');
  expect(db.copied).toEqual(['ravi@ybl', 'ravi@ybl']);
});

test('rejected payment promise preserves unknown outcome and requires explicit user confirmation', async () => {
  const { deps, db } = fakes();
  deps.device.pay = async link => {
    db.links.push(link);
    throw new Error('chooser interrupted');
  };
  const tree = await render(deps);
  await press(tree, 'scan-qr');
  await press(tree, 'scan-pay-now');

  // Never auto-confirmed as unpaid ('no_app') and never auto-records an expense.
  expect(shown(tree, 'scan-app-said')).toBe('Your UPI app did not say.');
  expect(has(tree, 'scan-direct-fallback')).toBe(true);
  expect(has(tree, 'scan-paid')).toBe(true);
  expect(db.payments[0].status).toBe('opened');
  expect(db.spends).toHaveLength(0);

  // Explicit confirmation records exactly one expense.
  await press(tree, 'scan-paid');
  expect(db.spends).toHaveLength(1);
});

test('duplicate hand-offs and repeated confirmations never create duplicate payments or expenses', async () => {
  const { deps, db } = fakes({ outcome: 'unknown' });
  let resolvePay!: (v: 'unknown') => void;
  deps.device.pay = jest.fn(
    link =>
      new Promise<'unknown'>(res => {
        db.links.push(link);
        resolvePay = res;
      }),
  );
  const tree = await render(deps);
  await press(tree, 'scan-qr');

  const payBtn = tree.root.findAll(
    n =>
      n.props.testID === 'scan-pay-now' &&
      typeof n.props.onPress === 'function',
  )[0];
  await act(async () => {
    payBtn.props.onPress();
    payBtn.props.onPress();
  });
  // Only one scanStart / device.pay invocation while handoff is in-flight.
  expect(db.starts).toHaveLength(1);
  expect(db.links).toHaveLength(1);

  await act(async () => {
    resolvePay('unknown');
  });
  expect(has(tree, 'scan-paid')).toBe(true);

  const paidBtn = tree.root.findAll(
    n =>
      n.props.testID === 'scan-paid' && typeof n.props.onPress === 'function',
  )[0];
  await act(async () => {
    paidBtn.props.onPress();
    paidBtn.props.onPress();
  });
  // Repeated confirmation never creates duplicate spend entries.
  expect(db.spends).toHaveLength(1);
});

test('C01.1A.7.1 regression: invalid duplicate/non-INR/fragment QRs are refused cleanly and valid signed merchant QR matches handoff exactly', async () => {
  for (const badQr of [
    'upi://pay?pa=shop@ybl&pa=attacker@ybl&am=50.00',
    'upi://pay?pa=shop@ybl&am=50.00&am=500.00',
    'upi://pay?pa=shop@ybl&am=50.00&cu=USD',
    'upi://pay?pa=shop@ybl&am=50.00#fragment',
  ]) {
    const { deps, db } = fakes({ scanned: badQr });
    const tree = await render(deps);
    await press(tree, 'scan-qr');
    expect(shown(tree, 'scan-problem')).toContain('not a UPI payment code');
    expect(db.starts).toHaveLength(0);
    expect(db.links).toHaveLength(0);
  }

  const signedQr =
    'upi://pay?pa=freshmart@okaxis&pn=Fresh%20Mart&am=540.00&cu=INR&sign=MERCHSIG';
  const { deps, db } = fakes({ scanned: signedQr, outcome: 'unknown' });
  const tree = await render(deps);
  await press(tree, 'scan-qr');
  expect(shown(tree, 'scan-upi-id')).toBe('UPI ID: freshmart@okaxis');
  await press(tree, 'scan-pay-now');

  expect(db.links).toEqual([signedQr]);
  expect(db.starts[0]).toMatchObject({
    payeeName: 'Fresh Mart',
    amountPaise: 54000,
  });
  expect(shown(tree, 'scan-upi-id')).toBe('UPI ID: freshmart@okaxis');
});
