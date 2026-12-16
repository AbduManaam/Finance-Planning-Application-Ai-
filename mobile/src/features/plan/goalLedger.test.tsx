import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PayPlanStore } from '../../core/store/store';
import { PlanMath } from '../../domain/plan';
import recorded from '../../test/arjunEngine.json';
import { recordedEngine } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { PlanProvider, type Rule } from './hooks/usePlan';
import { GoalDetailScreen } from './screens/GoalDetailScreen';
import { HomeScreen } from './screens/HomeScreen';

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
jest.mock('../../core/speech', () => ({
  speech: {
    canListen: () => false,
    support: async () => ({
      available: false,
      onDevice: false,
      languages: [],
    }),
    listen: jest.fn(),
    cancel: jest.fn(),
    say: jest.fn(),
    stopSpeaking: jest.fn(),
    openSettings: jest.fn(),
  },
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;
type Seed = Parameters<typeof fakeStoreTransport>[0];
type State = ReturnType<typeof fakeStoreTransport>['state'];

jest.setTimeout(30000);

const NOV_15 = new Date(2026, 10, 15);
const r75 = (
  recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as Rule[]
).find(r => r.id === 'r75')!;

function seedWithSaved(savedPaise: number): Seed {
  return {
    ...ARJUN,
    goals: ARJUN.goals.map((g, i) => (i === 0 ? { ...g, savedPaise } : g)),
    plans: [
      {
        rule: 'r75',
        splitJson: JSON.stringify(r75),
        reason: 'onboarding',
        effectiveFrom: '2026-11-15',
      },
    ],
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-01',
        start: '2026-11-15',
        end: '2026-11-30',
        partial: true,
      },
    ],
  };
}

const reopen = (state: State): Seed => ({
  ...state,
  profile: state.profile ?? undefined,
});

async function render(ui: React.ReactElement, seed: Seed) {
  const fake = fakeStoreTransport(structuredClone(seed));
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <PlanProvider
        store={new PayPlanStore(fake.transport)}
        math={new PlanMath(recordedEngine())}
        today={NOV_15}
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

async function type(tree: Renderer, id: string, value: string) {
  await act(async () => {
    tree.root
      .findAll(
        n =>
          n.props.testID === id && typeof n.props.onChangeText === 'function',
      )[0]
      .props.onChangeText(value);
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

const text = (tree: Renderer): string =>
  JSON.stringify(tree.toJSON(), (_k, v) =>
    typeof v === 'function' ? undefined : v,
  );

test('goal ledger: record, duplicate guard, withdraw, excess rejection, undo, and reopen persistence', async () => {
  const { tree, fake } = await render(
    <GoalDetailScreen
      goalId={5}
      onCheckDate={jest.fn()}
      onEditGoal={jest.fn()}
      onBack={jest.fn()}
    />,
    seedWithSaved(250_000),
  );

  // Instruction clearly notes PayPlan never moves money externally, and initial ₹2,500 is kept.
  expect(text(tree)).toContain('PayPlan never moves or holds money');
  expect(text(tree)).toContain('₹2,500');
  expect(fake.state.goalContributions).toHaveLength(1);

  // Record ₹1,000 -> ₹3,500
  await type(tree, 'goal-ledger-amount', '1000');
  await type(tree, 'goal-ledger-note', 'Bonus transfer');
  await press(tree, 'goal-ledger-submit');
  expect(fake.state.goals[0].savedPaise).toBe(350_000);
  expect(shown(tree, 'goal-cycle-recorded')).toBe(
    'Recorded this cycle: ₹1,000 (+₹1,000 saved / -₹0 withdrawn)',
  );

  // Concurrent double-submit while busy adds at most once.
  const store = new PayPlanStore(fake.transport);
  const [r1, r2] = await Promise.all([
    store.recordGoalSaving({
      goalId: 5,
      amountPaise: 0,
      idempotencyKey: 'bad-zero',
    }),
    store.recordGoalSaving({
      goalId: 5,
      amountPaise: 50_000,
      idempotencyKey: 'dup-tap',
    }),
  ]);
  expect(r1).toEqual({ problem: 'AmountNotPositive' });
  expect(r2).toHaveProperty('recorded');
  const r2Replay = await store.recordGoalSaving({
    goalId: 5,
    amountPaise: 50_000,
    idempotencyKey: 'dup-tap',
  });
  expect(r2Replay).toHaveProperty('duplicate');
  expect(fake.state.goals[0].savedPaise).toBe(400_000);

  // Re-reverse that test ₹500 to get back to ₹3,500 (so cycle inflow=₹1,500, outflow=₹500).
  const addedId = (r2 as { recorded: { id: number } }).recorded.id;
  await store.reverseGoalContribution({ entryId: addedId });
  await act(async () => {
    tree.root.findAll(
      n =>
        typeof n.props.onPress === 'function' &&
        n.props.testID === 'goal-ledger-submit',
    );
  });
  expect(fake.state.goals[0].savedPaise).toBe(350_000);

  // Withdraw ₹5,000 (insufficient) -> rejected cleanly.
  await press(tree, 'goal-mode-withdraw');
  await type(tree, 'goal-ledger-amount', '5000');
  await press(tree, 'goal-ledger-submit');
  expect(shown(tree, 'goal-ledger-problem')).toBe(
    'Not enough recorded savings for that withdrawal. Balance cannot go below ₹0.',
  );
  expect(fake.state.goals[0].savedPaise).toBe(350_000);

  // Withdraw ₹500 -> ₹3,000.
  await type(tree, 'goal-ledger-amount', '500');
  await press(tree, 'goal-ledger-submit');
  expect(fake.state.goals[0].savedPaise).toBe(300_000);
  expect(shown(tree, 'goal-cycle-recorded')).toBe(
    'Recorded this cycle: ₹500 (+₹1,500 saved / -₹1,000 withdrawn)',
  );

  // Excess over target (₹52,000 when ₹3,000 + ₹52,000 > ₹54,000 target) -> rejected.
  await press(tree, 'goal-mode-record');
  await type(tree, 'goal-ledger-amount', '52000');
  await press(tree, 'goal-ledger-submit');
  expect(shown(tree, 'goal-ledger-problem')).toContain('above your target');
  expect(fake.state.goals[0].savedPaise).toBe(300_000);

  // Undo the ₹500 withdrawal -> immutable correction entry brings balance back to ₹3,500.
  const wdEntry = fake.state.goalContributions.find(
    e => e.type === 'withdrawal' && e.deltaPaise === -50_000,
  )!;
  await press(tree, `goal-ledger-undo-${wdEntry.id}`);
  expect(fake.state.goals[0].savedPaise).toBe(350_000);

  // Reopen persists full history and corrected ₹3,500 balance without losing any rows.
  const reopened = await render(
    <GoalDetailScreen
      goalId={5}
      onCheckDate={jest.fn()}
      onEditGoal={jest.fn()}
      onBack={jest.fn()}
    />,
    reopen(fake.state),
  );
  expect(shown(reopened.tree, `goal-ledger-reversed-${wdEntry.id}`)).toBe(
    'Reversed',
  );
  expect(text(reopened.tree)).toContain('₹3,500');
});

test('home roadmap can record/withdraw savings and refresh roadmap & balances cleanly', async () => {
  const { tree, fake } = await render(<HomeScreen />, seedWithSaved(250_000));
  await press(tree, 'goal-roadmap-row-0');
  expect(text(tree)).toContain(
    'Target ₹54,000 · Actual saved ₹2,500 (unchanged)',
  );

  await press(tree, 'roadmap-open-ledger');
  await type(tree, 'goal-ledger-amount', '1000');
  await press(tree, 'goal-ledger-submit');
  expect(fake.state.goals[0].savedPaise).toBe(350_000);
  expect(text(tree)).toContain(
    'Target ₹54,000 · Actual saved ₹3,500 (unchanged)',
  );
});
