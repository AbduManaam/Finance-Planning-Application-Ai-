import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { Spend } from '../../core/store';
import { PayPlanStore } from '../../core/store/store';
import { PlanMath } from '../../domain/plan';
import recorded from '../../test/arjunEngine.json';
import { recordedEngine } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { PlanProvider, type Rule } from './hooks/usePlan';
import { HomeScreen } from './screens/HomeScreen';
import { MonthEndScreen } from './screens/MonthEndScreen';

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
type Seed = Parameters<typeof fakeStoreTransport>[0];
type State = ReturnType<typeof fakeStoreTransport>['state'];

jest.setTimeout(30000);

const DEC_10 = new Date(2026, 11, 10);

async function render(ui: React.ReactElement, seed: Seed) {
  const fake = fakeStoreTransport(structuredClone(seed));
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <PlanProvider
        store={new PayPlanStore(fake.transport)}
        math={new PlanMath(recordedEngine())}
        today={DEC_10}
      >
        {ui}
      </PlanProvider>,
    );
  });
  return { tree: tree!, fake };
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

const reopen = (state: State): Seed => ({
  ...state,
  profile: state.profile ?? undefined,
});

const r75 = (
  recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as Rule[]
).find(r => r.id === 'r75')!;

const spend = (
  id: number,
  amountPaise: number,
  category: string | null,
  spentOn: string,
): Spend => ({
  id,
  amountPaise,
  bucketName: 'Spend',
  bucketKind: 'spend',
  category,
  note: null,
  spentOn,
  source: 'manual',
});

/**
 * Arjun on 75·15·10 since 1 Nov (paid on the 1st). November spent ₹19,940
 * of ₹20,250, leaving the CLAUDE.md fixture's ₹310; December is running.
 */
const NOVEMBER_DONE: Seed = {
  ...ARJUN,
  plans: [
    {
      rule: 'r75',
      splitJson: JSON.stringify(r75),
      reason: 'onboarding',
      effectiveFrom: '2026-11-01',
    },
  ],
  cycles: [
    {
      id: 1,
      scheduled: '2026-11-01',
      start: '2026-11-01',
      end: '2026-11-30',
      partial: false,
    },
    {
      id: 2,
      scheduled: '2026-12-01',
      start: '2026-12-01',
      end: '2026-12-31',
      partial: false,
    },
  ],
  spends: [
    spend(1, 1200000, 'food', '2026-11-05'),
    spend(2, 494000, 'travel', '2026-11-12'),
    spend(3, 300000, null, '2026-11-20'),
  ],
};

test('month end: November shows spent vs plan, where it went and a tip (FR-51)', async () => {
  const { tree } = await render(
    <MonthEndScreen onBack={jest.fn()} onDone={jest.fn()} />,
    NOVEMBER_DONE,
  );
  expect(shown(tree, 'month-spent')).toBe('₹19,940 of ₹20,250 spent (98%)');
  expect(shown(tree, 'month-left')).toBe('₹310 left over');
  expect(shown(tree, 'category-food')).toBe('₹12,000');
  expect(shown(tree, 'category-travel')).toBe('₹4,940');
  expect(shown(tree, 'category-other')).toBe('₹3,000');
  expect(shown(tree, 'month-tip')).toBe('Right on plan. Keep it going.');
  // Save is selected, and explicit confirmation is required before crediting real goal savings.
  expect(shown(tree, 'rollover-effect')).toBe(
    '₹310 goes to Emergency fund once you confirm it was set aside.',
  );
  expect(has(tree, 'rollover-confirm-saved')).toBe(true);
});

test('month end: unconfirmed Save closes review without altering recorded goal balance', async () => {
  const onDone = jest.fn();
  const { tree, fake } = await render(
    <MonthEndScreen onBack={jest.fn()} onDone={onDone} />,
    NOVEMBER_DONE,
  );
  await press(tree, 'close-month');
  expect(onDone).toHaveBeenCalled();
  expect(fake.state.reviews).toEqual([
    expect.objectContaining({
      cycleId: 1,
      unspentPaise: 31000,
      rolloverTo: 'save',
      toSavePaise: 31000,
      toNextSpendPaise: 0,
      goalId: null,
      rolloverConfirmed: false,
    }),
  ]);
  expect(fake.state.goals[0].savedPaise).toBe(0);
  expect(fake.state.goalContributions).toHaveLength(0);
});

