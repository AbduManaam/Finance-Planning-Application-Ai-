import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SpeechError, type Speech } from '../../core/speech';
import { PayPlanStore } from '../../core/store/store';
import { PlanMath } from '../../domain/plan';
import { I18nProvider } from '../../i18n';
import recorded from '../../test/arjunEngine.json';
import { recordedEngine } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { useFinishSetup, type SetupItem } from './hooks/useFinishSetup';
import { PlanProvider } from './hooks/usePlan';
import { CustomSplitScreen } from './screens/CustomSplitScreen';
import { HomeScreen } from './screens/HomeScreen';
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

async function render(
  ui: React.ReactElement,
  seed = ARJUN,
  today: Date = NOV_15,
) {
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
  expect(shown(tree, 'plan-breakdown')).toBe(
    'Income ₹45,000 − Fixed costs ₹18,000 = ₹27,000 left to plan.',
  );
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

async function slide(tree: Renderer, id: string, value: number) {
  await act(async () => {
    tree.root
      .findAll(
        n => n.props.testID === id && typeof n.props.onChange === 'function',
      )[0]
      .props.onChange(value);
  });
}

test('custom: 1% sliders show each part’s money and what the total is off by (FR-22)', async () => {
  const { tree } = await render(
    <CustomSplitScreen onBack={jest.fn()} onChosen={jest.fn()} />,
  );
  const chooseDisabled = () =>
    tree.root.findAll(
      n => n.props.testID === 'choose' && n.props.accessibilityState,
    )[0].props.accessibilityState.disabled;
  expect(shown(tree, 'share-spend')).toBe('70% · ₹18,900');
  expect(shown(tree, 'share-invest')).toBe('15% · ₹4,050');

  await slide(tree, 'slider-save', 25);
  expect(shown(tree, 'share-save')).toBe('25% · ₹6,750');
  expect(text(tree)).toContain('Total 110%');
  expect(shown(tree, 'total-off')).toBe('Over by 10% · ₹2,700');
  expect(shown(tree, 'total-note')).toBe(
    'That is ₹2,700 more than the ₹27,000 you have to plan. Lower a part.',
  );
  expect(chooseDisabled()).toBe(true);

  await slide(tree, 'slider-spend', 59);
  expect(shown(tree, 'total-off')).toBe('Add 1% · ₹270');
  expect(shown(tree, 'total-note')).toBe('₹270 has no part yet. Raise a part.');

  await act(async () => {
    tree.root
      .findAll(
        n =>
          n.props.testID === 'slider-spend' &&
          typeof n.props.onAccessibilityAction === 'function',
      )[0]
      .props.onAccessibilityAction({
        nativeEvent: { actionName: 'increment' },
      });
  });
  expect(shown(tree, 'share-spend')).toBe('60% · ₹16,200');
  expect(shown(tree, 'total-off')).toBe('Perfect');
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

/** Arjun after choosing 75·15·10 on 15 Nov, stored as the rule screens store it. */
function arjunWithPlan() {
  const rules = recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as { id: string }[];
  const r75 = rules.find(r => r.id === 'r75')!;
  return {
    ...ARJUN,
    // Paid on the 15th, so the plan chosen on 15 Nov starts a full month.
    incomes: ARJUN.incomes.map(i => ({ ...i, payDay: 15 })),
    plans: [
      {
        rule: 'r75',
        splitJson: JSON.stringify(r75),
        reason: 'onboarding',
        effectiveFrom: '2026-11-15',
      },
    ],
  };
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

test('Home shows the cycle logging streak and lets users browse bills and paydays across years', async () => {
  const { tree } = await render(<HomeScreen />, arjunWithPlan());
  expect(shown(tree, 'logging-streak')).toContain('0 days');
  await press(tree, 'open-calendar');
  expect(shown(tree, 'calendar-month')).toBe('November 2026');
  expect(text(tree)).toContain('Payday');
  expect(text(tree)).toContain('Bill due');
  await press(tree, 'calendar-next');
  await press(tree, 'calendar-next');
  expect(shown(tree, 'calendar-month')).toBe('January 2027');
  await press(tree, 'calendar-prev');
  expect(shown(tree, 'calendar-month')).toBe('December 2026');
});

test('home: safe to spend today, the plan and goal dates (FR-41)', async () => {
  const { tree } = await render(<HomeScreen />, arjunWithPlan());
  expect(shown(tree, 'home-income')).toBe('₹45,000');
  expect(shown(tree, 'home-fixed-costs')).toBe('₹18,000');
  expect(shown(tree, 'home-daily')).toBe('₹675');
  expect(shown(tree, 'home-left')).toBe('₹20,250 left of ₹20,250 to spend');
  const json = text(tree);
  expect(json).toContain('75·15·10');
  expect(json).toContain('Manali');
  expect(json).toContain('Dec 2027');
});

test('Mint Home shows the same cycle amounts in Malayalam', async () => {
  const { tree } = await render(
    <I18nProvider language="ml">
      <HomeScreen onAsk={jest.fn()} />
    </I18nProvider>,
    arjunWithPlan(),
  );
  const json = text(tree);
  expect(json).toContain('വരുമാനം');
  expect(json).toContain('സ്ഥിര ചെലവുകൾ');
  expect(json).toContain('ചെലവാക്കാമോ?');
  expect(shown(tree, 'home-income')).toBe('₹45,000');
  expect(shown(tree, 'home-fixed-costs')).toBe('₹18,000');
  expect(shown(tree, 'home-daily')).toBe('₹675');
});

test('Mint Home keeps totals above the daily card and connects its shortcuts', async () => {
  const onAsk = jest.fn();
  const onChangePlan = jest.fn();
  const onSettings = jest.fn();
  const { tree } = await render(
    <HomeScreen
      onAsk={onAsk}
      onChangePlan={onChangePlan}
      onSettings={onSettings}
    />,
    arjunWithPlan(),
  );
  const json = text(tree);
  expect(json.indexOf('home-income')).toBeLessThan(
    json.indexOf('home-fixed-costs'),
  );
  expect(json.indexOf('home-fixed-costs')).toBeLessThan(
    json.indexOf('home-daily'),
  );
  expect(json.indexOf('home-daily')).toBeLessThan(json.indexOf('add-spend'));
  expect(json).toContain('15 November – 14 December');
  await press(tree, 'open-afford');
  await press(tree, 'open-ask');
  await press(tree, 'bucket-plan');
  await press(tree, 'open-settings');
  expect(onAsk).toHaveBeenCalledTimes(2);
  expect(onChangePlan).toHaveBeenCalledTimes(1);
  expect(onSettings).toHaveBeenCalledTimes(1);
});

test('home: a spend shows its effect first, is saved, then lowers today’s amount (FR-25, FR-54)', async () => {
  const { tree, fake } = await render(<HomeScreen />, arjunWithPlan());
  await press(tree, 'add-spend');
  await type(tree, 'spend-amount-input', '25000');
  expect(shown(tree, 'spend-verdict')).toBe(
    'More than what’s left to spend this month.',
  );
  await type(tree, 'spend-amount-input', '500');
  expect(shown(tree, 'spend-verdict')).toBe('Fits your plan.');
  expect(text(tree)).toContain('₹675 → ₹658');
  await press(tree, 'spend-category-food');
  await press(tree, 'spend-method-cash');
  await type(tree, 'spend-label', 'Lunch');
  await press(tree, 'save-spend');
  expect(shown(tree, 'home-daily')).toBe('₹658');
  expect(shown(tree, 'home-left')).toBe('₹19,750 left of ₹20,250 to spend');
  expect(text(tree)).toContain('Lunch');
  expect(text(tree)).toContain('Cash');

  // Saved exactly, so it is still there after the app restarts.
  const saved = JSON.parse(
    await fake.transport.call(
      'ledger.spends',
      JSON.stringify({ from: '2026-11-01', to: '2026-11-30' }),
    ),
  ).result;
  expect(saved).toEqual([
    {
      id: expect.any(Number),
      amountPaise: 50000,
      bucketName: 'Spend',
      bucketKind: 'spend',
      category: 'food',
      note: 'Lunch',
      spentOn: '2026-11-15',
      source: 'manual',
      paymentMethod: 'cash',
    },
  ]);
  const again = await render(<HomeScreen />, {
    ...arjunWithPlan(),
    spends: saved,
  });
  expect(shown(again.tree, 'home-daily')).toBe('₹658');

  await press(tree, `remove-spend-${saved[0].id}`);
  expect(shown(tree, 'home-daily')).toBe('₹675');
  expect(text(tree)).not.toContain('Lunch');
});

test('home: a spend from Save is recorded but leaves today’s amount alone (FR-25)', async () => {
  const { tree } = await render(<HomeScreen />, arjunWithPlan());
  await press(tree, 'add-spend');
  await type(tree, 'spend-amount-input', '1000');
  await press(tree, 'spend-bucket-Save');
  expect(
    tree.root.findAll(n => n.props.testID === 'spend-verdict'),
  ).toHaveLength(0);
  await press(tree, 'save-spend');
  expect(shown(tree, 'home-daily')).toBe('₹675');
  expect(
    tree.root.findAll(
      n =>
        typeof n.type === 'string' &&
        typeof n.props.testID === 'string' &&
        /^spend-\d+$/.test(n.props.testID),
    ),
  ).toHaveLength(1);
});

/** The phone's speech, faked: hears `heard`. */
const fakeSpeech = (heard: string | null) => ({
  canListen: () => true,
  listen: jest.fn(async () => heard),
  stopListening: jest.fn(),
  speak: jest.fn(),
  stopSpeaking: jest.fn(),
});

test('home: Add by voice fills the sheet and saves only on Add (FR-26)', async () => {
  const speech = fakeSpeech('Spent 500 on tea by UPI');
  const { tree, fake } = await render(
    <HomeScreen speech={speech} />,
    arjunWithPlan(),
  );
  await press(tree, 'add-by-voice');
  expect(speech.listen).toHaveBeenCalledWith('auto-en');
  const field = (id: string) =>
    tree.root.find(n => n.props.testID === id && n.props.value !== undefined)
      .props.value;
  expect(field('spend-amount-input')).toBe('500');
  expect(field('spend-label')).toBe('tea');
  expect(
    tree.root.find(n => n.props.testID === 'spend-method-upi').props.selected,
  ).toBe(true);
  expect(text(tree)).toContain('Check what we heard, then tap Add.');
  const spends = async () =>
    JSON.parse(
      await fake.transport.call(
        'ledger.spends',
        JSON.stringify({ from: '2026-11-01', to: '2026-11-30' }),
      ),
    ).result;
  expect(await spends()).toEqual([]);
  await press(tree, 'save-spend');
  expect(await spends()).toEqual([
    expect.objectContaining({
      amountPaise: 50000,
      category: 'food',
      note: 'tea',
      bucketKind: 'spend',
      paymentMethod: 'upi',
    }),
  ]);
  expect(text(tree)).toContain('UPI');
  expect(shown(tree, 'home-daily')).toBe('₹658');
});

test('home: voice from Save picks the Save bucket; nothing heard says so (FR-26)', async () => {
  const save = await render(
    <HomeScreen speech={fakeSpeech('spent 1000 on a shirt from savings')} />,
    arjunWithPlan(),
  );
  await press(save.tree, 'add-by-voice');
  await press(save.tree, 'save-spend');
  expect(shown(save.tree, 'home-daily')).toBe('₹675');

  const none = await render(
    <HomeScreen speech={fakeSpeech(null)} />,
    arjunWithPlan(),
  );
  await press(none.tree, 'add-by-voice');
  expect(shown(none.tree, 'voice-missed')).toBe(
    'Didn’t catch that. Try again, or add it by typing.',
  );
  expect(
    none.tree.root.findAll(
      n => n.props.testID === 'save-spend' && n.props.visible,
    ),
  ).toHaveLength(0);
});

test('home: no Add by voice where the phone cannot listen (FR-26)', async () => {
  const { tree } = await render(<HomeScreen />, arjunWithPlan());
  expect(
    tree.root.findAll(n => n.props.testID === 'add-by-voice'),
  ).toHaveLength(0);
});

test('home: live listening sheet streams partials, supports stop/cancel, and surfaces mic permission error', async () => {
  let resolveListen: (text: string | null) => void = () => {};
  let onPartialCb: (t: string) => void = () => {};
  const openSettings = jest.fn(async () => {});
  const speech: Speech = {
    canListen: () => true,
    listen: jest.fn(
      () =>
        new Promise<string | null>(resolve => {
          resolveListen = resolve;
        }),
    ),
    stopListening: jest.fn(() => resolveListen('Spent 500 on tea')),
    cancelListening: jest.fn(() => resolveListen(null)),
    onPartial: listener => {
      onPartialCb = listener;
      return () => {};
    },
    openSettings,
    speak: jest.fn(),
    stopSpeaking: jest.fn(),
  };

  const { tree } = await render(
    <HomeScreen speech={speech} />,
    arjunWithPlan(),
  );
  await act(async () => {
    tree.root.findByProps({ testID: 'add-by-voice' }).props.onPress();
  });
  expect(shown(tree, 'voice-partial')).toBe('Speak now…');

  await act(async () => {
    onPartialCb('Spent 500');
  });
  expect(shown(tree, 'voice-partial')).toBe('Spent 500');

  await press(tree, 'voice-stop');
  expect(speech.stopListening).toHaveBeenCalledTimes(1);
  expect(
    tree.root.find(n => n.props.testID === 'spend-amount-input').props.value,
  ).toBe('500');
  await press(tree, 'save-spend');

  // Cancel dismisses cleanly with no error shown.
  await act(async () => {
    tree.root.findByProps({ testID: 'add-by-voice' }).props.onPress();
  });
  await press(tree, 'voice-cancel');
  expect(
    tree.root.findAll(n => n.props.testID === 'voice-missed'),
  ).toHaveLength(0);

  // Mic denied shows message + Open phone settings button.
  (speech.listen as jest.Mock).mockRejectedValueOnce(
    new SpeechError('permission_denied'),
  );
  await press(tree, 'add-by-voice');
  expect(shown(tree, 'voice-missed')).toContain('Microphone access is off');
  await press(tree, 'voice-open-settings');
  expect(openSettings).toHaveBeenCalledTimes(1);
});

test('home: a plan chosen part-way through the pay month shares Spend by the days left (FR-36)', async () => {
  // Pay day 1, plan chosen on 15 Nov: 16 of November's 30 days are left.
  const { tree, fake } = await render(<HomeScreen />, {
    ...arjunWithPlan(),
    incomes: ARJUN.incomes,
  });
  expect(shown(tree, 'home-left')).toBe('₹10,800 left of ₹10,800 to spend');
  expect(shown(tree, 'home-daily')).toBe('₹675');
  expect(text(tree)).toContain('16 days left');
  expect(
    JSON.parse(await fake.transport.call('cycle.current', '{}')).result,
  ).toEqual(
    expect.objectContaining({
      scheduled: '2026-11-01',
      start: '2026-11-15',
      end: '2026-11-30',
      partial: true,
    }),
  );
});

test('home: a late salary keeps the old month running until it is confirmed (FR-37)', async () => {
  const { tree, fake } = await render(<HomeScreen />, {
    ...arjunWithPlan(),
    cycles: [
      {
        id: 1,
        scheduled: '2026-10-15',
        start: '2026-10-15',
        end: '2026-11-14',
        partial: false,
      },
    ],
  });
  expect(text(tree)).toContain('Salary not seen yet');
  // What is left is spread over up to 5 more days, never all on one day.
  expect(shown(tree, 'home-daily')).toBe('₹4,050');
  await press(tree, 'start-month');
  await press(tree, 'salary-apply');
  const now = JSON.parse(
    await fake.transport.call('cycle.current', '{}'),
  ).result;
  expect(now).toEqual(
    expect.objectContaining({
      scheduled: '2026-11-15',
      start: '2026-11-15',
      end: '2026-12-14',
      partial: false,
    }),
  );
  expect(tree.root.findAll(n => n.props.testID === 'salary-card')).toHaveLength(
    0,
  );
  expect(shown(tree, 'home-daily')).toBe('₹675');
});

test('home: up to 5 days before pay day the salary can start the month early (FR-38)', async () => {
  const { tree, fake } = await render(<HomeScreen />, {
    ...arjunWithPlan(),
    cycles: [
      {
        id: 1,
        scheduled: '2026-10-19',
        start: '2026-10-19',
        end: '2026-11-18',
        partial: false,
      },
    ],
    incomes: ARJUN.incomes.map(i => ({ ...i, payDay: 19 })),
  });
  expect(text(tree)).toContain('due on 19 November');
  await press(tree, 'start-month');
  await press(tree, 'salary-apply');
  const all = fake.state.cycles;
  expect(all.map(c => [c.start, c.end])).toEqual([
    ['2026-10-19', '2026-11-14'],
    ['2026-11-15', '2026-12-18'],
  ]);
});

test('home: the Settings button shows only when Settings is wired', async () => {
  const without = await render(<HomeScreen />, arjunWithPlan());
  expect(
    without.tree.root.findAll(n => n.props.testID === 'open-settings'),
  ).toHaveLength(0);
  const onSettings = jest.fn();
  const { tree } = await render(
    <HomeScreen onSettings={onSettings} />,
    arjunWithPlan(),
  );
  await press(tree, 'open-settings');
  expect(onSettings).toHaveBeenCalled();
});

test('home: asks for name when unset and greets user by saved profile name', async () => {
  const { tree, fake } = await render(<HomeScreen />, arjunWithPlan());
  expect(text(tree)).toContain('Hello');
  await press(tree, 'home-ask-name');
  await act(async () => {
    tree.root
      .findByProps({ testID: 'profile-name-input' })
      .props.onChangeText(' Amina ');
  });
  await press(tree, 'profile-name-save');
  expect(fake.state.profile?.displayName).toBe('Amina');
  expect(text(tree)).toContain('Hello, Amina');

  // Re-open via header Profile icon and clear name cleanly back to null.
  await press(tree, 'open-profile');
  await act(async () => {
    tree.root
      .findByProps({ testID: 'profile-name-input' })
      .props.onChangeText('   ');
  });
  await press(tree, 'profile-name-save');
  expect(fake.state.profile?.displayName ?? null).toBeNull();
  expect(text(tree)).toContain('Hello');
});

test('home: skipped steps show as a Finish setup list (FR-79)', async () => {
  const none = await render(
    <HomeScreen onFinish={jest.fn()} />,
    arjunWithPlan(),
  );
  expect(
    none.tree.root.findAll(n => n.props.testID === 'finish-setup'),
  ).toHaveLength(0);
  const onFinish = jest.fn();
  const { tree } = await render(
    <HomeScreen setup={['about_you', 'goals']} onFinish={onFinish} />,
    arjunWithPlan(),
  );
  expect(
    tree.root.findAll(n => n.props.testID === 'finish-setup').length,
  ).toBeGreaterThan(0);
  await press(tree, 'finish-goals');
  expect(onFinish).toHaveBeenCalledWith('goals');
});

test('home: bank SMS to sort, or the offer to set tracking up (FR-27)', async () => {
  const sms = { onOpen: jest.fn(), onSetUp: jest.fn() };
  const ids = (tree: ReactTestRenderer.ReactTestRenderer) =>
    ['sms-to-sort', 'sms-offer'].filter(
      id => tree.root.findAll(n => n.props.testID === id).length > 0,
    );
  const quiet = await render(
    <HomeScreen sms={{ ...sms, pending: 0, offerSetup: false }} />,
    arjunWithPlan(),
  );
  expect(ids(quiet.tree)).toEqual([]);
  const offer = await render(
    <HomeScreen sms={{ ...sms, pending: 0, offerSetup: true }} />,
    arjunWithPlan(),
  );
  expect(ids(offer.tree)).toEqual(['sms-offer']);
  await press(offer.tree, 'sms-set-up');
  expect(sms.onSetUp).toHaveBeenCalled();
  const waiting = await render(
    <HomeScreen sms={{ ...sms, pending: 2, offerSetup: true }} />,
    arjunWithPlan(),
  );
  expect(ids(waiting.tree)).toEqual(['sms-to-sort']);
  await press(waiting.tree, 'open-sms');
  expect(sms.onOpen).toHaveBeenCalled();
});

test('home: spends are read again when Home comes back into view', async () => {
  const { tree, fake } = await render(
    <HomeScreen refresh={0} />,
    arjunWithPlan(),
  );
  const before = shown(tree, 'home-left');
  fake.state.spends.push({
    id: 501,
    amountPaise: 50000,
    bucketName: 'Spend',
    bucketKind: 'spend',
    category: null,
    note: null,
    spentOn: '2026-11-15',
    source: 'sms',
  });
  await act(async () => {
    tree.update(
      <PlanProvider
        store={(tree.root.findByType(PlanProvider).props as any).store}
        math={(tree.root.findByType(PlanProvider).props as any).math}
        today={(tree.root.findByType(PlanProvider).props as any).today}
      >
        <HomeScreen refresh={1} />
      </PlanProvider>,
    );
  });
  expect(before).toBe('₹20,250 left of ₹20,250 to spend');
  expect(shown(tree, 'home-left')).toBe('₹19,750 left of ₹20,250 to spend');
});

test('finish setup: lists skipped steps and follows the store (FR-79)', async () => {
  const fake = fakeStoreTransport(
    structuredClone({
      ...ARJUN,
      profile: { ...ARJUN.profile, ageBand: null, occupation: null },
      goals: [],
    }),
  );
  const store = new PayPlanStore(fake.transport);
  let listener: (area: 'profile' | 'inputs') => void = () => {};
  const onChanged = jest.fn((l: typeof listener) => {
    listener = l;
    return () => {};
  });
  let items: SetupItem[] = [];
  function Probe(): null {
    items = useFinishSetup(store, onChanged as never);
    return null;
  }
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(<Probe />);
  });
  expect(items).toEqual(['about_you', 'goals']);
  await act(async () => {
    await store.setAboutYou('25_34', null);
    listener('profile');
  });
  expect(items).toEqual(['goals']);
  await act(async () => tree!.unmount());
});

test('rule list: warns at ₹0 left and links to edit income and fixed costs', async () => {
  const fake = fakeStoreTransport(structuredClone(ARJUN));
  const zeroMath = Object.assign(
    Object.create(PlanMath.prototype) as PlanMath,
    {
      base: async () => ({
        ok: true as const,
        value: {
          income: 1800000,
          monthlyFixed: 1800000,
          toPlan: 0,
          emergencyFund: 5400000,
        },
      }),
      recommend: async () => 'zero' as const,
      standardRules: async () => [],
      summary: async () => ({
        ok: false as const,
        error: { kind: 'failed' as const, code: 'none' },
      }),
    },
  );
  const onEditIncome = jest.fn();
  const onEditFixedCosts = jest.fn();
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <PlanProvider
        store={new PayPlanStore(fake.transport)}
        math={zeroMath}
        today={NOV_15}
      >
        <RuleListScreen
          onOpen={jest.fn()}
          onCustom={jest.fn()}
          onZero={jest.fn()}
          onEditIncome={onEditIncome}
          onEditFixedCosts={onEditFixedCosts}
        />
      </PlanProvider>,
    );
  });
  expect(shown(tree!, 'plan-breakdown')).toBe(
    'Income ₹18,000 − Fixed costs ₹18,000 = ₹0 left to plan.',
  );
  expect(text(tree!)).toContain('Nothing is left to plan after fixed costs');
  await press(tree!, 'plan-edit-income');
  await press(tree!, 'plan-edit-fixed');
  expect(onEditIncome).toHaveBeenCalledTimes(1);
  expect(onEditFixedCosts).toHaveBeenCalledTimes(1);
});

