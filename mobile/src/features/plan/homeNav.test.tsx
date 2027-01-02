import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PayPlanEngine, type EngineTransport } from '../../core/engine/engine';
import { type Speech } from '../../core/speech';
import { PayPlanStore } from '../../core/store/store';
import { PlanMath } from '../../domain/plan';
import { I18nProvider } from '../../i18n';
import recorded from '../../test/arjunEngine.json';
import { recordedEngineTransport } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { ThemeProvider } from '../../ui';
import { LockScreen } from '../lock/screens/LockScreen';
import { GoalsOverviewScreen } from './screens/GoalsOverviewScreen';
import { PlanProvider, type Rule } from './hooks/usePlan';
import { CalendarScreen } from './screens/CalendarScreen';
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

jest.setTimeout(30000);

type Renderer = ReactTestRenderer.ReactTestRenderer;
type SeedArg = NonNullable<Parameters<typeof fakeStoreTransport>[0]>;

const NOV_15 = new Date(2026, 10, 15);

const r75 = (
  recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as Rule[]
).find(r => r.id === 'r75')!;

const activeSpeech: Speech = {
  canListen: () => true,
  listen: async () => null,
  stopListening: () => {},
  speak: () => {},
  stopSpeaking: () => {},
};

function dailyFloor(amount: number, days: number) {
  return amount <= 0 ? 0 : Math.floor(amount / (days * 100)) * 100;
}

function splitRule(toPlan: number, rule: Rule) {
  const specs = rule.buckets ?? [];
  const buckets = specs.map(spec => ({
    name: spec.name,
    kind: spec.kind,
    amount: Math.floor((toPlan * spec.bp) / (10000 * 100)) * 100,
  }));
  const allocated = buckets.reduce((a, b) => a + b.amount, 0);
  const saveIdx = buckets.findIndex(b => b.kind === 'save');
  if (saveIdx >= 0) {
    buckets[saveIdx].amount += toPlan - allocated;
  }
  const spend = buckets
    .filter(b => b.kind === 'spend')
    .reduce((a, b) => a + b.amount, 0);
  const invest = buckets
    .filter(b => b.kind === 'invest')
    .reduce((a, b) => a + b.amount, 0);
  const save = buckets
    .filter(b => b.kind === 'save')
    .reduce((a, b) => a + b.amount, 0);
  return { buckets, totals: { spend, invest, save } };
}

