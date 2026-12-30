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
import { useHome } from './hooks/useHome';
import { PlanProvider } from './hooks/usePlan';
import { AddExpenseScreen } from './screens/AddExpenseScreen';
import { AskScreen } from './screens/AskScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PlanReadyScreen } from './screens/PlanReadyScreen';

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

/** Test-only Go-equivalent transport supporting Funded mode and arbitrary daysLeft alongside recordedEngine. */
function testEngine(): PayPlanEngine {
  const transport: EngineTransport = {
    contractVersion: () => 1,
    call: async (method, rawReq) => {
      const req = JSON.parse(rawReq);
      if (method === 'sum') {
        const total = (req.amounts as number[]).reduce((a, b) => a + b, 0);
        return JSON.stringify({ result: { total } });
      }
      if (method === 'spendStatus') {
        const spent = (req.spends as number[]).reduce((a, b) => a + b, 0);
        const spendLeft = req.budget - spent;
        const daily =
          spendLeft <= 0
            ? 0
            : Math.floor(spendLeft / (req.daysLeft * 100)) * 100;
        return JSON.stringify({ result: { spent, spendLeft, daily } });
      }
      if (method === 'afford') {
        const spendLeftAfter = req.spendLeft - req.price;
        const clamped = Math.max(0, spendLeftAfter);
        const dailyBefore =
          req.spendLeft <= 0
            ? 0
            : Math.floor(req.spendLeft / (req.daysLeft * 100)) * 100;
        const dailyAfter =
          clamped === 0 ? 0 : Math.floor(clamped / (req.daysLeft * 100)) * 100;
        const verdict =
          spendLeftAfter < 0
            ? 'not_now'
            : dailyAfter < (req.floor ?? 20_000)
            ? 'tight'
            : 'ok';
        return JSON.stringify({
          result: {
            verdict,
            spendLeftAfter,
            dailyBefore,
            dailyAfter,
          },
        });
      }
      if (method === 'fundedCycleStatus') {
        const spentTotal = req.preSnapshotSpend + req.postSnapshotSpend;
        const budgetLeft = req.spendBudget - spentTotal;
        const clampedBudgetLeft = Math.max(0, budgetLeft);
        const overspentBy = budgetLeft < 0 ? -budgetLeft : 0;
        const remainingGoal = Math.max(
          0,
          req.plannedGoalPool - Math.max(0, req.cycleNetSaved),
        );
        if (req.reportedBalance === undefined || req.reportedBalance === null) {
          const daily =
            Math.floor(clampedBudgetLeft / (req.daysLeft * 100)) * 100;
          return JSON.stringify({
            result: {
              mode: 'estimated',
              binding: budgetLeft < 0 ? 'overspent' : 'budget',
              spentTotal,
              budgetLeft,
              effectiveSpendLeft: clampedBudgetLeft,
              daily,
              overspentBy,
              adjustedFunds: 0,
              totalDeductions: 0,
              fundedCapacity: 0,
              extraCashCushion: 0,
              remainingGoalCommitment: remainingGoal,
              affordableGoalCommitment: remainingGoal,
            },
          });
        }
        const adjustedFunds =
          req.reportedBalance +
          req.postIncome +
          req.postRefunds +
          req.postGoalReturnedToScope -
          req.postLiquidOutflows -
          req.postCreditCardLiabilities;
        const nonGoalDeductions =
          req.unpaidBillsRemaining +
          req.periodicReservesInScope +
          req.protectedSavedInScope;
        const goalDeduction = req.cycleGoalIncludedInFunds ? remainingGoal : 0;
        const totalDeductions = nonGoalDeductions + goalDeduction;
        const availableBeforeGoals = Math.max(
          0,
          adjustedFunds - nonGoalDeductions,
        );
        const affordableGoalCommitment = req.cycleGoalIncludedInFunds
          ? Math.min(remainingGoal, availableBeforeGoals)
          : req.incomeReceived
          ? remainingGoal
          : 0;
        const fundedCapacity = Math.max(0, adjustedFunds - totalDeductions);
        const effectiveSpendLeft = Math.min(clampedBudgetLeft, fundedCapacity);
        const extraCashCushion = Math.max(
          0,
          fundedCapacity - clampedBudgetLeft,
        );
        const daily =
          Math.floor(effectiveSpendLeft / (req.daysLeft * 100)) * 100;
        let binding = 'budget';
        if (budgetLeft < 0) binding = 'overspent';
        else if (fundedCapacity === clampedBudgetLeft) binding = 'equal';
        else if (fundedCapacity < clampedBudgetLeft) binding = 'funded';
        return JSON.stringify({
          result: {
            mode: 'funded',
            binding,
            spentTotal,
            budgetLeft,
            effectiveSpendLeft,
            daily,
            overspentBy,
            adjustedFunds,
            totalDeductions,
            fundedCapacity,
            extraCashCushion,
            remainingGoalCommitment: remainingGoal,
            affordableGoalCommitment,
          },
        });
      }
      return recordedEngineTransport.call(method, rawReq);
    },
  };
  return new PayPlanEngine(transport);
}