test('PlanProvider reloads when inputs change in the store', async () => {
  const fake = fakeStoreTransport(structuredClone(ARJUN));
  let emit: (area: 'inputs' | 'profile' | 'plan') => void = () => {};
  const subscribe = jest.fn((listener: typeof emit) => {
    emit = listener;
    return () => {};
  });
  let toPlan = 2700000;
  const dynamicMath = Object.assign(
    Object.create(PlanMath.prototype) as PlanMath,
    {
      base: async () => ({
        ok: true as const,
        value: {
          income: 4500000,
          monthlyFixed: toPlan === 2700000 ? 1800000 : 2500000,
          toPlan,
          emergencyFund: 5400000,
        },
      }),
      recommend: async () => 'r75' as const,
      standardRules: async () => [],
    },
  );
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <PlanProvider
        store={new PayPlanStore(fake.transport)}
        math={dynamicMath}
        today={NOV_15}
        subscribe={subscribe as never}
      >
        <RuleListScreen
          onOpen={jest.fn()}
          onCustom={jest.fn()}
          onZero={jest.fn()}
        />
      </PlanProvider>,
    );
  });
  expect(shown(tree!, 'plan-breakdown')).toContain('₹27,000 left to plan.');
  toPlan = 2000000;
  await act(async () => {
    emit('inputs');
  });
  expect(shown(tree!, 'plan-breakdown')).toContain('₹20,000 left to plan.');
});

