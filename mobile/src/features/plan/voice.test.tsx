import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import {
  SpeechError,
  type Speech,
  type VoiceLanguageChoice,
} from '../../core/speech';
import { PayPlanStore } from '../../core/store/store';
import { PlanMath } from '../../domain/plan';
import recorded from '../../test/arjunEngine.json';
import { recordedEngine } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { ThemeProvider } from '../../ui';
import { I18nProvider } from '../../i18n';
import { PlanProvider, type Rule } from './hooks/usePlan';
import { useSpeechCapture } from './hooks/useSpeechCapture';
import { AddExpenseScreen } from './screens/AddExpenseScreen';
import { ExpenseConfirmScreen } from './screens/ExpenseConfirmScreen';
import { VoiceEntryScreen } from './screens/VoiceEntryScreen';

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

jest.setTimeout(30000);

function Harness({
  speech,
  onCapture,
}: {
  speech: Speech;
  onCapture: (cap: ReturnType<typeof useSpeechCapture>) => void;
}) {
  const cap = useSpeechCapture(speech);
  onCapture(cap);
  return null;
}

describe('useSpeechCapture lifecycle and fallback', () => {
  it('prevents overlapping listens, ignores stale partial results after cancel, and cleans up on unmount', async () => {
    let resolveListen: ((v: string | null) => void) | null = null;
    let partialCb: ((t: string) => void) | null = null;
    const cancelListening = jest.fn(() => {
      resolveListen?.(null);
      resolveListen = null;
    });
    const speech: Speech = {
      canListen: () => true,
      listen: jest.fn(
        () =>
          new Promise<string | null>(res => {
            resolveListen = res;
          }),
      ),
      stopListening: jest.fn(),
      cancelListening,
      onPartial: jest.fn(cb => {
        partialCb = cb;
        return () => {
          partialCb = null;
        };
      }),
      speak: jest.fn(),
      stopSpeaking: jest.fn(),
    };

    let current!: ReturnType<typeof useSpeechCapture>;
    let tree!: Renderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <Harness speech={speech} onCapture={c => (current = c)} />,
      );
    });

    let p1!: Promise<string | null>;
    let p2!: Promise<string | null>;
    await act(async () => {
      p1 = current.capture('auto-en');
      p2 = current.capture('auto-en');
    });
    // Overlapping capture is ignored cleanly.
    expect(speech.listen).toHaveBeenCalledTimes(1);
    await expect(p2).resolves.toBeNull();

    await act(async () => {
      partialCb?.('tea 20');
    });
    expect(current.partial).toBe('tea 20');

    // Unmounting while active releases native recognizer and ignores stale results.
    await act(async () => {
      tree.unmount();
    });
    expect(cancelListening).toHaveBeenCalledTimes(1);
    await expect(p1).resolves.toBeNull();
  });

  it('switches voice language mid-session cleanly without false errors', async () => {
    const resolvers: Array<(v: string | null) => void> = [];
    let storedLang: VoiceLanguageChoice = 'auto';
    const speech: Speech = {
      canListen: () => true,
      listen: jest.fn(
        () =>
          new Promise<string | null>(res => {
            resolvers.push(res);
          }),
      ),
      stopListening: jest.fn(),
      cancelListening: jest.fn(() => {
        resolvers.shift()?.(null);
      }),
      getVoiceLanguage: () => storedLang,
      setVoiceLanguage: jest.fn((next: VoiceLanguageChoice) => {
        storedLang = next;
      }),
      onPartial: jest.fn(() => () => {}),
      speak: jest.fn(),
      stopSpeaking: jest.fn(),
    };

    let current!: ReturnType<typeof useSpeechCapture>;
    await act(async () => {
      ReactTestRenderer.create(
        <Harness speech={speech} onCapture={c => (current = c)} />,
      );
    });

    let pending!: Promise<string | null>;
    await act(async () => {
      pending = current.capture('auto-en');
    });
    expect(speech.listen).toHaveBeenLastCalledWith('auto-en');

    await act(async () => {
      current.switchVoiceLanguage('hi');
    });
    expect(speech.setVoiceLanguage).toHaveBeenCalledWith('hi');
    expect(current.voiceLanguage).toBe('hi');

    await act(async () => {
      resolvers.shift()?.('चाय 30 रुपये');
    });
    await expect(pending).resolves.toBe('चाय 30 रुपये');
    expect(speech.listen).toHaveBeenLastCalledWith('hi');
    expect(current.problem).toBeNull();
  });

  it('surfaces permission_denied, timeout no_speech, and unavailable without inventing errors', async () => {
    const speech: Speech = {
      canListen: () => true,
      listen: jest
        .fn()
        .mockRejectedValueOnce(new SpeechError('permission_denied'))
        .mockResolvedValueOnce('   ')
        .mockRejectedValueOnce(new SpeechError('unavailable')),
      stopListening: jest.fn(),
      cancelListening: jest.fn(),
      speak: jest.fn(),
      stopSpeaking: jest.fn(),
    };
    let current!: ReturnType<typeof useSpeechCapture>;
    await act(async () => {
      ReactTestRenderer.create(
        <Harness speech={speech} onCapture={c => (current = c)} />,
      );
    });

    await act(async () => {
      await expect(current.capture('auto-ml')).resolves.toBeNull();
    });
    expect(current.problem).toBe('permission_denied');

    await act(async () => {
      await expect(current.capture('auto-ml')).resolves.toBeNull();
    });
    expect(current.problem).toBe('no_speech');

    await act(async () => {
      await expect(current.capture('auto-ml')).resolves.toBeNull();
    });
    expect(current.problem).toBe('unavailable');
  });
});

