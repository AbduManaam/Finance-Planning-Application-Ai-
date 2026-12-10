import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PayPlanStore } from '../../core/store/store';
import { PlanMath } from '../../domain/plan';
import recorded from '../../test/arjunEngine.json';
import { recordedEngine } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import type { PlanChoice } from './hooks/useChangePlan';
import { PlanProvider, type Rule } from './hooks/usePlan';
import { ChangePlanScreen } from './screens/ChangePlanScreen';
import { HomeScreen } from './screens/HomeScreen';
import { RuleDetailScreen } from './screens/RuleDetailScreen';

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

jest.setTimeout(30000);

/** 10 Dec 2026: 22 of December's 31 days left (CLAUDE.md fixture). */
const DEC_10 = new Date(2026, 11, 10);

async function render(ui: React.ReactElement, seed: Seed, today = DEC_10) {
  const fake = fakeStoreTransport(structuredClone(seed));
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <PlanProvider
        store={new PayPlanStore(fake.transport)}
        math={new PlanMath(recordedEngine())}
        today={today}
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

/** The store as saved, opened again (the profile was saved in onboarding). */
const reopen = (state: ReturnType<typeof fakeStoreTransport>['state']) => ({
  ...state,
  profile: state.profile ?? undefined,
});

const custom = (spend: number, invest: number, save: number): Rule => ({
  id: 'custom',
  buckets: [
    { name: 'Spend', kind: 'spend', bp: spend },
    { name: 'Invest', kind: 'invest', bp: invest },
    { name: 'Save', kind: 'save', bp: save },
  ],
});

const choice = (rule: Rule, name: string): PlanChoice => ({
  rule,
  name,
  splitJson: JSON.stringify(rule),
});

const r75 = (
  recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as Rule[]
).find(r => r.id === 'r75')!;

/** Arjun on 75·15·10 since 1 Dec (paid on the 1st), ₹6,550 spent by 10 Dec. */
function december(rule: Rule = r75): Seed {
  return {
    ...ARJUN,
    plans: [
      {
        rule: rule.id,
        splitJson: JSON.stringify(rule),
        reason: 'onboarding',
        effectiveFrom: '2026-12-01',
      },
    ],
    spends: [
      {
        id: 1,
        amountPaise: 655000,
        bucketName: 'Spend',
        bucketKind: 'spend',
        category: null,
        note: null,
        spentOn: '2026-12-05',
        source: 'manual',
      },
    ],
  };
}

test('change now: 10 Dec to 70·15·15 moves ₹958 to Save and ₹622 → ₹579 a day (FR-47, FR-48)', async () => {
  const onDone = jest.fn();
  const { tree, fake } = await render(
    <ChangePlanScreen
      choice={choice(custom(7000, 1500, 1500), 'Custom 70·15·15')}
      onBack={jest.fn()}
      onDone={onDone}
    />,
    december(),
  );
  expect(shown(tree, 'change-spend')).toBe('₹13,700 → ₹12,742');
  expect(shown(tree, 'change-daily')).toBe('₹622 → ₹579');
  expect(shown(tree, 'change-move-save')).toBe('Saving: +₹958');
  expect(shown(tree, 'change-move-spend')).toBe('Spending: −₹958');
  expect(has(tree, 'change-move-invest')).toBe(false);
  // Nothing is saved before Apply.
  expect(fake.state.plans).toHaveLength(1);

  await press(tree, 'apply');
  expect(onDone).toHaveBeenCalled();
  const saved = fake.state.plans[1];
  expect(saved).toEqual(
    expect.objectContaining({
      rule: 'custom',
      reason: 'mid_month',
      effectiveFrom: '2026-12-10',
    }),
  );
  expect(JSON.parse(saved.splitJson).moves).toEqual({
    spend: -95800,
    invest: 0,
    save: 95800,
  });

  // Home carries the rest of December on the new plan.
  const home = await render(<HomeScreen />, reopen(fake.state));
  expect(shown(home.tree, 'home-left')).toBe(
    '₹12,742 left of ₹19,292 to spend',
  );
  expect(shown(home.tree, 'home-daily')).toBe('₹579');
});

test('change from a month: 1 Mar 2027 to 65·15·20 shows ₹609 → ₹566 a day (FR-46, FR-47)', async () => {
  const { tree, fake } = await render(
    <ChangePlanScreen
      choice={choice(custom(6500, 1500, 2000), 'Custom 65·15·20')}
      onBack={jest.fn()}
      onDone={jest.fn()}
    />,
    december(custom(7000, 1500, 1500)),
  );
  await press(tree, 'when-pick');
  await press(tree, 'month-2027-03');
  expect(shown(tree, 'change-spend')).toBe('₹18,900 → ₹17,550');
  expect(shown(tree, 'change-daily')).toBe('₹609 → ₹566');
  expect(tree.root.findByProps({ testID: 'change-preview' })).toBeTruthy();

  await press(tree, 'apply');
  expect(fake.state.plans[1]).toEqual(
    expect.objectContaining({
      reason: 'future_month',
      effectiveFrom: '2027-03-01',
    }),
  );

  // Home keeps today's plan and shows the change waiting, which can be cancelled.
  const home = await render(
    <HomeScreen onChangePlan={jest.fn()} />,
    reopen(fake.state),
  );
  expect(shown(home.tree, 'home-daily')).toBe('₹561');
  expect(has(home.tree, 'scheduled-change')).toBe(true);
  await press(home.tree, 'cancel-change');
  expect(has(home.tree, 'scheduled-change')).toBe(false);
  expect(shown(home.tree, 'cancel-note')).toBe(
    'The change was cancelled. Your plan carries on.',
  );
  const cancel = home.fake.state.plans[2];
  expect(cancel).toEqual(
    expect.objectContaining({
      reason: 'cancel',
      effectiveFrom: '2027-03-01',
      rule: 'custom',
    }),
  );
  expect(JSON.parse(cancel.splitJson)).toEqual(custom(7000, 1500, 1500));
});

test('change next month is the default for a zero-based plan: no change right now (FR-48)', async () => {
  const zero = {
    id: 'zero',
    amount: 2700000,
    jobs: [{ name: 'Rent buffer', kind: 'spend', amount: 2700000 }],
  };
  const { tree } = await render(
    <ChangePlanScreen
      choice={{
        rule: { id: 'zero' },
        name: 'Zero-based',
        splitJson: JSON.stringify(zero),
      }}
      onBack={jest.fn()}
      onDone={jest.fn()}
    />,
    december(),
  );
  expect(has(tree, 'when-now')).toBe(false);
  const next = tree.root.findAll(
    n => n.props.testID === 'when-next' && n.props.accessibilityState,
  )[0];
  expect(next.props.accessibilityState.selected).toBe(true);
});

test('once a plan is saved, choosing a rule opens the change screen (FR-45)', async () => {
  const onChange = jest.fn();
  const onChosen = jest.fn();
  const { tree } = await render(
    <RuleDetailScreen
      optionKey="r50#0"
      onBack={jest.fn()}
      onChosen={onChosen}
      onChange={onChange}
    />,
    december(),
  );
  await press(tree, 'choose');
  expect(onChosen).not.toHaveBeenCalled();
  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({
      rule: expect.objectContaining({ id: 'r50' }),
    }),
  );
});