test('rule detail: goal-date check suggests Custom 50·15·35 for Arjun on 75·15·10 and applies it on Confirm (FR-17)', async () => {
  const onChosen = jest.fn();
  const onCustom = jest.fn();
  const { tree, fake } = await render(
    <RuleDetailScreen
      optionKey="r75#1"
      onBack={jest.fn()}
      onChosen={onChosen}
      onCustom={onCustom}
    />,
  );
  expect(shown(tree, 'goal-check-1')).toContain(
    'Manali trip by Jun 2027 needs ₹13,430/month (saving ₹6,750/month now); no standard rule fits.',
  );
  expect(text(tree)).toContain('Custom 50·15·35 (₹452/day)');

  await press(tree, 'goal-check-custom-1');
  expect(onCustom).toHaveBeenCalledWith([5000, 1500, 3500]);

  await press(tree, 'goal-check-apply-1');
  expect(fake.state.plans).toEqual([]);
  await press(tree, 'dialog-confirm');
  expect(fake.state.plans).toEqual([
    expect.objectContaining({
      rule: 'custom',
      reason: 'onboarding',
      effectiveFrom: '2026-11-15',
    }),
  ]);
  expect(JSON.parse(fake.state.plans[0].splitJson)).toEqual(
    expect.objectContaining({
      id: 'custom',
      amounts: { invest: 405000, save: 938000 },
    }),
  );
  expect(onChosen).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'Custom 50·15·35',
    }),
  );
});

