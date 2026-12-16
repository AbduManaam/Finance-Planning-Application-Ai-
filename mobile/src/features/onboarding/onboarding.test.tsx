import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PayPlanStore } from '../../core/store/store';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { PlanMath } from '../../domain/plan';
import { recordedEngine } from '../../test/fakeEngine';
import { OnboardingProvider } from './hooks/useOnboarding';
import { FixedCostsScreen } from './screens/FixedCostsScreen';
import { GoalScreen } from './screens/GoalScreen';
import { IncomeScreen } from './screens/IncomeScreen';
import { AgeScreen } from './screens/AgeScreen';
import { FontScreen } from './screens/FontScreen';
import { StyleSheet } from 'react-native';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../../core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: {
    call: jest.fn(async () =>
      JSON.stringify({ error: { code: 'test', message: 'no engine' } }),
    ),
    contractVersion: () => 1,
  },
}));
jest.mock('../../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: { call: jest.fn(), onChanged: jest.fn() },
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;

// The first render of a screen loads React Native's modules, which is slow on a cold machine.
jest.setTimeout(30000);

async function render(
  ui: React.ReactElement,
  fake = fakeStoreTransport(),
  math?: PlanMath,
) {
  const store = new PayPlanStore(fake.transport);
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <OnboardingProvider store={store} math={math}>
        {ui}
      </OnboardingProvider>,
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

const valueOf = (tree: Renderer, id: string) =>
  tree.root.findAll(
    n => n.props.testID === id && typeof n.props.onChangeText === 'function',
  )[0].props.value;

const nextDisabled = (tree: Renderer) =>
  tree.root.findAll(
    n => n.props.testID === 'next' && n.props.accessibilityState !== undefined,
  )[0].props.accessibilityState.disabled;

test('age: Next is enabled only after a choice, which is saved', async () => {
  const onNext = jest.fn();
  const { tree, fake } = await render(
    <AgeScreen onNext={onNext} onBack={jest.fn()} />,
  );
  expect(nextDisabled(tree)).toBe(true);
  await press(tree, 'age-25_34');
  expect(fake.state.profile?.ageBand).toBe('25_34');
  expect(nextDisabled(tree)).toBe(false);
});

test("font: the phone's own font until another is tapped, which is saved and previewed", async () => {
  const onFont = jest.fn();
  const { tree, fake } = await render(
    <FontScreen onFont={onFont} onNext={jest.fn()} onBack={jest.fn()} />,
  );
  const sampleFamily = () =>
    StyleSheet.flatten(
      tree.root.findAll(
        n => n.props.testID === 'font-sample' && n.props.style !== undefined,
      )[0].props.style,
    ).fontFamily;
  expect(sampleFamily()).toBeUndefined();
  await press(tree, 'font-inter');
  expect(onFont).toHaveBeenCalledWith('inter');
  expect(fake.state.profile?.font).toBe('inter');
  expect(sampleFamily()).toBe('Inter');
  await press(tree, 'font-serif');
  expect(sampleFamily()).toBe('SourceSerif4');
});

const disabled = (tree: Renderer, id: string) =>
  tree.root.findAll(
    n => n.props.testID === id && n.props.accessibilityState !== undefined,
  )[0].props.accessibilityState.disabled;

test('age: under 18 is explained, saves nothing, and cannot go on (Q-I)', async () => {
  const onNext = jest.fn();
  const { tree, fake } = await render(
    <AgeScreen onNext={onNext} onBack={jest.fn()} />,
  );
  await press(tree, 'age-under-18');
  expect(
    tree.root.findAll(n => n.props.testID === 'under-18-note').length,
  ).toBeGreaterThan(0);
  expect(nextDisabled(tree)).toBe(true);
  expect(disabled(tree, 'skip')).toBe(true);
  expect(fake.state.profile?.ageBand ?? null).toBeNull();

  // Choosing a band clears it.
  await press(tree, 'age-18_24');
  expect(tree.root.findAll(n => n.props.testID === 'under-18-note')).toEqual(
    [],
  );
  expect(nextDisabled(tree)).toBe(false);
});

test('age: skipping stores nothing and moves on (FR-79)', async () => {
  const onNext = jest.fn();
  const { tree, fake } = await render(
    <AgeScreen onNext={onNext} onBack={jest.fn()} />,
  );
  await press(tree, 'skip');
  expect(onNext).toHaveBeenCalledTimes(1);
  expect(fake.state.profile?.ageBand ?? null).toBeNull();
});

test('income: a salary is saved in paise and listed', async () => {
  const { tree, fake } = await render(
    <IncomeScreen onNext={jest.fn()} onBack={jest.fn()} />,
  );
  expect(nextDisabled(tree)).toBe(true);
  await press(tree, 'add-income');
  await type(tree, 'income-amount', '45,000');
  await type(tree, 'income-payday', '1');
  await press(tree, 'save-income');
  expect(fake.state.incomes).toEqual([
    expect.objectContaining({
      type: 'salary',
      amountPaise: 4500000,
      frequency: 'monthly',
      payDay: 1,
    }),
  ]);
  expect(JSON.stringify(tree.toJSON())).toContain('₹45,000');
  expect(nextDisabled(tree)).toBe(false);
});

test('income: an unreadable amount shows a problem and saves nothing', async () => {
  const { tree, fake } = await render(
    <IncomeScreen onNext={jest.fn()} onBack={jest.fn()} />,
  );
  await press(tree, 'add-income');
  await type(tree, 'income-amount', '45k');
  await press(tree, 'save-income');
  expect(fake.state.incomes).toEqual([]);
  expect(JSON.stringify(tree.toJSON())).toContain('Enter an amount in rupees');
});

test('income: a store problem is shown in words', async () => {
  const { tree } = await render(
    <IncomeScreen onNext={jest.fn()} onBack={jest.fn()} />,
  );
  await press(tree, 'add-income');
  await type(tree, 'income-amount', '45000');
  await press(tree, 'save-income');
  expect(JSON.stringify(tree.toJSON())).toContain(
    'Add the day it usually arrives.',
  );
});

test('income: tapping a saved income opens it filled in, and saving changes it', async () => {
  const { tree, fake } = await render(
    <IncomeScreen onNext={jest.fn()} onBack={jest.fn()} />,
  );
  await press(tree, 'add-income');
  await type(tree, 'income-amount', '45,000');
  await type(tree, 'income-payday', '1');
  await press(tree, 'save-income');
  const id = fake.state.incomes[0].id;

  await press(tree, `income-${id}-edit`);
  expect(valueOf(tree, 'income-amount')).toBe('45000');
  expect(valueOf(tree, 'income-payday')).toBe('1');
  await type(tree, 'income-amount', '48000');
  await press(tree, 'save-income');
  expect(fake.state.incomes).toEqual([
    expect.objectContaining({ id, amountPaise: 4800000, payDay: 1 }),
  ]);
});

test('fixed costs: tapping a saved cost opens it filled in, and saving changes it', async () => {
  const { tree, fake } = await render(
    <FixedCostsScreen onNext={jest.fn()} onBack={jest.fn()} />,
  );
  await press(tree, 'preset-rent');
  await type(tree, 'cost-amount', '50000');
  await type(tree, 'cost-due', '1');
  await press(tree, 'save-cost');
  const id = fake.state.fixedCosts[0].id;

  await press(tree, `cost-${id}-edit`);
  expect(valueOf(tree, 'cost-amount')).toBe('50000');
  expect(valueOf(tree, 'cost-due')).toBe('1');
  await type(tree, 'cost-amount', '12000');
  await type(tree, 'cost-due', '5');
  await press(tree, 'save-cost');
  expect(fake.state.fixedCosts).toEqual([
    expect.objectContaining({
      id,
      preset: 'rent',
      name: 'Rent',
      amountPaise: 1200000,
      dueDay: 5,
    }),
  ]);
});

test('fixed costs: a preset is added, or "none" lets the user go on', async () => {
  const { tree, fake } = await render(
    <FixedCostsScreen onNext={jest.fn()} onBack={jest.fn()} />,
  );
  expect(nextDisabled(tree)).toBe(true);
  await press(tree, 'no-fixed');
  expect(fake.state.profile?.noFixedCosts).toBe(true);
  expect(nextDisabled(tree)).toBe(false);

  await press(tree, 'preset-rent');
  await type(tree, 'cost-amount', '12000');
  await type(tree, 'cost-due', '5');
  await press(tree, 'save-cost');
  expect(fake.state.fixedCosts).toEqual([
    expect.objectContaining({
      preset: 'rent',
      name: 'Rent',
      amountPaise: 1200000,
      dueDay: 5,
      repeatMonths: 1,
    }),
  ]);
  expect(fake.state.profile?.noFixedCosts).toBe(false);
});

test('fixed costs: a yearly cost shows its monthly set-aside from the engine (FR-12)', async () => {
  const { tree, fake } = await render(
    <FixedCostsScreen onNext={jest.fn()} onBack={jest.fn()} />,
    fakeStoreTransport(),
    new PlanMath(recordedEngine()),
  );
  const line = () =>
    tree.root
      .findAll(n => n.props.testID === 'cost-monthly')
      .map(n => JSON.stringify(n.props.children));
  await press(tree, 'preset-own');
  await type(tree, 'cost-name', 'Insurance');
  await type(tree, 'cost-amount', '12000');
  expect(line()).toEqual([]); // monthly: nothing to explain
  await press(tree, 'repeat-12');
  expect(line()[0]).toContain('₹1,000');
  await press(tree, 'save-cost');
  expect(fake.state.fixedCosts).toEqual([
    expect.objectContaining({ amountPaise: 1200000, repeatMonths: 12 }),
  ]);
});

test('fixed costs: a non-monthly cost saves the chosen due month for reminders (FR-43)', async () => {
  const { tree, fake } = await render(
    <FixedCostsScreen onNext={jest.fn()} onBack={jest.fn()} />,
    fakeStoreTransport(),
    new PlanMath(recordedEngine()),
  );
  const now = new Date();
  const nextYm = now.getFullYear() * 100 + (now.getMonth() + 1);
  await press(tree, 'preset-own');
  await type(tree, 'cost-name', 'Insurance');
  await type(tree, 'cost-amount', '12000');
  await type(tree, 'cost-due', '15');
  await press(tree, 'repeat-12');
  await press(tree, 'cost-due-month');
  await press(tree, `month-${nextYm}`);
  await press(tree, 'set-date');
  await press(tree, 'save-cost');
  expect(fake.state.fixedCosts).toEqual([
    expect.objectContaining({
      name: 'Insurance',
      repeatMonths: 12,
      nextDueYearMonth: nextYm,
    }),
  ]);
});

const ids = (tree: Renderer, id: string) =>
  tree.root.findAll(n => n.props.testID === id && n.props.onPress).length;

async function addGoal(
  tree: Renderer,
  name: string,
  target: string,
  saved = '',
) {
  await press(tree, 'goal-own');
  await type(tree, 'goal-name', name);
  await type(tree, 'goal-target', target);
  if (saved) {
    await type(tree, 'goal-saved', saved);
  }
  await press(tree, 'save-goal');
}

test('goals: v1 allows emergency fund + 1 personal goal; editing or removing works cleanly', async () => {
  const { tree, fake } = await render(
    <GoalScreen onNext={jest.fn()} onBack={jest.fn()} />,
    fakeStoreTransport({ ...ARJUN, goals: [] }),
    new PlanMath(recordedEngine()),
  );
  // Adding the emergency fund still leaves room for 1 personal goal (e.g. Manali).
  await press(tree, 'add-fund');
  expect(fake.state.goals).toHaveLength(1);
  expect(fake.state.goals[0].preset).toBe('emergency_fund');
  expect(ids(tree, 'goal-own')).toBeGreaterThan(0);

  await addGoal(tree, 'Manali trip', '40000', '5000');
  expect(fake.state.goals).toHaveLength(2);
  expect(
    [...fake.state.goals]
      .sort((a, b) => a.priority - b.priority)
      .map(g => g.preset),
  ).toEqual(['emergency_fund', null]);
  expect(ids(tree, 'goal-own')).toBe(0);
  expect(JSON.stringify(tree.toJSON())).toContain(
    'PayPlan v1 supports 1 goal alongside your emergency fund (up to 5 in v2)',
  );

  // Editing and removing the personal goal unlocks adding another one.
  await press(tree, 'goal-row-1-edit');
  await type(tree, 'goal-target', '45000');
  await press(tree, 'save-goal');
  expect(fake.state.goals[1].targetPaise).toBe(4500000);

  // Removing a goal with recorded savings archives it and unlocks the v1 slot.
  await press(tree, 'goal-row-1-remove');
  expect(fake.state.goals.filter(g => g.status !== 'archived')).toHaveLength(1);
  expect(fake.state.goals.find(g => g.name === 'Manali trip')?.status).toBe(
    'archived',
  );
  expect(ids(tree, 'goal-own')).toBeGreaterThan(0);

  // Removing an unused goal (₹0, no history) hard-deletes it and re-offers emergency fund.
  await press(tree, 'goal-row-0-remove');
  expect(fake.state.goals.filter(g => g.status !== 'archived')).toEqual([]);
  await addGoal(tree, 'Manali trip', '40000');
  expect(ids(tree, 'add-fund')).toBeGreaterThan(0);
  await press(tree, 'add-fund');
  expect(fake.state.goals.filter(g => g.status !== 'archived')).toHaveLength(2);
});

test('finishing mode: Income and FixedCosts screens do not revert onboarding step', async () => {
  const seed = structuredClone({
    ...ARJUN,
    profile: { ...ARJUN.profile!, onboardingStep: 'done' as const },
  });
  const onDone = jest.fn();
  const inc = await render(
    <IncomeScreen finishing onNext={onDone} onBack={jest.fn()} />,
    fakeStoreTransport(seed),
  );
  await press(inc.tree, 'next');
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(inc.fake.state.profile?.onboardingStep).toBe('done');

  const fixDone = jest.fn();
  const fix = await render(
    <FixedCostsScreen finishing onNext={fixDone} onBack={jest.fn()} />,
    fakeStoreTransport(seed),
  );
  await press(fix.tree, 'next');
  expect(fixDone).toHaveBeenCalledTimes(1);
  expect(fix.fake.state.profile?.onboardingStep).toBe('done');
});

test('goals (v2 cap 5): several are kept in priority order and can be moved (FR-14, FR-16)', async () => {
  const { tree, fake } = await render(
    <GoalScreen maxGoals={5} onNext={jest.fn()} onBack={jest.fn()} />,
  );
  await addGoal(tree, 'Manali trip', '40000', '5000');
  await addGoal(tree, 'Phone', '20000');
  const byPriority = () =>
    [...fake.state.goals]
      .sort((a, b) => a.priority - b.priority)
      .map(g => g.name);
  expect(byPriority()).toEqual(['Manali trip', 'Phone']);
  expect(fake.state.goals[0]).toEqual(
    expect.objectContaining({ targetPaise: 4000000, savedPaise: 500000 }),
  );

  await press(tree, 'goal-row-1-up');
  expect(byPriority()).toEqual(['Phone', 'Manali trip']);

  await press(tree, 'goal-row-0-remove');
  expect(byPriority()).toEqual(['Manali trip']);
});

test('goals (v2 cap 5): editing a saved goal keeps ledger balance read-only and blocks target cut below saved', async () => {
  const { tree, fake } = await render(
    <GoalScreen maxGoals={5} onNext={jest.fn()} onBack={jest.fn()} />,
  );
  await addGoal(tree, 'Manali trip', '40000', '5000');
  await addGoal(tree, 'Phone', '20000');

  await press(tree, 'goal-row-0-edit');
  expect(valueOf(tree, 'goal-name')).toBe('Manali trip');
  expect(valueOf(tree, 'goal-target')).toBe('40000');
  // Existing goal edit must not expose an editable saved balance field.
  expect(ids(tree, 'goal-saved')).toBe(0);
  expect(JSON.stringify(tree.toJSON())).toContain('₹5,000 saved');

  // Target reduction below recorded ₹5,000 is refused cleanly.
  await type(tree, 'goal-target', '3000');
  await press(tree, 'save-goal');
  expect(JSON.stringify(tree.toJSON())).toContain(
    'Saved so far is more than the target.',
  );

  await type(tree, 'goal-target', '45000');
  await press(tree, 'save-goal');
  expect(fake.state.goals).toHaveLength(2);
  expect(fake.state.goals.find(g => g.name === 'Manali trip')).toEqual(
    expect.objectContaining({
      targetPaise: 4500000,
      savedPaise: 500000,
      priority: 1,
    }),
  );
});

test('goals: Next waits while a goal form is open; saved above target is refused', async () => {
  const { tree, fake } = await render(
    <GoalScreen onNext={jest.fn()} onBack={jest.fn()} />,
  );
  expect(nextDisabled(tree)).toBe(false);
  await press(tree, 'goal-own');
  expect(nextDisabled(tree)).toBe(true);

  await type(tree, 'goal-name', 'Bike');
  await type(tree, 'goal-target', '10000');
  await type(tree, 'goal-saved', '20000');
  await press(tree, 'save-goal');
  expect(fake.state.goals).toEqual([]);
  expect(JSON.stringify(tree.toJSON())).toContain(
    'Saved so far is more than the target.',
  );

  await press(tree, 'cancel-goal');
  expect(nextDisabled(tree)).toBe(false);
});

test('goals: Arjun is offered a ₹54,000 emergency fund first, which can be removed and offered again (FR-15)', async () => {
  const fake = fakeStoreTransport({ ...ARJUN, goals: [] });
  const { tree } = await render(
    <GoalScreen maxGoals={5} onNext={jest.fn()} onBack={jest.fn()} />,
    fake,
    new PlanMath(recordedEngine()),
  );
  expect(JSON.stringify(tree.toJSON())).toContain('₹54,000');
  await addGoal(tree, 'Manali trip', '40000');
  await press(tree, 'add-fund');
  expect(
    [...fake.state.goals]
      .sort((a, b) => a.priority - b.priority)
      .map(g => g.preset),
  ).toEqual(['emergency_fund', null]);
  expect(ids(tree, 'add-fund')).toBe(0);

  await press(tree, 'goal-row-0-remove');
  expect(ids(tree, 'add-fund')).toBeGreaterThan(0);
  await press(tree, 'fund-not-now');
  expect(ids(tree, 'add-fund')).toBe(0);
});
