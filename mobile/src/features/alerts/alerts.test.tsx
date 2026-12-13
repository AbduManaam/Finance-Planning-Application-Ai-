import React from 'react';
import { AppState } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { I18nProvider } from '../../i18n';
import { AlertsScreen, clock } from './screens/AlertsScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

/** The phone side, in memory: what PayPlanAlertsModule saves. */
const mockPhone = {
  state: null as string | null,
  allowed: true,
  asked: 0,
  settingsOpened: 0,
};

jest.mock('../../core/specs/NativePayPlanAlerts', () => ({
  __esModule: true,
  default: {
    read: async () => mockPhone.state,
    write: async (json: string) => {
      mockPhone.state = json;
    },
    schedule: async () => {},
    show: async () => {},
    allowed: () => mockPhone.allowed,
    openSettings: () => {
      mockPhone.settingsOpened += 1;
    },
  },
}));

type Renderer = ReactTestRenderer.ReactTestRenderer;

const mounted: Renderer[] = [];
afterEach(() => {
  act(() => mounted.splice(0).forEach(r => r.unmount()));
});

async function render(onChanged = () => {}, language: 'en' | 'ml' = 'en') {
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language={language}>
        <AlertsScreen onBack={() => {}} onChanged={onChanged} />
      </I18nProvider>,
    );
  });
  mounted.push(tree!);
  return tree!;
}

async function press(tree: Renderer, id: string) {
  const target = tree.root.findAll(
    n => n.props.testID === id && typeof n.props.onPress === 'function',
  )[0];
  if (!target) {
    throw new Error(`nothing to press: ${id}`);
  }
  await act(async () => {
    await target.props.onPress();
  });
}

const checked = (tree: Renderer, id: string) =>
  tree.root.findAll(
    n => n.props.testID === id && n.props.accessibilityState !== undefined,
  )[0].props.accessibilityState.checked;

const textOf = (tree: Renderer, id: string) =>
  [
    tree.root.findAll(n => n.props.testID === id && n.props.children)[0].props
      .children,
  ]
    .flat()
    .join('');

const saved = () => JSON.parse(mockPhone.state ?? '{}');

beforeEach(() => {
  mockPhone.state = null;
  mockPhone.allowed = true;
  mockPhone.asked = 0;
  mockPhone.settingsOpened = 0;
});

test('clock shows 12-hour times', () => {
  expect(clock(0, 'AM', 'PM')).toBe('12:00 AM');
  expect(clock(7 * 60, 'AM', 'PM')).toBe('7:00 AM');
  expect(clock(22 * 60 + 30, 'AM', 'PM')).toBe('10:30 PM');
  expect(clock(12 * 60, 'AM', 'PM')).toBe('12:00 PM');
});

test('every alert starts on, with quiet hours 10 PM to 7 AM', async () => {
  const tree = await render();
  for (const id of ['limits', 'salary', 'bills', 'weekly', 'quiet']) {
    expect(checked(tree, `alert-${id}`)).toBe(true);
  }
  expect(textOf(tree, 'quiet-from-value')).toBe('10:00 PM');
  expect(textOf(tree, 'quiet-to-value')).toBe('7:00 AM');
});

test('FR-44: turning an alert off saves it and plans the alerts again', async () => {
  const onChanged = jest.fn();
  const tree = await render(onChanged);
  await press(tree, 'alert-weekly');
  expect(checked(tree, 'alert-weekly')).toBe(false);
  expect(saved().settings.weekly).toBe(false);
  expect(saved().settings.limits).toBe(true);
  expect(onChanged).toHaveBeenCalledTimes(1);
});

test('quiet hours move by half an hour and wrap round midnight', async () => {
  const tree = await render();
  await press(tree, 'quiet-from-later');
  expect(textOf(tree, 'quiet-from-value')).toBe('10:30 PM');
  for (let i = 0; i < 15; i++) {
    await press(tree, 'quiet-to-earlier');
  }
  expect(textOf(tree, 'quiet-to-value')).toBe('11:30 PM');
  expect(saved().settings.quietFrom).toBe(22 * 60 + 30);
  expect(saved().settings.quietTo).toBe(23 * 60 + 30);
});

test('turning quiet hours off hides the times', async () => {
  const tree = await render();
  await press(tree, 'alert-quiet');
  expect(tree.root.findAll(n => n.props.testID === 'quiet-from-value')).toEqual(
    [],
  );
});

test('a saved choice is shown again, keeping what the alerts remembered', async () => {
  mockPhone.state = JSON.stringify({
    settings: { bills: false },
    memory: { sent: ['limit:2026-12-07:80'], deferred: null, asked: true },
  });
  const tree = await render();
  expect(checked(tree, 'alert-bills')).toBe(false);
  await press(tree, 'alert-salary');
  expect(saved().memory.sent).toEqual(['limit:2026-12-07:80']);
  expect(saved().settings.bills).toBe(false);
  expect(saved().settings.salary).toBe(false);
});

test('with notifications off, the screen says so and opens the phone settings, then replans when allowed', async () => {
  mockPhone.allowed = false;
  let listener: ((state: string) => void) | null = null;
  const origAddListener = AppState.addEventListener;
  AppState.addEventListener = ((_ev: any, fn: any) => {
    listener = fn;
    return { remove: jest.fn() };
  }) as typeof AppState.addEventListener;
  try {
    const onChanged = jest.fn();
    const tree = await render(onChanged);
    // Android below 13 has no prompt: the phone's own settings open instead.
    await press(tree, 'alerts-allow');
    expect(mockPhone.settingsOpened).toBe(1);
    expect(onChanged).not.toHaveBeenCalled();

    mockPhone.allowed = true;
    await act(async () => {
      listener?.('active');
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
  } finally {
    AppState.addEventListener = origAddListener;
  }
});

test('Malayalam strings are used', async () => {
  const tree = await render(() => {}, 'ml');
  const all = tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => [n.props.children].flat().join(''))
    .join('\n');
  expect(all).toContain('നിശബ്ദ സമയം');
});