test('rule detail: goal-date check suggests a standard rule when one fits, and protects the daily floor (FR-17, FR-18)', async () => {
  const sepSeed = {
    ...ARJUN,
    goals: ARJUN.goals.map(g =>
      g.id === 6 ? { ...g, targetYearMonth: 202709 } : g,
    ),
  };
  const sep = await render(
    <RuleDetailScreen
      optionKey="r50#0"
      onBack={jest.fn()}
      onChosen={jest.fn()}
    />,
    sepSeed,
  );
  expect(shown(sep.tree, 'goal-check-1')).toContain(
    'Manali trip by Sep 2027 needs ₹9,400/month; this plan puts ₹5,400/month toward goals.',
  );
  expect(text(sep.tree)).toContain('Switch to Custom 60·20·20 (₹540/day)');

  const floorSeed = {
    ...ARJUN,
    profile: { ...ARJUN.profile, dailyFloorPaise: 60000 },
  };
  const onEditGoal = jest.fn();
  const guarded = await render(
    <RuleDetailScreen
      optionKey="r75#1"
      onBack={jest.fn()}
      onChosen={jest.fn()}
      onEditGoal={onEditGoal}
    />,
    floorSeed,
  );
  expect(shown(guarded.tree, 'goal-check-1')).toContain(
    'Any faster split leaves less than your ₹600/day comfort floor. On this plan it is ready by Dec 2027.',
  );
  expect(
    guarded.tree.root.findAll(n => n.props.testID === 'goal-check-apply-1'),
  ).toHaveLength(0);
  await press(guarded.tree, 'goal-check-edit-goal-1');
  expect(onEditGoal).toHaveBeenCalledTimes(1);
  await press(guarded.tree, 'goal-check-keep-1');
  expect(shown(guarded.tree, 'goal-check-kept-1')).toContain(
    'Keeping this plan — Manali trip will be ready by Dec 2027.',
  );
});

