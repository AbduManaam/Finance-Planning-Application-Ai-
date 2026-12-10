import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { Spend } from '../../core/store';
import { PayPlanStore } from '../../core/store/store';
import { PlanMath } from '../../domain/plan';
import recorded from '../../test/arjunEngine.json';
import { recordedEngine } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { PlanProvider, type Rule } from './hooks/usePlan';
import { AskScreen } from './screens/AskScreen';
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

type Renderer = ReactTestRenderer.ReactTestRenderer;
type Seed = Parameters<typeof fakeStoreTransport>[0];

jest.setTimeout(30000);

const DEC_10 = new Date(2026, 11, 10);

const r75 = (
  recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as Rule[]
).find(r => r.id === 'r75')!;

const spend = (id: number, amountPaise: number, spentOn: string): Spend => ({
  id,
  amountPaise,
  bucketName: 'Spend',
  bucketKind: 'spend',
  category: null,
  note: null,
  spentOn,
  source: 'manual',
});

/**
 * The CLAUDE.md 10 December fixture: Arjun on 75·15·10 since 1 December,
 * ₹6,550 spent, ₹13,700 Spend left for 22 days (₹622 a day).
 */
const DEC_10_ARJUN: Seed = {
  ...ARJUN,
  plans: [
    {
      rule: 'r75',
      splitJson: JSON.stringify(r75),
      reason: 'onboarding',
      effectiveFrom: '2026-12-01',
    },
  ],
  cycles: [
    {
      id: 1,
      scheduled: '2026-12-01',
      start: '2026-12-01',
      end: '2026-12-31',
      partial: false,
    },
  ],
  spends: [spend(1, 450000, '2026-12-03'), spend(2, 205000, '2026-12-08')],
};

