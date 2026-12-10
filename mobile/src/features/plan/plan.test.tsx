import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PayPlanStore } from '../../core/store/store';
import { PlanMath } from '../../domain/plan';
import { recordedEngine } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { PlanProvider } from './hooks/usePlan';
import { CustomSplitScreen } from './screens/CustomSplitScreen';
import { RuleDetailScreen } from './screens/RuleDetailScreen';
import { RuleListScreen } from './screens/RuleListScreen';
import { ZeroBasedScreen } from './screens/ZeroBasedScreen';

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

// The first render of a screen loads React Native's modules, which is slow on a cold machine.
jest.setTimeout(30000);

const NOV_15 = new Date(2026, 10, 15);

async function render(ui: React.ReactElement) {
  const fake = fakeStoreTransport(structuredClone(ARJUN));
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

const text = (tree: Renderer) => JSON.stringify(tree.toJSON());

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

test('rule list: Arjun sees ₹27,000 to plan and 75·15·10 recommended (FR-19, FR-21)', async () => {
  const { tree } = await render(
    <RuleListScreen
      onOpen={jest.fn()}
      onCustom={jest.fn()}
      onZero={jest.fn()}
    />,
  );
  const json = text(tree);
  expect(json).toContain('₹27,000');
  expect(json).toContain('Recommended for you');
  expect(json).toContain('₹675');
  for (const name of [
    '50·30·20',
    '75·15·10',
    '80·20',
    '6 Jars',
    'Custom 70·15·15',
    'Zero-based',
  ]) {
    expect(json).toContain(name);
  }
});

test('rule detail: 75·15·10 shows month, week and day, and goal dates (FR-20)', async () => {
  const { tree } = await render(
    <RuleDetailScreen
      optionKey="r75#1"
      onBack={jest.fn()}
      onChosen={jest.fn()}
    />,
  );
  expect(shown(tree, 'spend-amount')).toBe('₹20,250');
  await press(tree, 'span-week');
  expect(shown(tree, 'spend-amount')).toBe('₹4,725');
  expect(shown(tree, 'aside-amount')).toBe('₹1,575');
  await press(tree, 'span-day');
  expect(shown(tree, 'spend-amount')).toBe('₹675');
  expect(shown(tree, 'ready-0')).toBe('Jun 2027');
  expect(shown(tree, 'ready-1')).toBe('Dec 2027');
});

test('choosing a rule needs Confirm, then saves it from today', async () => {
  const onChosen = jest.fn();
  const { tree, fake } = await render(
    <RuleDetailScreen
      optionKey="r75#1"
      onBack={jest.fn()}
      onChosen={onChosen}
    />,
  );
  await press(tree, 'choose');
  expect(fake.state.plans).toEqual([]);
  await press(tree, 'dialog-confirm');
  expect(fake.state.plans).toEqual([
    expect.objectContaining({
      rule: 'r75',
      reason: 'onboarding',
      effectiveFrom: '2026-11-15',
    }),
  ]);
  expect(onChosen).toHaveBeenCalledWith(
    expect.objectContaining({
      name: '75·15·10',
      spend: expect.objectContaining({ day: 67500 }),
    }),
  );
});

test('custom: the total must be 100% before Choose opens (FR-22)', async () => {
  const { tree } = await render(
    <CustomSplitScreen onBack={jest.fn()} onChosen={jest.fn()} />,
  );
  const chooseDisabled = () =>
    tree.root.findAll(
      n => n.props.testID === 'choose' && n.props.accessibilityState,
    )[0].props.accessibilityState.disabled;
  await press(tree, 'plus-save');
  expect(text(tree)).toContain('Total 105%');
  expect(text(tree)).toContain('Remove 5%');
  expect(chooseDisabled()).toBe(true);
  await press(tree, 'minus-spend');
  expect(shown(tree, 'share-spend')).toBe('65%');
  expect(text(tree)).toContain('Perfect');
  expect(text(tree)).toContain('₹17,550');
  expect(chooseDisabled()).toBe(false);
});

test('zero-based: starts with everything left to plan (FR-23)', async () => {
  const { tree } = await render(
    <ZeroBasedScreen onBack={jest.fn()} onChosen={jest.fn()} />,
  );
  expect(shown(tree, 'left')).toBe('₹27,000');
  const choose = tree.root.findAll(
    n => n.props.testID === 'choose' && n.props.accessibilityState,
  )[0];
  expect(choose.props.accessibilityState.disabled).toBe(true);
});