test('custom split: warns when daily spend drops below the user comfort floor (FR-18)', async () => {
  const { tree } = await render(
    <CustomSplitScreen
      initialShares={[1000, 4500, 4500]}
      onBack={jest.fn()}
      onChosen={jest.fn()}
    />,
  );
  expect(shown(tree, 'custom-floor-warning')).toContain(
    'This leaves ₹90 a day to spend — below your ₹200 a day comfort floor.',
  );
});

test('home: shows goal-date check card and opens Change plan when a fix is tapped (FR-17)', async () => {
  const onChangeTo = jest.fn();
  const { tree } = await render(
    <HomeScreen onChangeTo={onChangeTo} />,
    arjunWithPlan(),
  );
  expect(shown(tree, 'goal-check-1')).toContain(
    'Manali trip by Jun 2027 needs ₹13,430/month',
  );
  await press(tree, 'goal-check-apply-1');
  expect(onChangeTo).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'Custom 50·15·35',
      rule: expect.objectContaining({ id: 'custom' }),
    }),
  );
});

test('home: ATM Cash wallet displays cash left separately from Spend budget (FR-35)', async () => {
  const fake = fakeStoreTransport(structuredClone(arjunWithPlan()));
  const baseTransport = fake.transport;
  const walletTransport = {
    call: async (method: string, request: string) =>
      method === 'sms.cashWallet'
        ? JSON.stringify({
            result: {
              deposits: [200000],
              cashSpends: [50000],
              withdrawals: [],
            },
          })
        : baseTransport.call(method, request),
  };
  const walletMath = new PlanMath(recordedEngine());
  const origSpendStatus = walletMath.spendStatus.bind(walletMath);
  walletMath.spendStatus = async (
    budget: number,
    spends: number[],
    daysLeft: number,
  ) => {
    if (spends.length === 1 && (budget === 0 || budget === 200000)) {
      const spent = spends[0];
      const spendLeft = budget - spent;
      return { spent, spendLeft, daily: spendLeft };
    }
    return origSpendStatus(budget, spends, daysLeft);
  };
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <PlanProvider
        store={new PayPlanStore(walletTransport)}
        math={walletMath}
        today={NOV_15}
      >
        <HomeScreen />
      </PlanProvider>,
    );
  });
  expect(shown(tree!, 'home-left')).toBe('₹20,250 left of ₹20,250 to spend');
  expect(shown(tree!, 'cash-wallet-left')).toBe('₹1,500 cash left in hand');
  expect(text(tree!)).toContain('₹2,000 from ATM · ₹500 spent in cash');
});