test('month end: confirming Save rolls ₹310 once into the first goal via ledger (FR-52)', async () => {
  const onDone = jest.fn();
  const { tree, fake } = await render(
    <MonthEndScreen onBack={jest.fn()} onDone={onDone} />,
    NOVEMBER_DONE,
  );
  // Nothing is saved before Confirm + Close.
  expect(fake.state.reviews).toHaveLength(0);
  await press(tree, 'rollover-confirm-saved');
  expect(shown(tree, 'rollover-effect')).toBe(
    '₹310 will be added to Emergency fund.',
  );
  await press(tree, 'close-month');
  expect(onDone).toHaveBeenCalled();
  expect(fake.state.reviews).toEqual([
    expect.objectContaining({
      cycleId: 1,
      unspentPaise: 31000,
      rolloverTo: 'save',
      toSavePaise: 31000,
      toNextSpendPaise: 0,
      goalId: fake.state.goals[0].id,
      rolloverConfirmed: true,
    }),
  ]);
  expect(fake.state.goals[0].savedPaise).toBe(31000);
  expect(fake.state.goalContributions).toEqual([
    expect.objectContaining({
      goalId: fake.state.goals[0].id,
      type: 'rollover',
      source: 'month_end',
      deltaPaise: 31000,
      balanceAfterPaise: 31000,
    }),
  ]);

  const again = await render(
    <MonthEndScreen onBack={jest.fn()} onDone={jest.fn()} />,
    reopen(fake.state),
  );
  expect(shown(again.tree, 'month-end-message')).toBe(
    'This month is already closed.',
  );
});

test('month end: rolling to next month’s Spend raises December’s Spend (FR-52)', async () => {
  const { tree, fake } = await render(
    <MonthEndScreen onBack={jest.fn()} onDone={jest.fn()} />,
    NOVEMBER_DONE,
  );
  await press(tree, 'rollover-next');
  expect(shown(tree, 'rollover-effect')).toBe(
    'Next month’s Spend grows by ₹310.',
  );
  await press(tree, 'close-month');
  expect(fake.state.reviews[0]).toEqual(
    expect.objectContaining({
      rolloverTo: 'next_spend',
      toSavePaise: 0,
      toNextSpendPaise: 31000,
      goalId: null,
    }),
  );
  expect(fake.state.goals[0].savedPaise).toBe(0);

  const home = await render(<HomeScreen />, reopen(fake.state));
  expect(shown(home.tree, 'home-left')).toBe(
    '₹20,560 left of ₹20,560 to spend',
  );
});

test('home: a finished month without a review shows the review card (FR-51)', async () => {
  const onReview = jest.fn();
  const { tree } = await render(
    <HomeScreen onReview={onReview} />,
    NOVEMBER_DONE,
  );
  expect(has(tree, 'review-due')).toBe(true);
  await press(tree, 'open-review');
  expect(onReview).toHaveBeenCalled();

  const closed = await render(<HomeScreen onReview={onReview} />, {
    ...NOVEMBER_DONE,
    reviews: [
      {
        cycleId: 1,
        unspentPaise: 31000,
        rolloverTo: 'save',
        toSavePaise: 31000,
        toNextSpendPaise: 0,
        goalId: null,
      },
    ],
  });
  expect(has(closed.tree, 'review-due')).toBe(false);
});

test('month end: the card shares a percent and goal months, never a rupee amount (FR-53); the PDF has the numbers (M9)', async () => {
  const cards: unknown[] = [];
  const reports: { report: any; fileName: string }[] = [];
  const sharer = {
    card: async (card: unknown) => {
      cards.push(card);
      return true;
    },
    pdf: async (report: unknown, fileName: string) => {
      reports.push({ report, fileName });
      return true;
    },
  };
  const { tree } = await render(
    <MonthEndScreen onBack={jest.fn()} onDone={jest.fn()} sharer={sharer} />,
    NOVEMBER_DONE,
  );

  await press(tree, 'share-month');
  expect(cards).toHaveLength(1);
  const card = JSON.stringify(cards[0]);
  expect(card).not.toContain('₹');
  expect(cards[0]).toEqual(
    expect.objectContaining({
      title: 'My November 2026 with PayPlan',
      big: '98%',
      line: 'of my spending plan used',
    }),
  );

  await press(tree, 'share-report');
  expect(reports).toHaveLength(1);
  expect(reports[0].fileName).toBe('payplan-2026-11.pdf');
  const report = reports[0].report;
  expect(report.title).toBe('PayPlan report · November 2026');
  expect(report.subtitle).toBe('1 November 2026 to 30 November 2026');
  expect(report.sections[0].rows).toEqual([
    ['Spend plan', '₹20,250'],
    ['Spent', '₹19,940'],
    ['Left over', '₹310'],
    ['Spend plan used', '98%'],
    ['To goals each month', expect.stringMatching(/^₹/)],
  ]);
  expect(report.sections[1].rows).toEqual([
    ['Food', '₹12,000'],
    ['Travel', '₹4,940'],
    ['Other', '₹3,000'],
  ]);
  expect(has(tree, 'share-failed')).toBe(false);
});

test('month end: a report that could not be shared says so', async () => {
  const sharer = { card: async () => true, pdf: async () => false };
  const { tree } = await render(
    <MonthEndScreen onBack={jest.fn()} onDone={jest.fn()} sharer={sharer} />,
    NOVEMBER_DONE,
  );
  await press(tree, 'share-report');
  expect(has(tree, 'share-failed')).toBe(true);
});