const NOV_15 = new Date(2026, 10, 15); // matches arjunEngine.json; 17 days left until 2026-12-01

const quietSpeech: Speech = {
  canListen: () => false,
  listen: async () => null,
  stopListening: () => {},
  speak: () => {},
  stopSpeaking: () => {},
};

type SeedArg = Parameters<typeof fakeStoreTransport>[0];

function arjunCycleSeed(over: Partial<SeedArg> = {}): SeedArg {
  const rules = recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as { id: string }[];
  const r75 = rules.find(r => r.id === 'r75')!;
  return {
    ...ARJUN,
    incomes: ARJUN.incomes.map(i => ({ ...i, payDay: 2 })),
    plans: [
      {
        rule: 'r75',
        splitJson: JSON.stringify(r75),
        reason: 'onboarding',
        effectiveFrom: '2026-11-02',
      },
    ],
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-02',
        start: '2026-11-02',
        end: '2026-12-01',
        partial: false,
      },
    ],
    ...over,
  };
}

async function snapshotsOf(
  fake: ReturnType<typeof fakeStoreTransport>,
): Promise<unknown[]> {
  return JSON.parse(await fake.transport.call('cycle.snapshots', '{}')).result;
}

async function renderWithSeed(
  ui: React.ReactElement,
  seed = arjunCycleSeed(),
  today: Date = NOV_15,
) {
  const fake = fakeStoreTransport(structuredClone(seed));
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <PlanProvider
          store={new PayPlanStore(fake.transport)}
          math={new PlanMath(testEngine())}
          today={today}
        >
          {ui}
        </PlanProvider>
      </I18nProvider>,
    );
  });
  return { tree: tree!, fake };
}