async function render(ui: React.ReactElement, seed: Seed = DEC_10_ARJUN) {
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

const pressable = (tree: Renderer, id: string) =>
  tree.root.findAll(
    n => n.props.testID === id && typeof n.props.onPress === 'function',
  );

async function press(tree: Renderer, id: string) {
  await act(async () => {
    pressable(tree, id)[0].props.onPress();
  });
}

async function type(tree: Renderer, text: string) {
  await act(async () => {
    tree.root
      .findAll(n => n.props.testID === 'ask-input' && n.props.onChangeText)[0]
      .props.onChangeText(text);
  });
  await press(tree, 'ask-send');
}

const texts = (tree: Renderer, id: string) =>
  tree.root
    .findAll(
      n =>
        typeof n.type === 'string' &&
        n.props.testID === id &&
        n.props.children !== undefined,
    )
    .map(n => [n.props.children].flat().join(''));

/** The newest answer: verdict, head and lines, as shown. */
function lastAnswer(tree: Renderer): string[] {
  const cards = tree.root.findAll(
    n =>
      typeof n.props.testID === 'string' && /^ask-a-\d+$/.test(n.props.testID),
  );
  const card = cards[cards.length - 1];
  return card
    .findAll(
      n =>
        typeof n.type === 'string' &&
        ['ask-verdict', 'ask-head', 'ask-line'].includes(n.props.testID),
    )
    .map(n => [n.props.children].flat().join(''));
}

const screen = (onChangePlan = jest.fn()) => (
  <AskScreen onBack={jest.fn()} onChangePlan={onChangePlan} />
);

test('ask: the first ten questions, answered from the engine (FR-54, FR-55, FR-57)', async () => {
  const { tree } = await render(screen());
  const asked: [string, string[]][] = [];
  for (const q of [
    'What can I spend today?',
    'Can I afford ₹1,200 today?',
    'Can I afford a ₹18,000 phone?',
    'What’s left this week?',
    'How much have I spent this month?',
    'How much is left in the Spend bucket?',
    'When will Manali be ready?',
    'How much more do I need for Manali?',
    'When is the next bill due?',
    'When does my salary come?',
  ]) {
    await type(tree, q);
    asked.push([q, lastAnswer(tree)]);
  }
  expect(asked).toEqual([
    [
      'What can I spend today?',
      [
        'You can spend ₹622 today.',
        'That keeps your Spend even over the 22 days left this month.',
      ],
    ],
    [
      'Can I afford ₹1,200 today?',
      [
        'OK',
        'Yes, ₹1,200 fits your plan.',
        'Safe to spend a day: ₹622 → ₹568',
        'Spend left after it: ₹12,500',
        'Safe for the next 7 days after it: ₹3,976',
      ],
    ],
    [
      'Can I afford a ₹18,000 phone?',
      [
        'Not now',
        'Not now: ₹18,000 is more than your Spend left.',
        'It is ₹4,300 more than Spend left.',
        // ₹6,750 a month goes to goals on salary alone; ₹6,000 of it for
        // three months (Jan–Mar) delays both goals by three months.
        'Save for it instead: ₹6,000 a month for 3 months, from your goal money.',
        'Emergency fund moves from Jul 2027 to Oct 2027.',
        'Manali trip moves from Jan 2028 to Apr 2028.',
      ],
    ],
    ['What’s left this week?', ['₹4,354 is safe for the next 7 days.']],
    [
      'How much have I spent this month?',
      [
        'You’ve spent ₹6,550 of your ₹20,250 Spend this month.',
        'That’s 32% of the plan.',
      ],
    ],
    [
      'How much is left in the Spend bucket?',
      ['₹13,700 is left in Spend.', 'For 22 more days this month.'],
    ],
    [
      'When will Manali be ready?',
      [
        'Manali trip will be ready by Jan 2028.',
        'Your plan sends ₹6,750 a month to goals.',
      ],
    ],
    [
      'How much more do I need for Manali?',
      [
        'You need ₹40,000 more for Manali trip.',
        'At today’s pace that’s about 13 months (Jan 2028).',
      ],
    ],
    [
      'When is the next bill due?',
      ['EMI is due on 10 December.', '₹4,000, due today.'],
    ],
    [
      'When does my salary come?',
      [
        'Your next month starts with salary on 1 January.',
        'That’s 22 days away.',
      ],
    ],
  ]);
});

test('ask: Buy anyway adds the spend; Wait adds nothing (FR-58)', async () => {
  const { tree, fake } = await render(screen());
  await type(tree, 'Can I afford ₹1,200 today?');
  await press(tree, 'ask-chip-wait-2');
  expect(texts(tree, 'ask-note')).toEqual([
    'Okay, nothing was added. Your plan stays as it is.',
  ]);
  expect(fake.state.spends).toHaveLength(2);
  await press(tree, 'ask-chip-buy-2');
  expect(texts(tree, 'ask-note')[1]).toBe(
    'Added ₹1,200 to Spend. ₹12,500 left, ₹568 a day.',
  );
  expect(fake.state.spends).toHaveLength(3);
  expect(fake.state.spends[2]).toMatchObject({
    amountPaise: 120000,
    bucketKind: 'spend',
    spentOn: '2026-12-10',
  });
});

test('ask: Show more asks the next question; Change plan opens the rules', async () => {
  const onChangePlan = jest.fn();
  const { tree } = await render(screen(onChangePlan));
  // Starters are offered before the first question.
  await press(tree, 'ask-starter-0');
  expect(texts(tree, 'ask-q-1')).toEqual(['What can I spend today?']);
  await press(tree, 'ask-chip-more-2');
  expect(texts(tree, 'ask-q-3')).toEqual(['What’s left this week?']);
  expect(lastAnswer(tree)).toEqual(['₹4,354 is safe for the next 7 days.']);
  await type(tree, 'Can I afford a ₹18,000 phone?');
  // Not now: no Show more, Change plan instead.
  expect(pressable(tree, 'ask-chip-more-6')).toHaveLength(0);
  await press(tree, 'ask-chip-change-6');
  expect(onChangePlan).toHaveBeenCalled();
});

test('ask: advice is refused politely; later questions say "coming soon" (FR-60)', async () => {
  const { tree } = await render(screen());
  await type(tree, 'Which mutual fund should I buy?');
  expect(lastAnswer(tree)).toEqual([
    'I can’t help with investments, tax, loans or legal questions. Please ask a registered adviser. I can tell you how much your plan leaves free each month.',
  ]);
  expect(pressable(tree, 'ask-starter-0').length).toBeGreaterThan(0);
  await type(tree, 'How was last month?');
  expect(lastAnswer(tree)).toEqual([
    'I understood the question, but I can’t answer it yet. It’s coming soon. Try one of these:',
  ]);
  await type(tree, 'Tell me a joke');
  expect(lastAnswer(tree)).toEqual([
    'I can’t answer that yet. Try one of these questions about your plan:',
  ]);
});

test('home: Ask opens the assistant', async () => {
  const onAsk = jest.fn();
  const { tree } = await render(<HomeScreen onAsk={onAsk} />);
  await press(tree, 'open-ask');
  expect(onAsk).toHaveBeenCalled();
});
