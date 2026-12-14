import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { ReceiptCameraDenied, type ReceiptDevice } from '../../core/receipts';
import type { Receipt } from '../../core/store';
import { I18nProvider } from '../../i18n';
import type { ReceiptStore, ReceiptsDeps } from './hooks/useReceipts';
import { ReceiptsScreen } from './screens/ReceiptsScreen';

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
  default: {
    call: jest.fn(),
    onChanged: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;

function makeStore(initial: Receipt[] = []): {
  store: ReceiptStore;
  rows: Receipt[];
} {
  const rows = [...initial];
  let nextId = rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  return {
    rows,
    store: {
      receipts: async () => [...rows],
      searchReceipts: async q =>
        rows.filter(r =>
          [r.title, r.merchant, r.category, r.note]
            .filter(Boolean)
            .some(s => s!.toLowerCase().includes(q.toLowerCase())),
        ),
      receiptsForSpend: async spendId =>
        rows.filter(r => r.spendId === spendId),
      saveReceipt: async draft => {
        const id = nextId++;
        rows.unshift({
          id,
          spendId: draft.spendId ?? null,
          title: draft.title,
          merchant: draft.merchant ?? null,
          amountPaise: draft.amountPaise ?? null,
          category: draft.category ?? null,
          warrantyUntil: draft.warrantyUntil ?? null,
          note: draft.note ?? null,
          filePath: draft.filePath,
          fileSizeBytes: draft.fileSizeBytes,
          capturedOn: '2026-12-10',
          createdAtEpochMs: 1_765_360_000_000,
        });
        return { id };
      },
      deleteReceipt: async id => {
        const idx = rows.findIndex(r => r.id === id);
        if (idx < 0) {
          return { deleted: false, filePath: null };
        }
        const [removed] = rows.splice(idx, 1);
        return { deleted: true, filePath: removed.filePath };
      },
    },
  };
}

function makeDevice(): ReceiptDevice & {
  shared: string[];
  deletedFiles: string[];
} {
  const shared: string[] = [];
  const deletedFiles: string[] = [];
  return {
    shared,
    deletedFiles,
    capturePhoto: async () => ({
      filePath: '/app/receipts/camera-1.jpg',
      fileSizeBytes: 84_000,
      width: 1200,
      height: 1600,
    }),
    pickPhoto: async () => ({
      filePath: '/app/receipts/gallery-1.jpg',
      fileSizeBytes: 64_000,
      width: 1000,
      height: 1400,
    }),
    shareReceipt: async filePath => {
      shared.push(filePath);
      return true;
    },
    deleteFile: async filePath => {
      deletedFiles.push(filePath);
      return true;
    },
  };
}

async function renderScreen(deps: ReceiptsDeps, spendId?: number) {
  let tree!: Renderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <ReceiptsScreen onBack={() => {}} spendId={spendId} deps={deps} />
      </I18nProvider>,
    );
  });
  return tree;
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

const has = (tree: Renderer, id: string) =>
  tree.root.findAll(n => n.props.testID === id).length > 0;

test('shows upgrade message when on the free plan', async () => {
  const { store } = makeStore();
  const device = makeDevice();
  const tree = await renderScreen({
    entitlement: { tier: async () => 'free' },
    store,
    device,
  });
  expect(has(tree, 'receipts-upgrade')).toBe(true);
  expect(has(tree, 'receipt-camera')).toBe(false);
});

test('captures a bill photo, saves metadata, searches, shares, and deletes photo + row', async () => {
  const { store } = makeStore();
  const device = makeDevice();
  const tree = await renderScreen(
    {
      entitlement: { tier: async () => 'trial' },
      store,
      device,
    },
    42,
  );

  expect(has(tree, 'receipts-empty')).toBe(true);
  await press(tree, 'receipt-camera');
  expect(has(tree, 'receipt-draft-preview')).toBe(true);

  await type(tree, 'receipt-title-input', 'Mixer warranty');
  await type(tree, 'receipt-merchant-input', 'Preethi');
  await type(tree, 'receipt-amount-input', '4500');
  await type(tree, 'receipt-warranty-input', '2028-12-10');
  await press(tree, 'receipt-save');

  expect(has(tree, 'receipt-card-1')).toBe(true);

  await type(tree, 'receipt-search', 'Preethi');
  expect(has(tree, 'receipt-card-1')).toBe(true);

  await press(tree, 'receipt-card-1');
  await press(tree, 'receipt-share');
  expect(device.shared).toEqual(['/app/receipts/camera-1.jpg']);

  await press(tree, 'receipt-delete');
  await press(tree, 'receipt-delete-confirm');
  expect(device.deletedFiles).toEqual(['/app/receipts/camera-1.jpg']);
  expect(has(tree, 'receipt-card-1')).toBe(false);
});

test('shows camera error when permission is denied', async () => {
  const { store } = makeStore();
  const device = makeDevice();
  device.capturePhoto = async () => {
    throw new ReceiptCameraDenied();
  };
  const tree = await renderScreen({
    entitlement: { tier: async () => 'plus' },
    store,
    device,
  });

  await press(tree, 'receipt-camera');
  expect(has(tree, 'receipt-problem')).toBe(true);
});