async function press(tree: Renderer, id: string) {
  await act(async () => {
    await tree.root
      .findAll(
        n => n.props.testID === id && typeof n.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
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
    )[0];

const text = (tree: Renderer) => JSON.stringify(tree.toJSON());

test('PlanReadyScreen offers optional available-money check without blocking skip (Task 06)', async () => {
  const { tree, fake } = await renderWithSeed(
    <PlanReadyScreen
      chosen={{
        name: '75·15·10',
        spend: { month: 2_025_000, week: 472_500, day: 67_500 },
        goals: [],
      }}
      onHome={() => {}}
    />,
  );
  expect(
    tree.root.findAll(n => n.props.testID === 'plan-ready-avail-btn'),
  ).not.toHaveLength(0);
  await press(tree, 'plan-ready-avail-btn');
  await press(tree, 'avail-skip');
  expect(await snapshotsOf(fake)).toHaveLength(0);
});

test('Home flow: Estimated -> Funded ₹15k/₹2.5k/₹5k (₹441/day) -> Mark bill paid -> Confirmed ₹0 -> Switch back to Estimated', async () => {
  const { tree, fake } = await renderWithSeed(<HomeScreen />);

  // Initial Estimated mode (₹20,250 / 17 = ₹1,191/day)
  expect(shown(tree, 'home-mode-label')).toContain('Estimated');
  expect(shown(tree, 'home-daily')).toBe('₹1,191');

  // Open Update available money and fill approved Task 05 example:
  // ₹15,000 balance, ₹2,500 unpaid bills, ₹5,000 included goal saving
  await press(tree, 'update-available-money');
  await type(tree, 'avail-balance-input', '15000');
  await type(tree, 'avail-unpaid-input', '2500');
  await press(tree, 'avail-goal-included');
  await type(tree, 'avail-goal-amount-input', '5000');

  expect(shown(tree, 'avail-preview-funded')).toContain('₹441/day');
  expect(shown(tree, 'avail-preview-funded')).toContain('₹7,500');

  await press(tree, 'avail-apply');
  expect(await snapshotsOf(fake)).toHaveLength(1);
  expect(shown(tree, 'home-daily')).toBe('₹441');
  expect(shown(tree, 'home-left')).toBe('₹7,500 left of ₹20,250 to spend');
  expect(shown(tree, 'home-mode-label')).toContain('15,000');

  // Reopen and confirm ₹0 available -> safe to spend becomes ₹0 (never blank or Estimated fallback)
  await press(tree, 'update-available-money');
  await type(tree, 'avail-balance-input', '0');
  await type(tree, 'avail-unpaid-input', '0');
  await type(tree, 'avail-goal-amount-input', '0');
  await press(tree, 'avail-apply');
  expect(shown(tree, 'home-daily')).toBe('₹0');
  expect(shown(tree, 'home-left')).toBe('₹0 left of ₹20,250 to spend');

  // Clear snapshot -> returns cleanly to Estimated mode
  await press(tree, 'update-available-money');
  await press(tree, 'avail-clear');
  expect(shown(tree, 'home-mode-label')).toContain('Estimated');
  expect(shown(tree, 'home-daily')).toBe('₹1,191');
});

test('Ask and AddExpense advise against Funded ₹7,500 cash cap rather than stale ₹20,250 estimate', async () => {
  const seed = arjunCycleSeed({
    snapshots: [
      {
        id: 1,
        cycleId: 1,
        asOfEpochMs: Date.UTC(2026, 10, 28, 8, 0),
        asOfDate: '2026-11-28',
        scope: 'bank_plus_cash',
        reportedBalancePaise: 1_500_000,
        incomeState: 'received',
        billsState: 'some_unpaid',
        unpaidBillsIncludedPaise: 250_000,
        periodicReservesIncludedPaise: 0,
        savedInScopePaise: 0,
        cycleGoalCommitmentState: 'included',
        plannedGoalCommitmentPaise: 500_000,
        source: 'checkin',
        status: 'active',
        supersedesSnapshotId: null,
        note: null,
        createdAtEpochMs: Date.UTC(2026, 10, 28, 8, 0),
        billItems: [],
      },
    ],
  });

  const ask = await renderWithSeed(
    <AskScreen
      onBack={() => {}}
      onChangePlan={() => {}}
      speech={quietSpeech}
    />,
    seed,
  );
  await type(ask.tree, 'ask-input', 'How much can I spend today?');
  await press(ask.tree, 'ask-send');
  expect(text(ask.tree)).toContain('₹441');

  await type(ask.tree, 'ask-input', 'How much is left?');
  await press(ask.tree, 'ask-send');
  expect(text(ask.tree)).toContain('₹7,500');

  await type(ask.tree, 'ask-input', 'Can I spend 9000?');
  await press(ask.tree, 'ask-send');
  expect(text(ask.tree)).toContain('Not now');

  const onReview = jest.fn();
  const add = await renderWithSeed(
    <AddExpenseScreen
      initialAmountPaise={800_000}
      initialNote="Shoes"
      onReview={onReview}
      onVoice={() => {}}
    />,
    seed,
  );
  await press(add.tree, 'add-exp-review');
  expect(onReview).toHaveBeenCalledTimes(1);
  expect(onReview.mock.calls[0][1]).toEqual({
    verdict: 'not_now',
    spendLeftAfter: -50_000,
    dailyBefore: 44_100,
    dailyAfter: 0,
  });
});

// All rows share a recording timestamp so the page boundary depends on the ID.
// The oldest entry moves ₹500 outside the tracked balance, all others move ₹10.
async function ledgerHome(count: number, failure?: 'repeat' | 'reject') {
  const at = NOV_15.getTime();
  const seed = arjunCycleSeed({
    snapshots: [
      {
        id: 1,
        cycleId: 1,
        asOfEpochMs: at,
        asOfDate: '2026-11-15',
        scope: 'bank_only',
        reportedBalancePaise: 1_000_000,
        incomeState: 'received',
        billsState: 'all_paid',
        unpaidBillsIncludedPaise: 0,
        periodicReservesIncludedPaise: 0,
        savedInScopePaise: 0,
        cycleGoalCommitmentState: 'none',
        plannedGoalCommitmentPaise: 0,
        source: 'checkin',
        status: 'active',
        supersedesSnapshotId: null,
        note: null,
        createdAtEpochMs: at,
        billItems: [],
      },
    ],
    goalContributions: Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      goalId: 1,
      goalName: 'Travel',
      cycleId: 1,
      type: 'contribution' as const,
      source: 'manual' as const,
      deltaPaise: index === 0 ? 50000 : 1000,
      balanceAfterPaise: 50000 + index * 1000,
      occurredOn: '2026-11-15',
      occurredAtEpochMs: at + 1,
      recordedOn: '2026-11-15',
      recordedAtEpochMs: at + 1,
      cashImpact: 'outside_scope' as const,
      note: null,
      sourceRef: null,
      reversedEntryId: null,
    })),
  });
  const fake = fakeStoreTransport(seed);
  const store = new PayPlanStore(fake.transport);
  const read = store.goalContributions;
  if (failure) {
    store.goalContributions = async (id, limit, cursor) => {
      if (cursor && failure === 'reject') throw new Error('page unavailable');
      return read(id, limit);
    };
  }
  let home!: ReturnType<typeof useHome>;
  function Probe() {
    home = useHome();
    return null;
  }
  let tree!: Renderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <PlanProvider
        store={store}
        math={new PlanMath(testEngine())}
        today={NOV_15}
      >
        <Probe />
      </PlanProvider>,
    );
  });
  await act(async () => {
    tree.unmount();
  });
  return home;
}

test.each([
  [100, 851000],
  [101, 850000],
  [201, 750000],
])('Home reconciles all %i goal contributions', async (count, expected) => {
  const home = await ledgerHome(count);
  expect(home.failed).toBe(false);
  expect(home.accounting?.adjustedFunds).toBe(expected);
  expect(home.spendLeft).toBe(expected);
});

test.each(['repeat', 'reject'] as const)(
  'Home rejects incomplete goal history on %s',
  async failure => {
    const home = await ledgerHome(101, failure);
    expect(home.failed).toBe(true);
  },
);