function createTestEngine(failOnSpend = false) {
  const transport: EngineTransport = {
    contractVersion: () => 1,
    call: async (method, rawReq) => {
      const req = JSON.parse(rawReq);
      if (
        failOnSpend &&
        (method === 'spendStatus' || method === 'fundedCycleStatus')
      ) {
        return JSON.stringify({
          error: { code: 'fail', message: 'simulated failure' },
        });
      }
      if (method === 'standardRules') {
        return JSON.stringify({
          result: recorded.find(c => c.method === 'standardRules')!.response
            .result,
        });
      }
      if (method === 'recommend') {
        return JSON.stringify({ result: { rule: 'r75' } });
      }
      if (method === 'sum') {
        const total = (req.amounts as number[]).reduce((a, b) => a + b, 0);
        return JSON.stringify({ result: { total } });
      }
      if (method === 'percentOf') {
        const percent =
          req.whole <= 0 ? 0 : Math.floor((req.part * 100) / req.whole);
        return JSON.stringify({ result: { percent } });
      }
      if (method === 'periods') {
        const day = dailyFloor(req.amount, req.days);
        return JSON.stringify({
          result: { month: req.amount, week: day * 7, day },
        });
      }
      if (method === 'toPlan') {
        const income = req.income as number;
        const monthlyFixed = ((req.costs as { amount: number }[]) ?? []).reduce(
          (a, c) => a + c.amount,
          0,
        );
        return JSON.stringify({
          result: {
            monthlyFixed,
            toPlan: income - monthlyFixed,
            emergencyFund: monthlyFixed * 3,
          },
        });
      }
      if (method === 'plannableIncome') {
        const income = (req.incomes as { amount: number }[]).reduce(
          (a, i) => a + i.amount,
          0,
        );
        return JSON.stringify({ result: { income } });
      }
      if (method === 'ruleSummary') {
        const { buckets, totals } = splitRule(req.toPlan, req.rule);
        const goalsPerMonth = totals.invest + totals.save;
        const day = dailyFloor(totals.spend, req.daysInCycle ?? 30);
        const goals = (
          (req.goals as { name: string; target: number; saved: number }[]) ?? []
        ).map(g => ({
          name: g.name,
          readyBy: g.saved >= g.target ? '' : '2027-06',
          alreadyReached: g.saved >= g.target,
          reachable: true,
        }));
        return JSON.stringify({
          result: {
            buckets,
            totals,
            spend: { month: totals.spend, week: day * 7, day },
            setAside: {
              month: goalsPerMonth,
              week: dailyFloor(goalsPerMonth, req.daysInCycle ?? 30) * 7,
              day: dailyFloor(goalsPerMonth, req.daysInCycle ?? 30),
            },
            goalsPerMonth,
            goals,
          },
        });
      }
      if (method === 'spendStatus') {
        const spent = (req.spends as number[]).reduce((a, b) => a + b, 0);
        const spendLeft = req.budget - spent;
        const daily = dailyFloor(spendLeft, req.daysLeft);
        return JSON.stringify({ result: { spent, spendLeft, daily } });
      }
      if (method === 'fundedCycleStatus') {
        const spentTotal = req.preSnapshotSpend + req.postSnapshotSpend;
        const budgetLeft = req.spendBudget - spentTotal;
        const effectiveSpendLeft = Math.max(0, budgetLeft);
        const daily = dailyFloor(effectiveSpendLeft, req.daysLeft);
        return JSON.stringify({
          result: {
            mode: 'estimated',
            binding: budgetLeft < 0 ? 'overspent' : 'budget',
            spentTotal,
            budgetLeft,
            effectiveSpendLeft,
            daily,
            overspentBy: budgetLeft < 0 ? -budgetLeft : 0,
            adjustedFunds: 0,
            totalDeductions: 0,
            fundedCapacity: 0,
            extraCashCushion: 0,
            remainingGoalCommitment: req.plannedGoalPool,
            affordableGoalCommitment: req.plannedGoalPool,
          },
        });
      }
      if (method === 'checkGoalDate') {
        return JSON.stringify({
          result: {
            outcome: 'on_track',
            monthsLeft: 7,
            neededPerMonth: 675_000,
            currentPerMonth: 675_000,
            readyByNow: {
              name: req.goals[req.goalIndex].name,
              readyBy: '2027-06',
              alreadyReached: false,
              reachable: true,
            },
          },
        });
      }
      if (method === 'simulateGoals') {
        return JSON.stringify({
          result: {
            goals: (req.goals as { name: string }[]).map(g => ({
              name: g.name,
              readyBy: '2027-06',
              alreadyReached: false,
              reachable: true,
            })),
          },
        });
      }
      return recordedEngineTransport.call(method, rawReq);
    },
  };
  return new PayPlanEngine(transport);
}

const ALL_NODES = (tree: Renderer) => JSON.stringify(tree.toJSON());

const shown = (tree: Renderer, id: string) =>
  tree.root
    .findAll(
      n =>
        typeof n.type === 'string' &&
        n.props.testID === id &&
        n.props.children !== undefined,
    )
    .map(n =>
      Array.isArray(n.props.children)
        ? n.props.children.join('')
        : String(n.props.children),
    )
    .join('');

const has = (tree: Renderer, id: string) =>
  tree.root.findAll(n => n.props.testID === id).length > 0;