test('home: two-part salary offers Wait for the rest without cutting pay, or Start with what came (FR-39)', async () => {
  const seed = {
    ...arjunWithPlan(),
    incomes: ARJUN.incomes.map(i => ({ ...i, payDay: 15 })),
    cycles: [
      {
        id: 1,
        scheduled: '2026-10-15',
        start: '2026-10-15',
        end: '2026-11-14',
        partial: false,
      },
    ],
  };
  const { tree, fake } = await render(<HomeScreen />, seed);
  await press(tree, 'start-month');
  await type(tree, 'salary-actual-input', '38000');

  expect(text(tree)).toContain('₹7,000 less than your usual salary');
  expect(shown(tree, 'salary-spend-row')).toBe(
    'Spend allocation: ₹15,000 (₹500 a day)',
  );
  expect(shown(tree, 'salary-invest-row')).toBe('Invest allocation: ₹3,000');
  expect(shown(tree, 'salary-save-row')).toBe('Save allocation: ₹2,000');
  expect(shown(tree, 'salary-goals-total')).toBe(
    'To goals (Invest + Save): ₹5,000',
  );

  // "Wait for the rest" leaves the running cycle untouched.
  await press(tree, 'salary-wait');
  expect(fake.state.cycles).toHaveLength(1);

  // "Start with what came" starts the cycle at ₹38,000 without changing usual ₹45,000 salary.
  await press(tree, 'start-month');
  await type(tree, 'salary-actual-input', '38000');
  await press(tree, 'salary-apply');
  expect(fake.state.cycles).toHaveLength(2);
  expect(fake.state.cycles[1].actualIncomePaise).toBe(3800000);
  expect(fake.state.incomes[0].amountPaise).toBe(4500000);
  expect(shown(tree, 'home-income')).toBe('₹38,000');
  expect(shown(tree, 'home-fixed-costs')).toBe('₹18,000');
  expect(shown(tree, 'home-daily')).toBe('₹500');
  expect(shown(tree, 'home-left')).toBe('₹15,000 left of ₹15,000 to spend');
});

test('home: extra salary offers Goals, Spend, and Ignore and updates the running cycle (FR-39)', async () => {
  const seed = {
    ...arjunWithPlan(),
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-15',
        start: '2026-11-15',
        end: '2026-12-14',
        partial: false,
      },
    ],
  };
  const { tree, fake } = await render(<HomeScreen />, seed);

  await press(tree, 'adjust-salary');
  await type(tree, 'salary-actual-input', '50000');
  expect(text(tree)).toContain('₹5,000 extra above your usual salary');

  // Goals: adds ₹5,000 to Save (₹7,700), Invest stays ₹4,050, To goals ₹11,750, Spend ₹20,250.
  await press(tree, 'salary-bonus-goals');
  expect(shown(tree, 'salary-spend-row')).toBe(
    'Spend allocation: ₹20,250 (₹675 a day)',
  );
  expect(shown(tree, 'salary-invest-row')).toBe('Invest allocation: ₹4,050');
  expect(shown(tree, 'salary-save-row')).toBe('Save allocation: ₹7,700');
  expect(shown(tree, 'salary-goals-total')).toBe(
    'To goals (Invest + Save): ₹11,750',
  );
  await press(tree, 'salary-apply');
  expect(fake.state.cycles[0].bonusChoice).toBe('goals');
  expect(shown(tree, 'home-daily')).toBe('₹675');
  expect(shown(tree, 'home-left')).toBe('₹20,250 left of ₹20,250 to spend');

  // Spend: adds ₹5,000 to Spend (₹25,250, ₹841/day floored).
  await press(tree, 'adjust-salary');
  await type(tree, 'salary-actual-input', '50000');
  await press(tree, 'salary-bonus-spend');
  expect(shown(tree, 'salary-spend-row')).toBe(
    'Spend allocation: ₹25,250 (₹841 a day)',
  );
  expect(shown(tree, 'salary-save-row')).toBe('Save allocation: ₹2,700');
  await press(tree, 'salary-apply');
  expect(fake.state.cycles[0].bonusChoice).toBe('spend');
  expect(shown(tree, 'home-daily')).toBe('₹841');
  expect(shown(tree, 'home-left')).toBe('₹25,250 left of ₹25,250 to spend');

  // Ignore: keeps base Spend ₹20,250 (₹675/day).
  await press(tree, 'adjust-salary');
  await type(tree, 'salary-actual-input', '50000');
  await press(tree, 'salary-bonus-ignore');
  expect(shown(tree, 'salary-ignore-note')).toContain(
    'outside your monthly plan',
  );
  await press(tree, 'salary-apply');
  expect(fake.state.cycles[0].bonusChoice).toBe('ignore');
  expect(shown(tree, 'home-daily')).toBe('₹675');
  expect(fake.state.incomes[0].amountPaise).toBe(4500000);
});