describe('VoiceEntryScreen, AddExpenseScreen, and ExpenseConfirmScreen ambiguity safety', () => {
  const r75 = (
    recorded.find(c => c.method === 'standardRules')!.response
      .result as unknown as Rule[]
  ).find(r => r.id === 'r75')!;

  const wrap = (ui: React.ReactElement) => {
    const fake = fakeStoreTransport({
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
    });
    const store = new PayPlanStore(fake.transport);
    return (
      <ThemeProvider mode="light">
        <I18nProvider language="en">
          <PlanProvider
            store={store}
            math={new PlanMath(recordedEngine())}
            today={new Date(2026, 11, 10)}
          >
            {ui}
          </PlanProvider>
        </I18nProvider>
      </ThemeProvider>
    );
  };

  it('does not invent amount or payment method when speech is ambiguous', async () => {
    const speech: Speech = {
      canListen: () => true,
      listen: jest.fn().mockResolvedValueOnce('ചായ വാങ്ങി'),
      stopListening: jest.fn(),
      cancelListening: jest.fn(),
      speak: jest.fn(),
      stopSpeaking: jest.fn(),
    };
    const onParsed = jest.fn();
    const onEditDraft = jest.fn();
    const onManual = jest.fn();

    let tree!: Renderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        wrap(
          <VoiceEntryScreen
            speech={speech}
            onParsed={onParsed}
            onEditDraft={onEditDraft}
            onManual={onManual}
          />,
        ),
      );
    });

    await act(async () => {
      tree.root.findByProps({ testID: 'voice-speak' }).props.onPress();
    });
    await act(async () => {
      tree.root.findByProps({ testID: 'voice-review' }).props.onPress();
    });

    expect(onParsed).not.toHaveBeenCalled();
    expect(onEditDraft).toHaveBeenCalledWith({
      amountPaise: null,
      note: 'ചായ',
      category: 'food',
      bucket: null,
      paymentMethod: null,
    });
  });

  it('passes parsed amount, note, and UPI method for review without auto-saving', async () => {
    const speech: Speech = {
      canListen: () => true,
      listen: jest
        .fn()
        .mockResolvedValueOnce('പെട്രോൾ അടിച്ചു 500 രൂപ ഗൂഗിൾ പേ വഴി'),
      stopListening: jest.fn(),
      cancelListening: jest.fn(),
      speak: jest.fn(),
      stopSpeaking: jest.fn(),
    };
    const onParsed = jest.fn();

    let tree!: Renderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        wrap(
          <VoiceEntryScreen
            speech={speech}
            onParsed={onParsed}
            onManual={jest.fn()}
          />,
        ),
      );
    });

    await act(async () => {
      tree.root.findByProps({ testID: 'voice-speak' }).props.onPress();
    });
    await act(async () => {
      tree.root.findByProps({ testID: 'voice-review' }).props.onPress();
    });

    expect(onParsed).toHaveBeenCalledTimes(1);
    expect(onParsed.mock.calls[0][0]).toMatchObject({
      amount: 50000,
      category: 'travel',
      note: 'പെട്രോൾ',
      paymentMethod: 'upi',
    });
  });

  it('AddExpenseScreen keeps empty amount and unset paymentMethod when omitted', async () => {
    const onReview = jest.fn();
    let tree!: Renderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        wrap(
          <AddExpenseScreen
            initialAmountPaise={null}
            initialNote="ചായ"
            initialCategory="food"
            initialMethod={null}
            onReview={onReview}
            onVoice={jest.fn()}
          />,
        ),
      );
    });

    const amountInput = tree.root.findByProps({ testID: 'add-exp-amount' });
    expect(amountInput.props.value).toBe('');
    await act(async () => {
      tree.root.findByProps({ testID: 'add-exp-review' }).props.onPress();
    });
    expect(onReview).not.toHaveBeenCalled();

    let confirmTree!: Renderer;
    await act(async () => {
      confirmTree = ReactTestRenderer.create(
        wrap(
          <ExpenseConfirmScreen
            spend={{
              amount: 2000,
              bucket: { name: 'Spend', kind: 'spend' },
              category: 'food',
              note: 'ചായ',
              paymentMethod: null,
            }}
            preview={null}
            onSaved={jest.fn()}
            onEdit={jest.fn()}
          />,
        ),
      );
    });
    const textContent = JSON.stringify(confirmTree.toJSON());
    expect(textContent).toContain('Not set');
    expect(textContent).not.toContain('"UPI"');
  });

  it('routes conflicting payment and amount speech to manual clarification without inventing defaults', async () => {
    const speech: Speech = {
      canListen: () => true,
      listen: jest
        .fn()
        .mockResolvedValueOnce('paid 100 cash and 50 UPI for tea'),
      stopListening: jest.fn(),
      cancelListening: jest.fn(),
      speak: jest.fn(),
      stopSpeaking: jest.fn(),
    };
    const onParsed = jest.fn();
    const onEditDraft = jest.fn();

    let tree!: Renderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        wrap(
          <VoiceEntryScreen
            speech={speech}
            onParsed={onParsed}
            onEditDraft={onEditDraft}
            onManual={jest.fn()}
          />,
        ),
      );
    });

    await act(async () => {
      tree.root.findByProps({ testID: 'voice-speak' }).props.onPress();
    });
    await act(async () => {
      tree.root.findByProps({ testID: 'voice-review' }).props.onPress();
    });

    expect(onParsed).not.toHaveBeenCalled();
    expect(onEditDraft).toHaveBeenCalledWith({
      amountPaise: null,
      note: 'tea',
      category: 'food',
      bucket: null,
      paymentMethod: null,
    });
  });
});