async function press(tree: Renderer, id: string) {
  await act(async () => {
    tree.root
      .findAll(
        n => n.props.testID === id && typeof n.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
}

function baseSeed(extra?: Partial<SeedArg>): SeedArg {
  return {
    ...ARJUN,
    plans: [
      {
        rule: 'r75',
        splitJson: JSON.stringify(r75),
        reason: 'onboarding',
        effectiveFrom: '2026-11-01',
      },
    ],
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-01',
        start: '2026-11-01',
        end: '2026-11-30',
        partial: false,
      },
    ],
    ...extra,
  };
}

async function renderInHome(
  ui: React.ReactElement,
  seed: SeedArg,
  language: 'en' | 'ml' = 'en',
  failOnFunded = false,
  mode: 'system' | 'light' | 'dark' = 'light',
) {
  const fake = fakeStoreTransport(structuredClone(seed));
  const store = new PayPlanStore(fake.transport);
  const math = new PlanMath(createTestEngine(failOnFunded));
  let tree!: Renderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider mode={mode}>
        <I18nProvider language={language}>
          <PlanProvider store={store} math={math} today={NOV_15}>
            {ui}
          </PlanProvider>
        </I18nProvider>
      </ThemeProvider>,
    );
  });
  return { tree, fake, store };
}

test('Home hides disabled shortcuts and keeps bills and the announcement action', async () => {
  const dismiss = jest.fn();
  const { tree } = await renderInHome(
    <HomeScreen
      onCalendar={jest.fn()}
      onStreak={jest.fn()}
      onBills={jest.fn()}
      updates={{
        calendar: false,
        streak: false,
        notice: 'Maintenance',
        dismiss,
      }}
    />,
    baseSeed(),
  );
  expect(ALL_NODES(tree)).toContain('Maintenance');
  expect(tree.root.findAllByProps({ testID: 'home-open-streak' })).toHaveLength(
    0,
  );
  expect(
    tree.root.findAllByProps({ testID: 'home-open-calendar' }),
  ).toHaveLength(0);
  expect(tree.root.findByProps({ testID: 'home-open-bills' })).toBeTruthy();
  await act(async () => {
    tree.root.findByProps({ testID: 'dismiss-announcement' }).props.onPress();
  });
  expect(dismiss).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});

test('Home surfaces daily hero, voice + add spend, goals, next bill/payday note, receipt link, profile & dark mode cleanly', async () => {
  const onSettings = jest.fn();
  const onAsk = jest.fn();
  const onScanPay = jest.fn();
  const onReceipts = jest.fn();
  const onInsights = jest.fn();
  const onMore = jest.fn();

  const seed = baseSeed({
    spends: [
      {
        id: 1,
        amountPaise: 25_000,
        bucketName: 'Spend',
        bucketKind: 'spend',
        category: 'food',
        note: 'Lunch',
        spentOn: '2026-11-15',
        source: 'manual',
      },
    ],
  });

  const { tree } = await renderInHome(
    <HomeScreen
      onSettings={onSettings}
      onAsk={onAsk}
      onScanPay={onScanPay}
      onReceipts={onReceipts}
      onInsights={onInsights}
      onMore={onMore}
      speech={activeSpeech}
    />,
    seed,
    'en',
    false,
    'dark',
  );

  // Dark theme tokens applied to rendered surfaces
  const renderedJson = ALL_NODES(tree);
  expect(renderedJson).toContain('#0F1512');
  expect(renderedJson).toContain('#171F1B');

  // Hero + qualification + quick actions + voice + next bill preview + logging streak + secondary tools
  expect(has(tree, 'home-daily')).toBe(true);
  expect(has(tree, 'home-mode-label')).toBe(true);
  expect(has(tree, 'add-spend')).toBe(true);
  expect(has(tree, 'add-by-voice')).toBe(true);
  expect(has(tree, 'home-next-event')).toBe(true);
  expect(has(tree, 'logging-streak')).toBe(true);
  expect(has(tree, 'attach-receipt-1')).toBe(true);
  expect(has(tree, 'adjust-salary')).toBe(true);
  expect(has(tree, 'open-insights')).toBe(true);
  expect(has(tree, 'open-receipts')).toBe(true);
  expect(has(tree, 'open-scan-pay')).toBe(true);
  expect(has(tree, 'open-profile')).toBe(true);
  expect(has(tree, 'header-more')).toBe(true);
  expect(has(tree, 'open-settings')).toBe(true);

  // Footer accessibility & active selection
  const homeTab = tree.root.findByProps({ testID: 'home-top' });
  expect(homeTab.props.accessibilityRole).toBe('tab');
  expect(homeTab.props.accessibilityState).toEqual({ selected: true });
  const planTab = tree.root.findByProps({ testID: 'home-plan' });
  expect(planTab.props.accessibilityState).toEqual({ selected: false });

  // Quick navigation & receipt hand-off
  await press(tree, 'open-scan-pay');
  expect(onScanPay).toHaveBeenCalled();
  await press(tree, 'open-ask');
  expect(onAsk).toHaveBeenCalled();
  await press(tree, 'attach-receipt-1');
  expect(onReceipts).toHaveBeenCalledWith(
    expect.objectContaining({ spendId: 1, prefillAmountPaise: 25_000 }),
  );
  await press(tree, 'open-insights');
  expect(onInsights).toHaveBeenCalled();
  await press(tree, 'header-more');
  expect(onMore).toHaveBeenCalled();
  await press(tree, 'open-settings');
  expect(onSettings).toHaveBeenCalled();

  // Opening Bills calendar sheet distinguishes due date from payment confirmation
  await press(tree, 'open-calendar');
  expect(shown(tree, 'calendar-due-note')).toContain('Scheduled due dates');
});