test('home: salary shortfall shows exact gap, never implies moving money, and offers recovery actions (FR-40)', async () => {
  const onEditFixedCosts = jest.fn();
  const onEditIncome = jest.fn();
  const seed = {
    ...arjunWithPlan(),
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-15',
        start: '2026-11-15',
        end: '2026-12-14',
        partial: false,
      },
    ],
  };
  const { tree, fake } = await render(
    <HomeScreen
      onEditFixedCosts={onEditFixedCosts}
      onEditIncome={onEditIncome}
    />,
    seed,
  );

  await press(tree, 'adjust-salary');
  await type(tree, 'salary-actual-input', '15000');
  expect(text(tree)).toContain('Short by ₹3,000 for fixed costs');
  expect(text(tree)).toContain('PayPlan never moves money');
  expect(text(tree)).toContain('does not mark fixed costs as paid');

  await press(tree, 'salary-use-savings');
  expect(fake.state.cycles[0].actualIncomePaise).toBe(1500000);
  expect(fake.state.cycles[0].coverShortfallFromSavings).toBe(true);
  expect(shown(tree, 'home-daily')).toBe('₹0');
  expect(shown(tree, 'home-left')).toBe('₹0 left of ₹0 to spend');
  expect(text(tree)).toContain(
    'Cover ₹3,000 from your own savings outside PayPlan — PayPlan never moves money.',
  );

  await press(tree, 'shortfall-edit-fixed');
  await press(tree, 'shortfall-edit-income');
  expect(onEditFixedCosts).toHaveBeenCalledTimes(1);
  expect(onEditIncome).toHaveBeenCalledTimes(1);

  // Baseline fixed-cost shortfall (expected income ₹15,000 < ₹18,000 fixed costs).
  const baselineShortfall = {
    ...arjunWithPlan(),
    incomes: ARJUN.incomes.map(i => ({ ...i, amountPaise: 1500000 })),
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-15',
        start: '2026-11-15',
        end: '2026-12-14',
        partial: false,
      },
    ],
  };
  const baseRender = await render(
    <HomeScreen
      onEditFixedCosts={onEditFixedCosts}
      onEditIncome={onEditIncome}
    />,
    baselineShortfall,
  );
  expect(text(baseRender.tree)).toContain('Short by ₹3,000 for fixed costs');
  await press(baseRender.tree, 'shortfall-use-savings');
  expect(shown(baseRender.tree, 'home-income')).toBe('₹15,000');
  expect(shown(baseRender.tree, 'home-fixed-costs')).toBe('₹18,000');
  expect(shown(baseRender.tree, 'home-daily')).toBe('₹0');
  expect(text(baseRender.tree)).toContain('₹3,000');
});

test('a long spend note and its amount have their own row above receipt and removal actions', async () => {
  const onReceipts = jest.fn();
  const { tree } = await render(<HomeScreen onReceipts={onReceipts} />, {
    ...arjunWithPlan(),
    spends: [
      {
        id: 9,
        spentOn: '2026-11-15',
        note: 'shopping car washing',
        amountPaise: 50000,
        source: 'manual',
        bucketKind: 'spend',
        bucketName: 'Spend',
        category: 'shopping',
        paymentMethod: 'cash',
      },
    ],
  });
  const heading = tree.root.findByProps({ testID: 'spend-heading-9' });
  expect(heading.findAll(n => Boolean(n.props.onPress))).toHaveLength(0);
  expect(text(tree)).toContain('shopping car washing');
  expect(text(tree)).toContain('15 November · Spend · Shopping · Cash');
  await press(tree, 'attach-receipt-9');
  expect(onReceipts).toHaveBeenCalledWith(
    expect.objectContaining({
      spendId: 9,
      prefillTitle: 'shopping car washing',
    }),
  );
});

test('Malayalam voice entry is independent of English screens and preserves the reviewed script', async () => {
  const speech = fakeSpeech('ചായയ്ക്ക് ൫൦൦ രൂപ');
  const { tree, fake } = await render(
    <HomeScreen speech={speech} />,
    arjunWithPlan(),
  );
  for (const testID of ['speech-auto', 'speech-ml', 'speech-en']) {
    expect(tree.root.findAllByProps({ testID })).toHaveLength(0);
  }
  await press(tree, 'add-by-voice');
  expect(speech.listen).toHaveBeenCalledWith('auto-en');
  expect(tree.root.findByProps({ testID: 'spend-label' }).props.value).toBe(
    'ചായയ്ക്ക്',
  );
  await press(tree, 'save-spend');
  const rows = JSON.parse(
    await fake.transport.call(
      'ledger.spends',
      JSON.stringify({ from: '2026-11-01', to: '2026-11-30' }),
    ),
  ).result;
  expect(rows).toEqual([
    expect.objectContaining({ note: 'ചായയ്ക്ക്', amountPaise: 50000 }),
  ]);
});

