import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { Cycle, Goal, Spend } from '../../core/store';
import { I18nProvider } from '../../i18n';
import { recordedEngine } from '../../test/fakeEngine';
import type { InsightsDeps } from './hooks/useInsights';
import { InsightsScreen } from './screens/InsightsScreen';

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

const CURRENT_SPENDS: Spend[] = [
  {
    id: 1,
    amountPaise: 19900,
    bucketName: 'Spend',
    bucketKind: 'spend',
    category: 'bills',
    note: 'Netflix',
    spentOn: '2026-12-05',
    source: 'manual',
  },
  {
    id: 2,
    amountPaise: 450000,
    bucketName: 'Spend',
    bucketKind: 'spend',
    category: 'food',
    note: 'Fresh Mart',
    spentOn: '2026-12-08',
    source: 'manual',
  },
  {
    id: 3,
    amountPaise: 50000,
    bucketName: 'Spend',
    bucketKind: 'spend',
    category: 'travel',
    note: 'Uber',
    spentOn: '2026-12-10',
    source: 'manual',
  },
];

const PREVIOUS_SPENDS: Spend[] = [
  {
    id: 11,
    amountPaise: 19900,
    bucketName: 'Spend',
    bucketKind: 'spend',
    category: 'bills',
    note: 'Netflix',
    spentOn: '2026-11-05',
    source: 'manual',
  },
  {
    id: 12,
    amountPaise: 300000,
    bucketName: 'Spend',
    bucketKind: 'spend',
    category: 'food',
    note: 'Swiggy',
    spentOn: '2026-11-12',
    source: 'manual',
  },
  {
    id: 13,
    amountPaise: 100000,
    bucketName: 'Spend',
    bucketKind: 'spend',
    category: 'travel',
    note: 'Uber',
    spentOn: '2026-11-18',
    source: 'manual',
  },
];

const GOALS: Goal[] = [
  {
    id: 1,
    preset: 'trip',
    name: 'Manali trip',
    targetPaise: 6_000_000,
    savedPaise: 600_000,
    targetYearMonth: null,
    priority: 0,
  },
];

const CURRENT_CYCLE: Cycle = {
  id: 2,
  scheduled: '2026-12-01',
  start: '2026-12-01',
  end: '2026-12-31',
  partial: false,
};

const PREVIOUS_CYCLE: Cycle = {
  id: 1,
  scheduled: '2026-11-01',
  start: '2026-11-01',
  end: '2026-11-30',
  partial: false,
};

async function renderScreen(deps: InsightsDeps) {
  let tree!: Renderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <InsightsScreen
          onBack={() => {}}
          planContext={{
            monthlyIncome: 4_500_000,
            goalsPerMonth: 675_000,
            spendBudget: 2_025_000,
          }}
          deps={deps}
        />
      </I18nProvider>,
    );
  });
  return tree;
}

const has = (tree: Renderer, id: string) =>
  tree.root.findAll(n => n.props.testID === id).length > 0;

test('shows upgrade screen on the free plan', async () => {
  const tree = await renderScreen({
    entitlement: { tier: async () => 'free' },
    engine: recordedEngine(),
    subscribe: () => () => {},
  });
  expect(has(tree, 'insights-upgrade')).toBe(true);
  expect(has(tree, 'insights-summary')).toBe(false);
});

test('renders Go engine spending trends, recurring charges and 6-month forecast', async () => {
  const tree = await renderScreen({
    entitlement: { tier: async () => 'trial' },
    engine: recordedEngine(),
    subscribe: () => () => {},
    today: () => new Date('2026-12-10T10:00:00Z'),
    store: {
      currentCycle: async () => CURRENT_CYCLE,
      previousCycle: async () => PREVIOUS_CYCLE,
      spends: async from =>
        from.startsWith('2026-12') ? CURRENT_SPENDS : PREVIOUS_SPENDS,
      goals: async () => GOALS,
    },
  });

  expect(has(tree, 'insights-summary')).toBe(true);
  expect(has(tree, 'insights-delta')).toBe(true);
  expect(has(tree, 'pace-2027-06')).toBe(true);
  expect(has(tree, 'insight-cat-food')).toBe(true);
  expect(has(tree, 'insight-rec-Netflix')).toBe(true);
  expect(has(tree, 'insight-forecast-2027-01')).toBe(true);
  expect(has(tree, 'insight-forecast-2027-06')).toBe(true);
  expect(has(tree, 'insight-goal-Manali trip')).toBe(true);
});