test('Home handles engine/load failure safely with Settings access and Retry (no stale figures)', async () => {
  const onSettings = jest.fn();
  const { tree } = await renderInHome(
    <HomeScreen onSettings={onSettings} />,
    baseSeed(),
    'en',
    true,
  );
  expect(has(tree, 'home-daily')).toBe(false);
  expect(has(tree, 'home-retry')).toBe(true);
  expect(has(tree, 'open-settings')).toBe(true);
  await press(tree, 'open-settings');
  expect(onSettings).toHaveBeenCalled();
});

test('Home zero-goals fallback, overspend state, Malayalam locale, CalendarScreen & AppLock hold consistently', async () => {
  const onEditGoal = jest.fn();
  const seed = baseSeed({
    goals: [],
    spends: [
      {
        id: 2,
        amountPaise: 2_200_000,
        bucketName: 'Spend',
        bucketKind: 'spend',
        category: 'bills',
        note: 'Repair',
        spentOn: '2026-11-15',
        source: 'manual',
      },
    ],
  });

  const { tree } = await renderInHome(
    <HomeScreen onEditGoal={onEditGoal} />,
    seed,
    'ml',
  );
  expect(has(tree, 'home-overspent-banner')).toBe(true);
  expect(shown(tree, 'home-daily')).toBe('₹0');
  await press(tree, 'home-goals');
  expect(onEditGoal).toHaveBeenCalled();

  // Goals overview with 0 goals renders clean empty card + edit action
  const goBack = jest.fn();
  const emptyGoals = await renderInHome(
    <GoalsOverviewScreen
      onOpenGoal={() => {}}
      onCheckDate={() => {}}
      onAddGoal={onEditGoal}
      onBack={goBack}
    />,
    seed,
    'ml',
  );
  expect(has(emptyGoals.tree, 'goals-edit')).toBe(true);
  await press(emptyGoals.tree, 'mint-back');
  expect(goBack).toHaveBeenCalled();

  // Calendar screen explicitly qualifies due dates
  const cal = await renderInHome(
    <CalendarScreen onBills={() => {}} onBack={goBack} />,
    baseSeed(),
    'en',
  );
  expect(shown(cal.tree, 'calendar-due-status-note')).toContain(
    'Scheduled due dates',
  );

  // Lock screen exposes no daily budget / financial figures
  let lockTree!: Renderer;
  await act(async () => {
    lockTree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <LockScreen onUnlock={() => {}} />
      </I18nProvider>,
    );
  });
  expect(ALL_NODES(lockTree)).not.toContain('₹');
});