test('home: goal roadmap shows projected Dec/Jan allocations, priority explanation and assumptions without changing saved (Task 03)', async () => {
  const DEC_1 = new Date(2026, 11, 1);
  const rules = recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as { id: string }[];
  const r80 = rules.find(r => r.id === 'r80')!;
  const seed = {
    ...ARJUN,
    incomes: ARJUN.incomes.map(i => ({ ...i, amountPaise: 6550000 })),
    goals: [
      {
        id: 101,
        preset: 'emergency_fund' as const,
        name: 'Emergency',
        targetPaise: 750000,
        savedPaise: 0,
        targetYearMonth: null,
        priority: 1,
      },
      {
        id: 102,
        preset: 'trip' as const,
        name: 'Trip',
        targetPaise: 500000,
        savedPaise: 0,
        targetYearMonth: null,
        priority: 2,
      },
    ],
    plans: [
      {
        rule: 'r80',
        splitJson: JSON.stringify(r80),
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
  };

  const { tree, fake } = await render(<HomeScreen />, seed, DEC_1);
  expect(shown(tree, 'ready-0')).toBe('Dec 2026');
  expect(shown(tree, 'ready-1')).toBe('Jan 2027');

  await press(tree, 'goal-roadmap-row-1');
  const tripSheet = text(tree);
  expect(tripSheet).toContain('Target ₹5,000 · Actual saved ₹0 (unchanged)');
  expect(tripSheet).toContain(
    'Projected forecast only — actual saved balances stay unchanged and PayPlan does not move money.',
  );
  expect(tripSheet).toContain(
    'Priority #2: savings go to higher-priority goals (Emergency) first before contributing here.',
  );
  expect(tripSheet).toContain('Planned pool: ₹9,500 a month.');
  expect(tripSheet).toContain(
    'Full first-cycle savings is assumed when partial-cycle capacity is unknown.',
  );
  expect(shown(tree, 'roadmap-contrib-2026-12')).toBe(
    'Planned contribution: +₹2,000',
  );
  expect(shown(tree, 'roadmap-contrib-2027-01')).toBe(
    'Planned contribution: +₹3,000',
  );
  expect(shown(tree, 'roadmap-unallocated-2027-01')).toBe(
    'Unallocated pool: ₹6,500',
  );

  await press(tree, 'roadmap-goal-chip-0');
  expect(shown(tree, 'roadmap-priority-note')).toBe(
    'Priority #1: receives available monthly goal savings first.',
  );
  expect(shown(tree, 'roadmap-contrib-2026-12')).toBe(
    'Planned contribution: +₹7,500',
  );

  await press(tree, 'goal-roadmap-close');
  expect(fake.state.goals.map(g => g.savedPaise)).toEqual([0, 0]);
  expect(fake.state.spends).toHaveLength(0);
});

test('home: goal roadmap handles duplicate names, zero savings and adjusted salary schedules cleanly', async () => {
  // Duplicate goal names track distinctly by index/ID.
  const dupSeed = {
    ...arjunWithPlan(),
    goals: [
      {
        id: 201,
        preset: 'trip' as const,
        name: 'Trip',
        targetPaise: 400000,
        savedPaise: 100000,
        targetYearMonth: null,
        priority: 1,
      },
      {
        id: 202,
        preset: 'trip' as const,
        name: 'Trip',
        targetPaise: 600000,
        savedPaise: 0,
        targetYearMonth: null,
        priority: 2,
      },
    ],
  };
  const dupRender = await render(<HomeScreen />, dupSeed);
  await press(dupRender.tree, 'goal-roadmap-row-0');
  expect(shown(dupRender.tree, 'roadmap-contrib-2026-11')).toBe(
    'Planned contribution: +₹3,000',
  );
  await press(dupRender.tree, 'roadmap-goal-chip-1');
  expect(shown(dupRender.tree, 'roadmap-contrib-2026-11')).toBe(
    'Planned contribution: +₹3,750',
  );

  // Zero-savings split explains no completion month is projected.
  const zeroSplit = {
    id: 'custom',
    buckets: [
      { name: 'Spend', kind: 'spend', bp: 10000 },
      { name: 'Save', kind: 'save', bp: 0 },
    ],
  };
  const zeroSeed = {
    ...arjunWithPlan(),
    goals: [
      {
        id: 101,
        preset: 'emergency_fund' as const,
        name: 'Emergency',
        targetPaise: 750000,
        savedPaise: 0,
        targetYearMonth: null,
        priority: 1,
      },
      {
        id: 102,
        preset: 'trip' as const,
        name: 'Trip',
        targetPaise: 500000,
        savedPaise: 0,
        targetYearMonth: null,
        priority: 2,
      },
    ],
    plans: [
      {
        rule: 'custom',
        splitJson: JSON.stringify(zeroSplit),
        reason: 'onboarding',
        effectiveFrom: '2026-11-15',
      },
    ],
  };
  const zeroRender = await render(<HomeScreen />, zeroSeed);
  await press(zeroRender.tree, 'goal-roadmap-open');
  expect(shown(zeroRender.tree, 'roadmap-no-savings')).toContain('₹0 a month');

  // Adjusted cycle income (₹38,000 -> ₹5,000 in Month 1, ₹6,750 thereafter) shows varying schedule assumption.
  const schedSeed = {
    ...arjunWithPlan(),
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-15',
        start: '2026-11-15',
        end: '2026-12-14',
        partial: false,
        actualIncomePaise: 3800000,
      },
    ],
  };
  const schedRender = await render(<HomeScreen />, schedSeed);
  await press(schedRender.tree, 'goal-roadmap-open');
  const schedText = text(schedRender.tree);
  expect(schedText).toContain(
    'Planned pool: ₹5,000 this month, then ₹6,750 a month.',
  );
  expect(schedText).toContain(
    'Month 1 uses your confirmed salary amount for this cycle.',
  );
  expect(shown(schedRender.tree, 'roadmap-contrib-2026-11')).toBe(
    'Planned contribution: +₹5,000',
  );
});
