import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SpeechError, type Speech } from '../../core/speech';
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

const spend = (
  id: number,
  amountPaise: number,
  spentOn: string,
  more: Partial<Spend> = {},
): Spend => ({
  id,
  amountPaise,
  bucketName: 'Spend',
  bucketKind: 'spend',
  category: null,
  note: null,
  spentOn,
  source: 'manual',
  ...more,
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

/** The phone's speech, faked: hears `heard`, records what is read aloud. */
function fakeSpeech(heard: string | null, canListen = true) {
  const spoken: string[] = [];
  return {
    spoken,
    speech: {
      canListen: () => canListen,
      listen: jest.fn(async () => heard),
      stopListening: jest.fn(),
      speak: (text: string) => {
        spoken.push(text);
      },
      stopSpeaking: jest.fn(),
    },
  };
}

const screen = (
  onChangePlan = jest.fn(),
  speech: Speech = fakeSpeech(null, false).speech,
) => (
  <AskScreen onBack={jest.fn()} onChangePlan={onChangePlan} speech={speech} />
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
  // Prompt templates are kept inside the templates menu rather than inline on screen.
  expect(pressable(tree, 'ask-starter-0')).toHaveLength(0);
  expect(tree.root.findByProps({ testID: 'ask-input' }).props.placeholder).toBe(
    '',
  );
  await press(tree, 'ask-templates-btn');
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

test('ask: advice is refused politely; unknown questions get suggestions (FR-60)', async () => {
  const { tree } = await render(screen());
  await type(tree, 'Which mutual fund should I buy?');
  expect(lastAnswer(tree)).toEqual([
    'I can’t help with investments, tax, loans or legal questions. Please ask a registered adviser. I can tell you how much your plan leaves free each month.',
  ]);
  expect(pressable(tree, 'ask-open-templates').length).toBeGreaterThan(0);
  await press(tree, 'ask-open-templates');
  expect(pressable(tree, 'ask-starter-0').length).toBeGreaterThan(0);
  // Answered, but there is nothing to review in the first month.
  await type(tree, 'How was last month?');
  expect(lastAnswer(tree)).toEqual(['No month has ended yet.']);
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

/**
 * The same 10 December, with November behind it: ₹19,940 of ₹20,250 spent
 * (the month-end fixture) and the same December total of ₹6,550, now with
 * categories, shops, a repeat payment and ₹1,000 taken from Save. The
 * emergency fund has ₹18,000 (one month of fixed costs).
 */
const TWO_MONTHS: Seed = {
  ...DEC_10_ARJUN,
  goals: DEC_10_ARJUN.goals!.map(g =>
    g.name === 'Emergency fund' ? { ...g, savedPaise: 1800000 } : g,
  ),
  plans: [{ ...DEC_10_ARJUN.plans![0], effectiveFrom: '2026-11-01' }],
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
    spend(1, 1200000, '2026-11-05', { category: 'food' }),
    spend(2, 19900, '2026-11-05', { note: 'Netflix' }),
    spend(3, 774100, '2026-11-20'),
    spend(4, 450000, '2026-12-03', { category: 'food' }),
    spend(5, 19900, '2026-12-05', { note: 'Netflix' }),
    spend(6, 120000, '2026-12-09', { note: 'Swiggy', category: 'food' }),
    spend(7, 65100, '2026-12-09', { category: 'travel' }),
    spend(8, 100000, '2026-12-08', {
      bucketName: 'Save',
      bucketKind: 'save',
    }),
  ],
};

test('ask: the other twenty questions (founder list 3–5, 8, 10, 12–14, 17–19, 21, 23–30)', async () => {
  const { tree } = await render(screen(), TWO_MONTHS);
  const asked: [string, string[]][] = [];
  for (const q of [
    'Can I afford ₹500 a day extra till month-end?',
    'Can I afford a ₹2,000 EMI starting next month?',
    'If I pay ₹5,000 to Manali goal today, is it OK?',
    'How much did I spend yesterday?',
    'What’s my food spend this month?',
    'How much have I saved this month?',
    'Is my Invest bucket on track?',
    'How much went to bills this month?',
    'What if I save ₹2,000 more per month?',
    'Can I move Manali to September?',
    'Is my emergency fund full?',
    'How much in bills this month?',
    'How many days till next salary?',
    'How was last month?',
    'What’s my spending streak?',
    'Which subscription am I paying?',
    'What if I change my rule to 50-30-20?',
    'Can I lower my rent in the plan to ₹8,000?',
    'What if my salary is late by a week?',
    'Am I over budget?',
  ]) {
    await type(tree, q);
    asked.push([q, lastAnswer(tree)]);
  }
  expect(asked).toEqual([
    [
      'Can I afford ₹500 a day extra till month-end?',
      [
        'You can: ₹500 a day for 22 days is ₹11,000, but the month gets tight.',
        'Safe to spend a day: ₹622 → ₹122',
      ],
    ],
    [
      'Can I afford a ₹2,000 EMI starting next month?',
      [
        'With a ₹2,000 EMI, Spend a month goes from ₹20,250 to ₹18,750.',
        'A day over a full month: ₹653 → ₹604',
        'Manali trip moves from Nov 2027 to Dec 2027.',
        'Nothing is saved. Add it as a fixed cost from Home when it starts.',
      ],
    ],
    [
      'If I pay ₹5,000 to Manali goal today, is it OK?',
      [
        'Yes, putting ₹5,000 into Manali trip today is fine.',
        'Spend left after it: ₹8,700',
        'Manali trip moves from Nov 2027 to Oct 2027.',
      ],
    ],
    [
      'How much did I spend yesterday?',
      ['You spent ₹1,851 yesterday.', '₹1,200 · Swiggy', '₹651 · Travel'],
    ],
    [
      'What’s my food spend this month?',
      ['₹5,700 on Food this month.', 'Last month: ₹12,000.'],
    ],
    [
      'How much have I saved this month?',
      [
        '₹5,750 set aside this month.',
        'Invest ₹4,050 + Save ₹2,700',
        '₹1,000 was spent from them.',
      ],
    ],
    [
      'Is my Invest bucket on track?',
      ['Yes, Invest is on track: all ₹4,050 is still there.'],
    ],
    [
      'How much went to bills this month?',
      [
        '₹16,000 of fixed costs were due so far this month.',
        'Rent, EMI',
        'PayPlan sees what is due, not what you paid.',
      ],
    ],
    [
      'What if I save ₹2,000 more per month?',
      [
        'Saving ₹2,000 more a month:',
        'Emergency fund moves from May 2027 to Apr 2027.',
        'Manali trip moves from Nov 2027 to Aug 2027.',
        'Spend a month: ₹20,250 → ₹18,250',
      ],
    ],
    [
      'Can I move Manali to September?',
      [
        'To have Manali trip by Sep 2027 you need ₹8,450 a month (now ₹6,750).',
        'The Custom 60·20·20 rule gets you there.',
        'Nothing changes until you tap Apply in Change plan.',
      ],
    ],
    [
      'Is my emergency fund full?',
      [
        'Emergency fund: ₹18,000 of ₹54,000 (33%).',
        'That covers 1 month of fixed costs.',
      ],
    ],
    [
      'How much in bills this month?',
      [
        'Your fixed costs are ₹18,000 a month.',
        'Rent ₹12,000 · on day 5',
        'EMI ₹4,000 · on day 10',
        'Bills ₹2,000 · on day 15',
      ],
    ],
    [
      'How many days till next salary?',
      ['22 days until your salary on 1 January.'],
    ],
    [
      'How was last month?',
      [
        'In November you spent ₹19,940 of ₹20,250 (98%).',
        '₹310 was left over.',
        'Biggest: Food ₹12,000.',
      ],
    ],
    [
      'What’s my spending streak?',
      [
        'Yesterday went over ₹653, so your streak starts again today.',
        'Best this month: 5 days.',
      ],
    ],
    [
      'Which subscription am I paying?',
      ['These look like repeat payments:', '₹199 · Netflix'],
    ],
    [
      'What if I change my rule to 50-30-20?',
      [
        'On 50·30·20, Spend a month would be ₹20,250 → ₹21,600.',
        'A day over a full month: ₹653 → ₹696',
        'Emergency fund moves from May 2027 to Jun 2027.',
        'Manali trip moves from Nov 2027 to Feb 2028.',
        'Nothing changes until you tap Apply in Change plan.',
      ],
    ],
    [
      'Can I lower my rent in the plan to ₹8,000?',
      [
        'With Rent at ₹8,000 instead of ₹12,000:',
        'Spend a month: ₹20,250 → ₹23,250',
        'A day over a full month: ₹653 → ₹750',
        'Emergency fund moves from May 2027 to Apr 2027.',
        'Manali trip moves from Nov 2027 to Sep 2027.',
        'Nothing changes until you edit it from Home.',
      ],
    ],
    [
      'What if my salary is late by a week?',
      [
        'If your salary is 7 days late, spend ₹472 a day instead of ₹622.',
        'Your goal dates stay the same once it comes.',
      ],
    ],
    [
      'Am I over budget?',
      [
        'No, you are within plan: ₹13,700 left, ₹622 a day.',
        '₹1,000 was taken from Save.',
      ],
    ],
  ]);
});

test('ask: Buddy says the same numbers more casually, and is saved (FR-56)', async () => {
  const { tree, fake } = await render(screen());
  await act(async () => {
    tree.root
      .findAll(n => n.props.testID === 'ask-style' && n.props.onChange)[0]
      .props.onChange('buddy');
  });
  expect(fake.state.profile?.persona).toBe('buddy');
  await type(tree, 'What can I spend today?');
  expect(lastAnswer(tree)).toEqual([
    'You’ve got ₹622 for today. Enjoy!',
    'That keeps your Spend even over the 22 days left this month.',
  ]);
  await type(tree, 'Can I afford ₹1,200 today?');
  expect(lastAnswer(tree)[1]).toBe('Go for it! ₹1,200 fits fine.');
});

test('ask: a spoken question is answered and the reply read aloud (FR-59)', async () => {
  const voice = fakeSpeech('what can I spend today');
  const { tree } = await render(screen(jest.fn(), voice.speech));
  await press(tree, 'ask-voice');
  expect(voice.speech.listen).toHaveBeenCalledWith('auto-en');
  expect(texts(tree, 'ask-q-1')).toEqual(['what can I spend today']);
  expect(voice.spoken).toEqual([
    'You can spend ₹622 today. That keeps your Spend even over the 22 days left this month.',
  ]);
  // Typed questions are not read aloud.
  await type(tree, 'When does my salary come?');
  expect(voice.spoken).toHaveLength(1);
});

test('ask: speaking Malayalam or Hindi answers and speaks back in the spoken language', async () => {
  const mlVoice = fakeSpeech('ഇന്ന് എത്ര ചെലവാക്കാം?');
  const mlScreen = await render(screen(jest.fn(), mlVoice.speech));
  await press(mlScreen.tree, 'ask-voice');
  expect(texts(mlScreen.tree, 'ask-q-1')).toEqual(['ഇന്ന് എത്ര ചെലവാക്കാം?']);
  expect(mlVoice.spoken[0]).toContain('₹622');
  expect(mlVoice.spoken[0]).toMatch(/[\u0D00-\u0D7F]/);

  const hiVoice = fakeSpeech('आज कितना खर्च कर सकते हैं?');
  const hiScreen = await render(screen(jest.fn(), hiVoice.speech));
  await press(hiScreen.tree, 'ask-voice');
  expect(texts(hiScreen.tree, 'ask-q-1')).toEqual([
    'आज कितना खर्च कर सकते हैं?',
  ]);
  expect(hiVoice.spoken[0]).toContain('₹622');
  expect(hiVoice.spoken[0]).toMatch(/[\u0900-\u097F]/);
});

test('ask: without an on-device recogniser, Speak says to type', async () => {
  const { tree } = await render(screen());
  await press(tree, 'ask-voice');
  expect(texts(tree, 'ask-voice-failed')).toEqual([
    'Voice is not available on this phone. Please type.',
  ]);
});

test('ask: listening modal shows partial words, supports stop, and surfaces speech errors', async () => {
  let resolveListen: (t: string | null) => void = () => {};
  let emitPartial: (t: string) => void = () => {};
  const liveSpeech: Speech = {
    canListen: () => true,
    listen: jest.fn(
      () =>
        new Promise<string | null>(resolve => {
          resolveListen = resolve;
        }),
    ),
    stopListening: jest.fn(() => resolveListen('What can I spend today?')),
    cancelListening: jest.fn(() => resolveListen(null)),
    onPartial: l => {
      emitPartial = l;
      return () => {};
    },
    speak: jest.fn(),
    stopSpeaking: jest.fn(),
  };

  const { tree } = await render(screen(jest.fn(), liveSpeech));
  await act(async () => {
    tree.root.findByProps({ testID: 'ask-voice' }).props.onPress();
  });
  await act(async () => {
    emitPartial('What can I');
  });
  expect(texts(tree, 'voice-partial')).toEqual(['What can I']);

  await press(tree, 'voice-stop');
  expect(liveSpeech.stopListening).toHaveBeenCalledTimes(1);
  expect(texts(tree, 'ask-q-1')).toEqual(['What can I spend today?']);

  (liveSpeech.listen as jest.Mock).mockRejectedValueOnce(
    new SpeechError('network'),
  );
  await press(tree, 'ask-voice');
  expect(texts(tree, 'ask-voice-failed')[0]).toContain('internet connection');
});

test('Ask keeps the editable question and submit control inside the keyboard-aware frame', async () => {
  const { tree } = await render(screen());
  const question = 'When is my next bill due? അടുത്ത ബിൽ എപ്പോൾ?';
  await act(async () => {
    tree.root.findByProps({ testID: 'ask-input' }).props.onChangeText(question);
  });
  const frame = tree.root.findByProps({ testID: 'ask-keyboard' });
  expect(frame.props.behavior).toBe('padding');
  expect(frame.findByProps({ testID: 'ask-input' }).props.value).toBe(question);
  expect(frame.findByProps({ testID: 'ask-send' })).toBeTruthy();
});
