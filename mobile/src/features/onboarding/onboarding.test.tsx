import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PayPlanStore } from '../../core/store/store';
import { fakeStoreTransport } from '../../test/fakeStore';
import { OnboardingProvider } from './hooks/useOnboarding';
import { FixedCostsScreen } from './screens/FixedCostsScreen';
import { IncomeScreen } from './screens/IncomeScreen';
import { AgeScreen } from './screens/AgeScreen';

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

async function render(ui: React.ReactElement, fake = fakeStoreTransport()) {
  const store = new PayPlanStore(fake.transport);
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <OnboardingProvider store={store}>{ui}</OnboardingProvider>,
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
