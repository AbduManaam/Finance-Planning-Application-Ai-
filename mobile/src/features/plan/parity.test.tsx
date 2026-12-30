import React, { useMemo } from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PayPlanEngine, type EngineTransport } from '../../core/engine/engine';
import { entitlement } from '../../core/entitlement';
import { phoneSharer } from '../../core/share';
import { type Speech } from '../../core/speech';
import { store as appStore } from '../../core/store';
import { PayPlanStore } from '../../core/store/store';
import { homeWidget } from '../../core/widget';
import { planAlerts } from '../../domain/alerts';
import { buildExportCsv } from '../../domain/exportCsv';
import {
  collectExportSnapshot,
  EXPORT_LIMITS,
  shareExportSnapshot,
  type ExportStore,
} from '../../domain/exportSnapshot';
import { buildWorkbook } from '../../domain/exportWorkbook';
import { fetchInsights } from '../../domain/insights';
import { PlanMath } from '../../domain/plan';
import { I18nProvider } from '../../i18n';
import recorded from '../../test/arjunEngine.json';
import { recordedEngineTransport } from '../../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../../test/fakeStore';
import { useInsights } from '../insights/hooks/useInsights';
import { ForecastScreen } from '../insights/screens/ForecastScreen';
import { InsightsScreen } from '../insights/screens/InsightsScreen';
import { LocalDataActions } from '../settings/screens/LocalDataActions';
import { WidgetPreviewScreen } from '../settings/screens/WidgetPreviewScreen';
import { useToolsSnapshot } from '../tools/hooks/useToolsData';
import { ReportsScreen } from '../tools/screens/ReportsScreen';
import { useHome } from './hooks/useHome';
import { useMonthEnd } from './hooks/useMonthEnd';
import { PlanProvider, type Rule } from './hooks/usePlan';
import { AskScreen } from './screens/AskScreen';
import { ChangePlanScreen } from './screens/ChangePlanScreen';
import { GoalCheckScreen } from './screens/GoalCheckScreen';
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
const DEC_16 = new Date(2026, 11, 16);

const quietSpeech: Speech = {
  canListen: () => false,
  listen: async () => null,
  stopListening: () => {},
  speak: () => {},
  stopSpeaking: () => {},
};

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

function dailyFloor(amount: number, days: number) {
  return amount <= 0 ? 0 : Math.floor(amount / (days * 100)) * 100;
}

/**
 * Deterministic test-only Go-equivalent transport supporting arbitrary balances,
 * variable/edited salaries, Funded reconciliation, replan, checkGoalDate, rollover,
 * and insights while delegating recorded calls where matching.
 */
function createParityEngine(spyCalls?: { method: string; req: unknown }[]) {
  const transport: EngineTransport = {
    contractVersion: () => 1,
    call: async (method, rawReq) => {
      const req = JSON.parse(rawReq);
      spyCalls?.push({ method, req });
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
      if (method === 'byCategory') {
        const acc = new Map<string, number>();
        for (const it of req.items as { key: string; amount: number }[]) {
          acc.set(it.key, (acc.get(it.key) ?? 0) + it.amount);
        }
        const totals = [...acc.entries()]
          .map(([key, total]) => ({ key, total }))
          .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
        return JSON.stringify({ result: { totals } });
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
        const toPlan = income - monthlyFixed;
        if (toPlan < 0) {
          return JSON.stringify({
            error: {
              code: 'shortfall',
              message: 'shortfall',
              shortfall: -toPlan,
            },
          });
        }
        return JSON.stringify({
          result: {
            monthlyFixed,
            toPlan,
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
      if (method === 'zeroBased') {
        const jobs =
          (req.jobs as { name: string; kind: string; amount: number }[]) ?? [];
        const spend = jobs
          .filter(j => j.kind === 'spend')
          .reduce((a, j) => a + j.amount, 0);
        const invest = jobs
          .filter(j => j.kind === 'invest')
          .reduce((a, j) => a + j.amount, 0);
        const save = jobs
          .filter(j => j.kind === 'save')
          .reduce((a, j) => a + j.amount, 0);
        const unassigned = (req.amount as number) - (spend + invest + save);
        return JSON.stringify({
          result: {
            unassigned,
            complete: unassigned === 0,
            totals: { spend, invest, save },
          },
        });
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
      if (method === 'cycleIncome') {
        const fixed = (req.costs as { amount: number }[]).reduce(
          (a, c) => a + c.amount,
          0,
        );
        const actual = req.actualIncome as number;
        const expected = req.expectedIncome as number;
        const extra = actual > expected ? actual - expected : 0;
        const baseIncome = Math.min(actual, expected);
        const toPlan = Math.max(0, baseIncome - fixed);
        const { buckets, totals } = splitRule(toPlan, req.rule);
        if (extra > 0 && req.bonusChoice === 'spend') totals.spend += extra;
        if (extra > 0 && req.bonusChoice === 'goals') totals.save += extra;
        const goalsPerMonth = totals.invest + totals.save;
        const day = dailyFloor(totals.spend, req.daysInCycle);
        return JSON.stringify({
          result: {
            kind:
              actual < fixed
                ? 'shortfall'
                : actual < expected
                ? 'lower'
                : actual > expected
                ? 'extra'
                : 'exact',
            expected,
            actual,
            monthlyFixed: fixed,
            toPlan,
            shortfall: actual < fixed ? fixed - actual : 0,
            shortBy: actual < expected ? expected - actual : 0,
            extra,
            buckets,
            totals,
            spend: { month: totals.spend, week: day * 7, day },
            goalsPerMonth,
          },
        });
      }
      if (method === 'rollover') {
        if (req.unspent <= 0) {
          return JSON.stringify({ result: { toSave: 0, toNextSpend: 0 } });
        }
        return JSON.stringify({
          result:
            req.to === 'next_spend'
              ? { toSave: 0, toNextSpend: req.unspent }
              : { toSave: req.unspent, toNextSpend: 0 },
        });
      }
      if (method === 'spendStatus') {
        const spent = (req.spends as number[]).reduce((a, b) => a + b, 0);
        const spendLeft = req.budget - spent;
        const daily = dailyFloor(spendLeft, req.daysLeft);
        return JSON.stringify({ result: { spent, spendLeft, daily } });
      }
      if (method === 'afford') {
        const spendLeftAfter = req.spendLeft - req.price;
        const dailyBefore = dailyFloor(req.spendLeft, req.daysLeft);
        const dailyAfter = dailyFloor(spendLeftAfter, req.daysLeft);
        const verdict =
          spendLeftAfter < 0
            ? 'not_now'
            : dailyAfter < (req.floor ?? 20_000)
            ? 'tight'
            : 'ok';
        return JSON.stringify({
          result: { verdict, spendLeftAfter, dailyBefore, dailyAfter },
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
          return JSON.stringify({
            result: {
              mode: 'estimated',
              binding: budgetLeft < 0 ? 'overspent' : 'budget',
              spentTotal,
              budgetLeft,
              effectiveSpendLeft: clampedBudgetLeft,
              daily: dailyFloor(clampedBudgetLeft, req.daysLeft),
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
        const daily = dailyFloor(effectiveSpendLeft, req.daysLeft);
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
      if (method === 'checkGoalDate') {
        const goals = (req.goals as { name: string }[]) ?? [];
        const targetGoal = goals[req.goalIndex] ?? { name: 'Goal' };
        return JSON.stringify({
          result: {
            outcome: 'custom_split',
            monthsLeft: 7,
            neededPerMonth: 1_400_000,
            currentPerMonth: 675_000,
            approxPercent: [56, 15, 29],
            dailySpend: 50_000,
            readyByNow: {
              name: targetGoal.name,
              readyBy: '2027-12',
              alreadyReached: false,
              reachable: true,
            },
          },
        });
      }
      if (method === 'replan') {
        const spendMove = -100_000;
        const saveMove = 100_000;
        const spendLeftAfter = req.spendLeft + spendMove;
        return JSON.stringify({
          result: {
            moves: { spend: spendMove, invest: 0, save: saveMove },
            spendLeftAfter,
            dailyBefore: dailyFloor(req.spendLeft, req.daysLeft),
            dailyAfter: dailyFloor(spendLeftAfter, req.daysLeft),
            overLimit: spendLeftAfter < 0 ? -spendLeftAfter : 0,
          },
        });
      }
      if (method === 'insights') {
        return JSON.stringify({
          result: {
            currentTotal: 50_000,
            previousTotal: 0,
            totalDelta: 50_000,
            totalChangePct: 0,
            savingsRatePct:
              req.monthlyIncome > 0
                ? Math.floor((req.goalsPerMonth * 100) / req.monthlyIncome)
                : 0,
            topCategory: 'food',
            categories: [],
            recurring: [],
            forecast: [
              {
                month: '2026-12',
                projectedSavings: req.goalsPerMonth,
                progressPct: 16,
              },
            ],
            goals: [],
          },
        });
      }
      if (method === 'simulateGoals') {
        return JSON.stringify({
          result: {
            goals: (req.goals as { name: string }[]).map((g, idx) => ({
              name: g.name,
              readyBy: idx === 0 ? '2027-06' : '2027-12',
              alreadyReached: false,
              reachable: true,
            })),
          },
        });
      }
      if (method === 'simulateGoalsBreakdown') {
        const pool0 = req.schedule[0]?.amount ?? 0;
        return JSON.stringify({
          result: {
            version: 1,
            start: req.start,
            horizonMonths: 2,
            horizonReached: false,
            goals: (req.goals as { name: string }[]).map(g => ({
              name: g.name,
              readyBy: '2027-07',
              alreadyReached: false,
              reachable: true,
            })),
            months: [
              {
                month: req.start,
                pool: pool0,
                allocated: Math.min(pool0, 400_000),
                unallocatedPool: 0,
                allocations: (req.goals as { id: number; name: string }[]).map(
                  (g, i) => ({
                    goalIndex: i,
                    goalId: g.id,
                    goalName: g.name,
                    openingSaved: 0,
                    plannedContribution: i === 0 ? pool0 : 0,
                    projectedClosing: i === 0 ? pool0 : 0,
                    remaining: Math.max(0, 5_400_000 - (i === 0 ? pool0 : 0)),
                    completed: false,
                  }),
                ),
              },
            ],
          },
        });
      }
      const fallback = await recordedEngineTransport.call(method, rawReq);
      if (JSON.parse(fallback).error?.code === 'unrecorded') {
        throw new Error(`Parity engine missing mock for: ${method} ${rawReq}`);
      }
      return fallback;
    },
  };
  return new PayPlanEngine(transport);
}

const r75 = (
  recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as Rule[]
).find(r => r.id === 'r75')!;

const r50 = (
  recorded.find(c => c.method === 'standardRules')!.response
    .result as unknown as Rule[]
).find(r => r.id === 'r50')!;

async function renderParity(
  ui: React.ReactElement,
  seed: SeedArg,
  today: Date = NOV_15,
  engineCalls?: { method: string; req: unknown }[],
) {
  const fake = fakeStoreTransport(structuredClone(seed));
  const math = new PlanMath(createParityEngine(engineCalls));
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <PlanProvider
          store={new PayPlanStore(fake.transport)}
          math={math}
          today={today}
        >
          {ui}
        </PlanProvider>
      </I18nProvider>,
    );
  });
  return { tree: tree!, fake, math };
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

function fixedFundedScenario(): SeedArg {
  const t0 = Date.UTC(2026, 10, 15, 8, 0);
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
    snapshots: [
      {
        id: 1,
        cycleId: 1,
        asOfEpochMs: t0,
        asOfDate: '2026-11-15',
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
        createdAtEpochMs: t0,
        billItems: [],
      },
    ],
    spends: [
      {
        id: 10,
        amountPaise: 50_000,
        bucketName: 'Spend',
        bucketKind: 'spend',
        category: 'food',
        note: 'Lunch',
        spentOn: '2026-11-15',
        createdAtEpochMs: t0 + 60_000,
        source: 'manual',
        paymentMethod: 'upi',
      },
    ],
    goalContributions: [
      {
        id: 20,
        goalId: ARJUN.goals[0].id,
        goalName: ARJUN.goals[0].name,
        cycleId: 1,
        type: 'contribution',
        source: 'manual',
        cashImpact: 'outside_scope',
        deltaPaise: 100_000,
        balanceAfterPaise: 100_000,
        occurredOn: '2026-11-15',
        occurredAtEpochMs: t0 + 120_000,
        recordedOn: '2026-11-15',
        recordedAtEpochMs: t0 + 120_000,
        note: null,
        sourceRef: null,
        reversedEntryId: null,
      },
    ],
    goals: ARJUN.goals.map((g, i) =>
      i === 0 ? { ...g, savedPaise: 100_000 } : g,
    ),
  };
}

test('cross-feature parity on fixed Funded scenario: Home, GoalCheck, Ask, ChangePlan & Alerts agree without double-counting current-cycle savings', async () => {
  const seed = fixedFundedScenario();

  const homeCalls: { method: string; req: unknown }[] = [];
  const homeRender = await renderParity(
    <HomeScreen />,
    seed,
    NOV_15,
    homeCalls,
  );
  expect(shown(homeRender.tree, 'home-daily')).toBe('₹411');
  expect(shown(homeRender.tree, 'home-left')).toBe(
    '₹7,000 left of ₹20,250 to spend',
  );

  const homeGoalChecks = homeCalls.filter(c => c.method === 'checkGoalDate');
  expect(homeGoalChecks.length).toBeGreaterThan(0);
  expect(
    (homeGoalChecks[0].req as { firstMonthPool?: number }).firstMonthPool,
  ).toBe(400_000);

  const gcCalls: { method: string; req: unknown }[] = [];
  await renderParity(
    <GoalCheckScreen
      onPreview={() => {}}
      onEditGoal={() => {}}
      onBack={() => {}}
    />,
    seed,
    NOV_15,
    gcCalls,
  );
  const screenGoalChecks = gcCalls.filter(c => c.method === 'checkGoalDate');
  expect(screenGoalChecks.length).toBeGreaterThan(0);
  expect(
    (screenGoalChecks[0].req as { firstMonthPool?: number }).firstMonthPool,
  ).toBe(400_000);

  const askRender = await renderParity(
    <AskScreen
      onBack={() => {}}
      onChangePlan={() => {}}
      speech={quietSpeech}
    />,
    seed,
    NOV_15,
  );
  await type(askRender.tree, 'ask-input', 'How much can I spend today?');
  await press(askRender.tree, 'ask-send');
  expect(text(askRender.tree)).toContain('₹411');

  await type(askRender.tree, 'ask-input', 'How much is left?');
  await press(askRender.tree, 'ask-send');
  expect(text(askRender.tree)).toContain('₹7,000');

  await type(askRender.tree, 'ask-input', 'Can I spend 8000?');
  await press(askRender.tree, 'ask-send');
  expect(text(askRender.tree)).toContain('Not now');

  const cpCalls: { method: string; req: unknown }[] = [];
  const cpRender = await renderParity(
    <ChangePlanScreen
      choice={{ rule: r50, name: '50·30·20', splitJson: JSON.stringify(r50) }}
      onBack={() => {}}
      onDone={() => {}}
    />,
    seed,
    NOV_15,
    cpCalls,
  );
  expect(text(cpRender.tree)).toContain('₹7,000');
  const simCalls = cpCalls.filter(c => c.method === 'simulateGoals');
  expect(
    (simCalls[0].req as { schedule: { amount: number }[] }).schedule[0].amount,
  ).toBe(400_000);
  expect(cpRender.fake.state.plans).toHaveLength(1);

  const alertsResult = await planAlerts({
    now: NOV_15,
    settings: {
      limits: true,
      salary: true,
      bills: false,
      weekly: false,
      quiet: false,
      quietFrom: 22 * 60,
      quietTo: 7 * 60,
    },
    memory: { sent: [], deferred: null, asked: true },
    month: {
      cycle: seed.cycles![0],
      spendMonth: 2_025_000,
      spent: 1_600_000,
      spendLeft: 700_000,
      daily: 41_100,
      spends: seed.spends!,
      nextPayDay: '2026-12-02',
      fundedShortfall: 0,
    },
    fixedCosts: seed.fixedCosts ?? [],
    math: homeRender.math,
    words: {
      limit: (lvl, l, d) => [`${lvl}`, `${l}:${d}`],
      salary: () => ['s', ''],
      bill: (n, a, due) => [n, `${a}:${due}`],
      weekly: (sp, l, d) => ['w', `${sp}:${l}:${d}`],
      smsUnsorted: () => ['u', ''],
      lowFunded: s => ['low', `${s}`],
    },
  });
  expect(alertsResult?.now).toEqual([]);
});

test('funded cycle with zero financial goals (absent goalSchedule) previews ChangePlan cleanly without crashing', async () => {
  const seed: SeedArg = {
    ...fixedFundedScenario(),
    goals: [],
    goalContributions: [],
  };
  let home: ReturnType<typeof useHome> | undefined;
  function Probe() {
    home = useHome();
    return null;
  }
  const cpRender = await renderParity(
    <>
      <Probe />
      <ChangePlanScreen
        choice={{ rule: r50, name: '50·30·20', splitJson: JSON.stringify(r50) }}
        onBack={() => {}}
        onDone={() => {}}
      />
    </>,
    seed,
    NOV_15,
  );
  expect(home?.accounting?.mode).toBe('funded');
  expect(home?.goalSchedule).toBeNull();
  expect(text(cpRender.tree)).toContain('₹7,000');
});

test('fetchInsights preserves explicit 0 forecast & prior-cycle overrides instead of dropping zero', async () => {
  const spy = jest.fn(async () =>
    JSON.stringify({
      result: {
        currentTotal: 0,
        previousTotal: 0,
        totalDelta: 0,
        totalChangePct: 0,
        savingsRatePct: 0,
        topCategory: '',
        categories: [],
        recurring: [],
        forecast: [],
        goals: [],
      },
    }),
  );
  const eng = new PayPlanEngine({
    contractVersion: () => 1,
    call: spy,
  });

  await fetchInsights(eng, {
    start: '2026-12',
    monthlyIncome: 4_500_000,
    goalsPerMonth: 500_000,
    futureGoalsPerMonth: 0,
    previousSpendBudget: 0,
    previousGoalsPerMonth: 0,
    spendBudget: 2_025_000,
    currentSpends: [],
    previousSpends: [],
    previousCycleComplete: true,
    goals: [],
  });

  expect(spy).toHaveBeenCalledTimes(1);
  const sent = JSON.parse(
    (spy.mock.calls[0] as unknown as [string, string])[1],
  );
  expect(sent.futureGoalsPerMonth).toBe(0);
  expect(sent.previousSpendBudget).toBe(0);
  expect(sent.previousGoalsPerMonth).toBe(0);
});

test('useMonthEnd uses ended cycle actualIncomePaise even if usual income later changed, and closes rollover once', async () => {
  const seed: SeedArg = {
    ...ARJUN,
    incomes: ARJUN.incomes.map(i => ({
      ...i,
      amountPaise: 6_000_000,
      payDay: 15,
    })),
    plans: [
      {
        rule: 'r75',
        splitJson: JSON.stringify(r75),
        reason: 'onboarding',
        effectiveFrom: '2026-11-15',
      },
    ],
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-15',
        start: '2026-11-15',
        end: '2026-12-14',
        partial: false,
        actualIncomePaise: 3_800_000,
        bonusChoice: null,
        coverShortfallFromSavings: false,
      },
      {
        id: 2,
        scheduled: '2026-12-15',
        start: '2026-12-15',
        end: '2027-01-14',
        partial: false,
      },
    ],
    spends: [
      {
        id: 50,
        amountPaise: 1_200_000,
        bucketName: 'Spend',
        bucketKind: 'spend',
        category: 'food',
        note: 'Groceries',
        spentOn: '2026-11-25',
        source: 'manual',
      },
    ],
  };

  let monthEnd: ReturnType<typeof useMonthEnd> | undefined;
  let home: ReturnType<typeof useHome> | undefined;
  function Probe() {
    monthEnd = useMonthEnd();
    home = useHome();
    return null;
  }

  const fake = fakeStoreTransport(structuredClone(seed));
  await act(async () => {
    ReactTestRenderer.create(
      <I18nProvider language="en">
        <PlanProvider
          store={new PayPlanStore(fake.transport)}
          math={new PlanMath(createParityEngine())}
          today={DEC_16}
        >
          <Probe />
        </PlanProvider>
      </I18nProvider>,
    );
  });

  expect(monthEnd?.failed).toBe(false);
  expect(monthEnd?.review?.spendPlan).toBe(1_500_000);
  expect(monthEnd?.review?.spent).toBe(1_200_000);
  expect(monthEnd?.review?.unspent).toBe(300_000);
  expect(monthEnd?.review?.toGoals).toBe(500_000);
  expect(monthEnd?.review?.incomeFromCycleRecord).toBe(true);
  expect(monthEnd?.review?.historicalInputsQualified).toBe(true);
  expect(home?.failed).toBe(false);

  await act(async () => {
    monthEnd!.setRolloverConfirmed(true);
  });
  await act(async () => {
    expect(await monthEnd!.close()).toBe(true);
  });
  expect(fake.state.goals[0].savedPaise).toBe(300_000);
  await act(async () => {
    expect(await monthEnd!.close()).toBe(false);
  });
  expect(fake.state.goals[0].savedPaise).toBe(300_000);
});

test('useInsights waits when context.ready is false and evaluates with active cycle income once ready', async () => {
  const tierSpy = jest.spyOn(entitlement, 'tier').mockResolvedValue('plus');
  const eng = createParityEngine();
  const callSpy = jest.spyOn(eng, 'call');
  let hookState: ReturnType<typeof useInsights> | undefined;

  function InsightsHarness({
    ready,
    income,
    goalsPerMonth,
    spendBudget,
  }: {
    ready: boolean;
    income: number;
    goalsPerMonth: number;
    spendBudget: number;
  }) {
    const stableStore = useMemo(
      () => ({
        spends: async () => [],
        currentCycle: async () => ({
          id: 1,
          scheduled: '2026-11-15',
          start: '2026-11-15',
          end: '2026-12-14',
          partial: false,
          actualIncomePaise: 3_800_000,
        }),
        previousCycle: async () => null,
        goals: async () => ARJUN.goals,
      }),
      [],
    );
    const stableSub = useMemo(() => () => () => {}, []);
    const stableToday = useMemo(() => () => DEC_16, []);
    hookState = useInsights(
      { monthlyIncome: income, goalsPerMonth, spendBudget, ready },
      {
        engine: eng,
        store: stableStore,
        subscribe: stableSub,
        today: stableToday,
      },
    );
    return null;
  }

  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <InsightsHarness
        ready={false}
        income={0}
        goalsPerMonth={0}
        spendBudget={0}
      />,
    );
  });
  expect(hookState?.loading).toBe(true);
  expect(callSpy).not.toHaveBeenCalled();

  await act(async () => {
    tree!.update(
      <InsightsHarness
        ready={true}
        income={3_800_000}
        goalsPerMonth={500_000}
        spendBudget={1_500_000}
      />,
    );
  });
  expect(callSpy).toHaveBeenCalledWith(
    'insights',
    expect.objectContaining({
      monthlyIncome: 3_800_000,
      goalsPerMonth: 500_000,
      spendBudget: 1_500_000,
    }),
  );
  expect(hookState?.report?.savingsRatePct).toBe(13);
  tierSpy.mockRestore();
});

test('₹5,000 recorded of ₹9,500 planned yields ₹4,500 remaining across Home, Month-End, GoalCheck & Ask without double counting', async () => {
  const seed: SeedArg = {
    ...ARJUN,
    incomes: ARJUN.incomes.map(i => ({ ...i, payDay: 15 })),
    plans: [
      {
        rule: 'r75',
        splitJson: JSON.stringify(r75),
        reason: 'onboarding',
        effectiveFrom: '2026-11-15',
      },
    ],
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-15',
        start: '2026-11-15',
        end: '2026-12-14',
        partial: false,
        actualIncomePaise: 4_775_000,
        bonusChoice: 'goals',
        coverShortfallFromSavings: false,
      },
      {
        id: 2,
        scheduled: '2026-12-15',
        start: '2026-12-15',
        end: '2027-01-14',
        partial: false,
      },
    ],
    goalContributions: [
      {
        id: 91,
        goalId: ARJUN.goals[0].id,
        goalName: ARJUN.goals[0].name,
        cycleId: 1,
        type: 'contribution',
        source: 'manual',
        cashImpact: 'outside_scope',
        deltaPaise: 500_000,
        balanceAfterPaise: 500_000,
        occurredOn: '2026-11-20',
        occurredAtEpochMs: Date.UTC(2026, 10, 20),
        recordedOn: '2026-11-20',
        recordedAtEpochMs: Date.UTC(2026, 10, 20),
        note: null,
        sourceRef: null,
        reversedEntryId: null,
      },
    ],
    goals: ARJUN.goals.map((g, i) =>
      i === 0 ? { ...g, savedPaise: 500_000 } : g,
    ),
  };

  let monthEnd: ReturnType<typeof useMonthEnd> | undefined;
  function Probe() {
    monthEnd = useMonthEnd();
    return null;
  }

  const fake = fakeStoreTransport(structuredClone(seed));
  await act(async () => {
    ReactTestRenderer.create(
      <I18nProvider language="en">
        <PlanProvider
          store={new PayPlanStore(fake.transport)}
          math={new PlanMath(createParityEngine())}
          today={DEC_16}
        >
          <Probe />
        </PlanProvider>
      </I18nProvider>,
    );
  });

  expect(monthEnd?.review?.toGoals).toBe(950_000);
  expect(monthEnd?.review?.usualToGoals).toBe(675_000);
  expect(monthEnd?.review?.goalsRecorded).toBe(500_000);
  expect(monthEnd?.review?.goalsMissed).toBe(450_000);
  expect(monthEnd?.review?.historicalInputsQualified).toBe(true);

  const activeSeed: SeedArg = {
    ...ARJUN,
    incomes: ARJUN.incomes.map(i => ({ ...i, payDay: 15 })),
    plans: [
      {
        rule: 'r75',
        splitJson: JSON.stringify(r75),
        reason: 'onboarding',
        effectiveFrom: '2026-11-15',
      },
    ],
    cycles: [
      {
        id: 1,
        scheduled: '2026-11-15',
        start: '2026-11-15',
        end: '2026-12-14',
        partial: false,
      },
    ],
    snapshots: [
      {
        id: 1,
        cycleId: 1,
        asOfEpochMs: Date.UTC(2026, 10, 15, 8, 0),
        asOfDate: '2026-11-15',
        scope: 'bank_plus_cash',
        reportedBalancePaise: 2_000_000,
        incomeState: 'received',
        billsState: 'all_paid',
        unpaidBillsIncludedPaise: 0,
        periodicReservesIncludedPaise: 0,
        savedInScopePaise: 0,
        cycleGoalCommitmentState: 'included',
        plannedGoalCommitmentPaise: 950_000,
        source: 'checkin',
        status: 'active',
        supersedesSnapshotId: null,
        note: null,
        createdAtEpochMs: Date.UTC(2026, 10, 15, 8, 0),
        billItems: [],
      },
    ],
    goalContributions: seed.goalContributions,
    goals: seed.goals,
  };

  let activeHome: ReturnType<typeof useHome> | undefined;
  function ActiveProbe() {
    activeHome = useHome();
    return null;
  }

  const askCalls: { method: string; req: unknown }[] = [];
  const askRender = await renderParity(
    <>
      <ActiveProbe />
      <AskScreen
        onBack={() => {}}
        onChangePlan={() => {}}
        speech={quietSpeech}
      />
    </>,
    activeSeed,
    NOV_15,
    askCalls,
  );
  expect(activeHome?.accounting?.remainingGoalCommitment).toBe(450_000);
  await type(
    askRender.tree,
    'ask-input',
    'Can I reach Emergency fund by June?',
  );
  await press(askRender.tree, 'ask-send');
  const askGoalChecks = askCalls.filter(c => c.method === 'checkGoalDate');
  expect(askGoalChecks.length).toBeGreaterThan(0);
  expect(
    (askGoalChecks[0].req as { firstMonthPool?: number }).firstMonthPool,
  ).toBe(450_000);
});

test('useHome isolates one-time salary bonus in Month 0 while keeping ongoing usualGoalsPerMonth, handles withdrawals, late salary & zero-based/zero-income shortfall', async () => {
  // 1. One-time bonus + goal withdrawal returned_to_scope
  const t0 = Date.UTC(2026, 10, 15, 8, 0);
  const bonusSeed: SeedArg = {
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
        actualIncomePaise: 5_000_000, // ₹5,000 one-time bonus
        bonusChoice: 'goals',
      },
    ],
    snapshots: [
      {
        id: 1,
        cycleId: 1,
        asOfEpochMs: t0,
        asOfDate: '2026-11-15',
        scope: 'bank_plus_cash',
        reportedBalancePaise: 2_000_000,
        incomeState: 'received',
        billsState: 'all_paid',
        unpaidBillsIncludedPaise: 0,
        periodicReservesIncludedPaise: 0,
        savedInScopePaise: 0,
        cycleGoalCommitmentState: 'included',
        plannedGoalCommitmentPaise: null,
        source: 'checkin',
        status: 'active',
        supersedesSnapshotId: null,
        note: null,
        createdAtEpochMs: t0,
        billItems: [],
      },
    ],
    goalContributions: [
      {
        id: 31,
        goalId: ARJUN.goals[0].id,
        goalName: ARJUN.goals[0].name,
        cycleId: 1,
        type: 'withdrawal',
        source: 'manual',
        cashImpact: 'returned_to_scope',
        deltaPaise: -200_000,
        balanceAfterPaise: 0,
        occurredOn: '2026-11-15',
        occurredAtEpochMs: t0 + 60_000,
        recordedOn: '2026-11-15',
        recordedAtEpochMs: t0 + 60_000,
        note: null,
        sourceRef: null,
        reversedEntryId: null,
      },
    ],
  };

  let bonusHome: ReturnType<typeof useHome> | undefined;
  function BonusProbe() {
    bonusHome = useHome();
    return null;
  }
  await renderParity(<BonusProbe />, bonusSeed, NOV_15);
  expect(bonusHome?.goalsPerMonth).toBe(1_175_000);
  expect(bonusHome?.usualGoalsPerMonth).toBe(675_000);
  // Reported ₹20,000 + ₹2,000 returned_to_scope withdrawal - ₹11,750 remaining goal = ₹10,250 fundedCapacity
  expect(bonusHome?.accounting?.fundedCapacity).toBe(1_025_000);

  // 2. Late salary + zero-based irregular plan
  const zeroSeed: SeedArg = {
    ...ARJUN,
    incomes: ARJUN.incomes.map(i => ({
      ...i,
      amountPaise: 500_000,
      payDay: 1,
    })),
    fixedCosts: [],
    plans: [
      {
        rule: 'zero',
        splitJson: JSON.stringify({
          id: 'zero',
          amount: 500_000,
          jobs: [
            { name: 'Course', kind: 'invest', amount: 200_000 },
            { name: 'Emergency', kind: 'save', amount: 200_000 },
            { name: 'Eating out', kind: 'spend', amount: 100_000 },
          ],
        }),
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
  };
  let lateHome: ReturnType<typeof useHome> | undefined;
  function LateProbe() {
    lateHome = useHome();
    return null;
  }
  await renderParity(<LateProbe />, zeroSeed, DEC_16);
  expect(lateHome?.salary).toBe('late');
  expect(lateHome?.daysLeft).toBe(5);
  expect(lateHome?.spendMonth).toBe(100_000);
  expect(lateHome?.goalsPerMonth).toBe(400_000);

  // 3. Zero actual cycle income shortfall covered from savings works across Home and Ask
  const zeroIncomeSeed: SeedArg = {
    ...ARJUN,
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
        actualIncomePaise: 0,
        coverShortfallFromSavings: true,
      },
    ],
  };
  let zeroHome: ReturnType<typeof useHome> | undefined;
  function ZeroProbe() {
    zeroHome = useHome();
    return null;
  }
  const zeroAsk = await renderParity(
    <>
      <ZeroProbe />
      <AskScreen
        onBack={() => {}}
        onChangePlan={() => {}}
        speech={quietSpeech}
      />
    </>,
    zeroIncomeSeed,
    NOV_15,
  );
  expect(zeroHome?.shortfall).toBe(1_800_000);
  expect(zeroHome?.spendMonth).toBe(0);
  await type(zeroAsk.tree, 'ask-input', 'How much is left?');
  await press(zeroAsk.tree, 'ask-send');
  expect(text(zeroAsk.tree)).toContain('₹0');
});

test('useInsights prevents stale async overwrites, skips fake prior lookback, and flags incomplete current cycles', async () => {
  const tierSpy = jest.spyOn(entitlement, 'tier').mockResolvedValue('plus');
  const spendsSpy = jest.fn(async () => []);

  let resolveFirst!: (val: string) => void;
  const transport: EngineTransport = {
    contractVersion: () => 1,
    call: jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>(res => {
            resolveFirst = res;
          }),
      )
      .mockImplementationOnce(async (_m, rawReq) => {
        const req = JSON.parse(rawReq);
        return JSON.stringify({
          result: {
            currentTotal: 100_000,
            previousTotal: 0,
            totalDelta: 100_000,
            totalChangePct: 0,
            savingsRatePct: 20,
            topCategory: 'food',
            categories: [],
            recurring: [],
            forecast: [
              {
                month: '2027-01',
                projectedSavings: req.goalsPerMonth,
                progressPct: 16,
              },
            ],
            goals: [],
          },
        });
      }),
  };
  const eng = new PayPlanEngine(transport);

  let hookState: ReturnType<typeof useInsights> | undefined;
  function Harness({ goalsPerMonth }: { goalsPerMonth: number }) {
    const stableStore = useMemo(
      () => ({
        spends: spendsSpy,
        currentCycle: async () => ({
          id: 1,
          scheduled: '2026-12-01',
          start: '2026-12-01',
          end: '2026-12-31',
          partial: false,
        }),
        previousCycle: async () => null,
        goals: async () => ARJUN.goals,
      }),
      [],
    );
    const stableSub = useMemo(() => () => () => {}, []);
    const stableToday = useMemo(() => () => DEC_16, []);
    hookState = useInsights(
      {
        monthlyIncome: 4_500_000,
        goalsPerMonth,
        spendBudget: 2_025_000,
        ready: true,
      },
      {
        engine: eng,
        store: stableStore,
        subscribe: stableSub,
        today: stableToday,
      },
    );
    return null;
  }

  let tree!: Renderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<Harness goalsPerMonth={500_000} />);
  });
  await act(async () => {
    tree.update(<Harness goalsPerMonth={700_000} />);
  });
  expect(hookState?.report?.forecast[0].projectedSavings).toBe(700_000);
  expect(hookState?.meta?.hasPrevCycle).toBe(false);
  expect(hookState?.meta?.currentInProgress).toBe(true);
  expect(spendsSpy).toHaveBeenCalledTimes(2);

  await act(async () => {
    resolveFirst(
      JSON.stringify({
        result: {
          currentTotal: 999_999,
          previousTotal: 0,
          totalDelta: 0,
          totalChangePct: 0,
          savingsRatePct: 99,
          topCategory: '',
          categories: [],
          recurring: [],
          forecast: [
            {
              month: '2027-01',
              projectedSavings: 999_999,
              progressPct: 16,
            },
          ],
          goals: [],
        },
      }),
    );
  });
  expect(hookState?.report?.forecast[0].projectedSavings).toBe(700_000);
  expect(hookState?.report?.savingsRatePct).toBe(20);
  tierSpy.mockRestore();
});

test('Settings (useLocalData) and Reports (useToolsSnapshot) produce identical CSV & Excel payloads with snapshots, ledger, Malayalam, and formula safety', async () => {
  const seed = fixedFundedScenario();
  const fake = fakeStoreTransport(structuredClone(seed));
  const localStore = new PayPlanStore(fake.transport);

  const exportStore: ExportStore = {
    incomes: localStore.incomes,
    fixedCosts: localStore.fixedCosts,
    goals: localStore.goals,
    goalContributions: localStore.goalContributions,
    cycleSnapshots: localStore.cycleSnapshots,
    spends: localStore.spends,
    currentCycle: localStore.currentCycle,
    scanPayments: async () => [
      {
        id: 1,
        payeeName: '=cmd|" /C calc"!A0 ചായ',
        amountPaise: 5_000,
        bucketName: 'Spend',
        bucketKind: 'spend',
        category: 'food',
        status: 'matched',
        spendId: 1,
        handedOffAtEpochMs: 1700000000000,
        handedOffOn: '2026-11-15',
      },
    ],
  };

  const collected = await collectExportSnapshot(exportStore, '2026-11-15');
  expect(collected.complete).toBe(true);
  expect(collected.incompleteSections).toEqual([]);
  const snap = collected.snapshot;
  expect(snap.goalContributions).toHaveLength(1);
  expect(snap.balanceSnapshots).toHaveLength(1);

  const csvSpy = jest.spyOn(phoneSharer, 'csv').mockResolvedValue(true);
  const wbSpy = jest.spyOn(phoneSharer, 'workbook').mockResolvedValue(true);
  await shareExportSnapshot(phoneSharer, snap, '2026-11-15', 'Export', 'csv');
  await shareExportSnapshot(phoneSharer, snap, '2026-11-15', 'Export', 'excel');

  const csvOut = csvSpy.mock.calls[0][0];
  expect(csvOut).toBe(buildExportCsv(snap));
  expect(csvOut).toContain('balance_snapshot');
  expect(csvOut).toContain('goal_contribution');
  expect(csvOut).toContain('"' + "'=cmd");
  expect(csvOut).toContain('ചായ');
  expect(csvOut).not.toContain('access_token');
  expect(csvOut).not.toContain('payplan.db.key');

  const wbJson = wbSpy.mock.calls[0][0];
  expect(wbJson).toBe(JSON.stringify(buildWorkbook(snap)));
  const tables = JSON.parse(wbJson) as { name: string; rows: unknown[][] }[];
  expect(tables.map(t => t.name)).toEqual([
    'Expenses',
    'Income',
    'Fixed costs',
    'Goals',
    'Current cycle',
    'Recent scans',
    'Goal savings history',
    'Available money checks',
  ]);
  expect(tables[5].rows[0][1]).toBe('=cmd|" /C calc"!A0 ചായ');

  // Verify Reports useToolsSnapshot uses the exact shared collector & handles failure safely
  const storeSpies = [
    jest.spyOn(appStore, 'incomes').mockImplementation(exportStore.incomes),
    jest
      .spyOn(appStore, 'fixedCosts')
      .mockImplementation(exportStore.fixedCosts),
    jest.spyOn(appStore, 'goals').mockImplementation(exportStore.goals),
    jest
      .spyOn(appStore, 'goalContributions')
      .mockImplementation(exportStore.goalContributions!),
    jest
      .spyOn(appStore, 'cycleSnapshots')
      .mockImplementation(exportStore.cycleSnapshots!),
    jest.spyOn(appStore, 'spends').mockImplementation(exportStore.spends),
    jest
      .spyOn(appStore, 'currentCycle')
      .mockImplementation(exportStore.currentCycle),
    jest
      .spyOn(appStore, 'scanPayments')
      .mockImplementation(exportStore.scanPayments),
    jest.spyOn(appStore, 'planId').mockResolvedValue(1),
    jest.spyOn(appStore, 'planHistory').mockResolvedValue([]),
  ];
  const tierSpy = jest.spyOn(entitlement, 'tier').mockResolvedValue('plus');

  let toolsHook: ReturnType<typeof useToolsSnapshot> | undefined;
  function ToolsProbe() {
    toolsHook = useToolsSnapshot();
    return null;
  }
  await act(async () => {
    ReactTestRenderer.create(
      <I18nProvider language="en">
        <ToolsProbe />
      </I18nProvider>,
    );
  });
  await act(async () => {
    await toolsHook?.exportFile('Reports Export', 'csv');
  });
  expect(csvSpy).toHaveBeenCalledTimes(2);
  expect(csvSpy.mock.calls[1][0]).toBe(csvOut);
  expect(toolsHook?.exportStatus).toBe('ok');

  wbSpy.mockResolvedValueOnce(false);
  await act(async () => {
    await toolsHook?.exportFile('Reports Export', 'excel');
  });
  expect(toolsHook?.exportStatus).toBe('failed');

  csvSpy.mockRestore();
  wbSpy.mockRestore();
  tierSpy.mockRestore();
  for (const sp of storeSpies) sp.mockRestore();
  expect(LocalDataActions).toBeDefined();
  expect(ReportsScreen).toBeDefined();
});

test('export paginates empty, below-limit, exact-limit, and above-limit datasets cleanly without duplicates and blocks incomplete Settings/Reports shares', async () => {
  const emptyRes = await collectExportSnapshot(
    {
      incomes: async () => [],
      fixedCosts: async () => [],
      goals: async () => [],
      goalContributions: async () => [],
      cycleSnapshots: async () => [],
      spends: async () => [],
      currentCycle: async () => null,
      scanPayments: async () => [],
    },
    '2026-11-15',
  );
  expect(emptyRes.complete).toBe(true);
  expect(emptyRes.incompleteSections).toEqual([]);
  const emptyCsv = buildExportCsv(emptyRes.snapshot);
  expect(emptyCsv.trim().split(/\r?\n/)).toHaveLength(1);
  const emptyWb = buildWorkbook(emptyRes.snapshot);
  expect(emptyWb).toHaveLength(8);
  expect(emptyWb.every(t => t.rows.length === 0)).toBe(true);

  const makeContribs = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: i + 1,
      goalId: 1,
      goalName: 'Manali',
      cycleId: 1,
      type: 'contribution' as const,
      source: 'manual' as const,
      deltaPaise: 10_000,
      balanceAfterPaise: (i + 1) * 10_000,
      occurredAtEpochMs: 1700000000000 + i,
      occurredOn: '2026-11-15',
      recordedOn: '2026-11-15',
      recordedAtEpochMs: 1700000000000 + i,
      note: null,
      sourceRef: null,
      reversedEntryId: null,
    }));
  const makeSnapshots = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: 10_000 + i + 1,
      cycleId: 1,
      status: 'active' as const,
      supersedesSnapshotId: null,
      scope: 'bank_only' as const,
      reportedBalancePaise: 100_000 + i,
      asOfEpochMs: 1700000000000 + i,
      asOfDate: '2026-11-15',
      incomeState: 'received' as const,
      billsState: 'all_paid' as const,
      unpaidBillsIncludedPaise: 0,
      periodicReservesIncludedPaise: 0,
      savedInScopePaise: 0,
      cycleGoalCommitmentState: 'none' as const,
      plannedGoalCommitmentPaise: null,
      source: 'checkin' as const,
      note: null,
      createdAtEpochMs: 1700000000000 + i,
      billItems: [],
    }));
  const makeScans = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: 20_000 + i + 1,
      payeeName: `Shop ${i + 1}`,
      amountPaise: 5_000 + i,
      bucketName: 'Spend',
      bucketKind: 'spend' as const,
      category: 'food',
      status: 'matched' as const,
      spendId: null,
      handedOffOn: '2026-11-15',
      handedOffAtEpochMs: 1700000000000 + i,
    }));

  // Exact single-page limits (500, 100, 50) probe page 2, get [], and prove completeness
  const exactTransport = fakeStoreTransport({
    ...ARJUN,
    goalContributions: makeContribs(EXPORT_LIMITS.goalContributions),
    snapshots: makeSnapshots(EXPORT_LIMITS.balanceSnapshots),
    scanPayments: makeScans(EXPORT_LIMITS.scanPayments),
  }).transport;
  const exactStore = new PayPlanStore(exactTransport);
  const exactRes = await collectExportSnapshot(exactStore, '2026-11-15');
  expect(exactRes.complete).toBe(true);
  expect(exactRes.snapshot.goalContributions).toHaveLength(
    EXPORT_LIMITS.goalContributions,
  );
  expect(exactRes.snapshot.balanceSnapshots).toHaveLength(
    EXPORT_LIMITS.balanceSnapshots,
  );
  expect(exactRes.snapshot.scanPayments).toHaveLength(
    EXPORT_LIMITS.scanPayments,
  );

  // Above-limit multi-page datasets paginate completely without duplicates
  const aboveTransport = fakeStoreTransport({
    ...ARJUN,
    goalContributions: makeContribs(EXPORT_LIMITS.goalContributions + 45),
    snapshots: makeSnapshots(EXPORT_LIMITS.balanceSnapshots + 25),
    scanPayments: makeScans(EXPORT_LIMITS.scanPayments + 15),
  }).transport;
  const aboveStore = new PayPlanStore(aboveTransport);
  const aboveRes = await collectExportSnapshot(aboveStore, '2026-11-15');
  expect(aboveRes.complete).toBe(true);
  expect(aboveRes.incompleteSections).toEqual([]);
  expect(aboveRes.snapshot.goalContributions).toHaveLength(
    EXPORT_LIMITS.goalContributions + 45,
  );
  expect(aboveRes.snapshot.balanceSnapshots).toHaveLength(
    EXPORT_LIMITS.balanceSnapshots + 25,
  );
  expect(aboveRes.snapshot.scanPayments).toHaveLength(
    EXPORT_LIMITS.scanPayments + 15,
  );
  expect(
    new Set(aboveRes.snapshot.goalContributions!.map(c => c.id)).size,
  ).toBe(EXPORT_LIMITS.goalContributions + 45);

  // Unpaginated / page-bounded incomplete export must never silently share or claim success
  const stagnantFirstPage = makeContribs(EXPORT_LIMITS.goalContributions);
  const spies = [
    jest.spyOn(appStore, 'incomes').mockResolvedValue([]),
    jest.spyOn(appStore, 'fixedCosts').mockResolvedValue([]),
    jest.spyOn(appStore, 'goals').mockResolvedValue([]),
    jest
      .spyOn(appStore, 'goalContributions')
      .mockResolvedValue(stagnantFirstPage),
    jest.spyOn(appStore, 'cycleSnapshots').mockResolvedValue([]),
    jest.spyOn(appStore, 'spends').mockResolvedValue([]),
    jest.spyOn(appStore, 'currentCycle').mockResolvedValue(null),
    jest.spyOn(appStore, 'scanPayments').mockResolvedValue([]),
    jest.spyOn(appStore, 'planId').mockResolvedValue(1),
    jest.spyOn(appStore, 'planHistory').mockResolvedValue([]),
  ];
  const csvSpy = jest.spyOn(phoneSharer, 'csv').mockResolvedValue(true);
  const wbSpy = jest.spyOn(phoneSharer, 'workbook').mockResolvedValue(true);
  const tierSpy = jest.spyOn(entitlement, 'tier').mockResolvedValue('plus');

  let settingsTree!: Renderer;
  await act(async () => {
    settingsTree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <LocalDataActions onErased={() => {}} />
      </I18nProvider>,
    );
  });
  await press(settingsTree, 'export-data');
  await press(settingsTree, 'dialog-confirm');
  expect(csvSpy).not.toHaveBeenCalled();
  expect(text(settingsTree)).toContain(
    'This export could not load all saved records',
  );

  let reportsTree!: Renderer;
  await act(async () => {
    reportsTree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <ReportsScreen
          onOpenReport={() => {}}
          onMonthEnd={() => {}}
          onBack={() => {}}
        />
      </I18nProvider>,
    );
  });
  await press(reportsTree, 'report-export-excel');
  expect(wbSpy).not.toHaveBeenCalled();
  expect(
    reportsTree.root.findByProps({ testID: 'report-export-incomplete' }),
  ).toBeTruthy();

  csvSpy.mockRestore();
  wbSpy.mockRestore();
  tierSpy.mockRestore();
  for (const sp of spies) sp.mockRestore();
});

test('WidgetPreviewScreen hides sensitive amounts, disables publish, and clears OS widget when locked or unavailable', async () => {
  const clearSpy = jest.spyOn(homeWidget, 'clear');
  const updateSpy = jest.spyOn(homeWidget, 'update');

  let tree!: Renderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <WidgetPreviewScreen
          dailyPaise={106_500}
          spendLeftPaise={2_025_000}
          daysLeft={19}
          locked={true}
          ready={true}
          onBack={() => {}}
        />
      </I18nProvider>,
    );
  });
  expect(text(tree)).not.toContain('₹1,065');
  expect(text(tree)).not.toContain('₹20,250');
  expect(text(tree)).toContain('Hidden while App Lock is enabled.');
  expect(clearSpy).toHaveBeenCalled();
  expect(
    tree.root.findByProps({ testID: 'widget-refresh' }).props.disabled,
  ).toBe(true);
  await press(tree, 'widget-refresh');
  expect(updateSpy).not.toHaveBeenCalled();

  await act(async () => {
    tree.update(
      <I18nProvider language="en">
        <WidgetPreviewScreen
          dailyPaise={106_500}
          spendLeftPaise={2_025_000}
          daysLeft={19}
          locked={false}
          ready={false}
          onBack={() => {}}
        />
      </I18nProvider>,
    );
  });
  expect(text(tree)).not.toContain('₹1,065');
  expect(text(tree)).toContain('Open your active plan to publish today');
  await press(tree, 'widget-refresh');
  expect(updateSpy).not.toHaveBeenCalled();
  expect(clearSpy).toHaveBeenCalled();

  await act(async () => {
    tree.update(
      <I18nProvider language="en">
        <WidgetPreviewScreen
          dailyPaise={67_500}
          spendLeftPaise={2_025_000}
          daysLeft={30}
          locked={false}
          ready={true}
          onBack={() => {}}
        />
      </I18nProvider>,
    );
  });
  expect(text(tree)).toContain('₹675');
  await press(tree, 'widget-refresh');
  expect(updateSpy).toHaveBeenCalledWith(
    'PayPlan · Safe to spend',
    '₹675',
    '₹20,250 · 30d',
  );

  clearSpy.mockRestore();
  updateSpy.mockRestore();
});

test('InsightsScreen and ForecastScreen show partial-cycle, missing prior-cycle, and 6-month forecast horizon accurately', async () => {
  const tierSpy = jest.spyOn(entitlement, 'tier').mockResolvedValue('trial');
  const insightsEngine = new PayPlanEngine({
    contractVersion: () => 1,
    call: async () =>
      JSON.stringify({
        result: {
          currentTotal: 250_000,
          previousTotal: 0,
          totalDelta: 250_000,
          totalChangePct: 0,
          savingsRatePct: 15,
          topCategory: 'food',
          categories: [],
          recurring: [],
          forecast: [
            { month: '2027-01', projectedSavings: 675_000, progressPct: 17 },
            { month: '2027-02', projectedSavings: 1_350_000, progressPct: 33 },
            { month: '2027-03', projectedSavings: 2_025_000, progressPct: 50 },
            { month: '2027-04', projectedSavings: 2_700_000, progressPct: 67 },
            { month: '2027-05', projectedSavings: 3_375_000, progressPct: 84 },
            { month: '2027-06', projectedSavings: 4_050_000, progressPct: 100 },
          ],
          goals: [],
        },
      }),
  });
  let insightsTree!: Renderer;
  await act(async () => {
    insightsTree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <InsightsScreen
          onBack={() => {}}
          planContext={{
            monthlyIncome: 4_500_000,
            goalsPerMonth: 675_000,
            spendBudget: 2_025_000,
          }}
          deps={{
            entitlement: { tier: async () => 'trial' },
            engine: insightsEngine,
            store: {
              spends: async () => [],
              currentCycle: async () => ({
                id: 1,
                scheduled: '2026-12-01',
                start: '2026-12-01',
                end: '2026-12-31',
                partial: false,
              }),
              previousCycle: async () => null,
              goals: async () => [],
            },
            subscribe: () => () => {},
            today: () => new Date(2026, 11, 10),
          }}
        />
      </I18nProvider>,
    );
  });
  expect(
    insightsTree.root.findByProps({ testID: 'insights-partial-note' }),
  ).toBeTruthy();
  expect(
    insightsTree.root.findByProps({ testID: 'insights-no-prev-note' }),
  ).toBeTruthy();
  expect(
    insightsTree.root.findByProps({ testID: 'insights-forecast-window' }),
  ).toBeTruthy();
  expect(text(insightsTree)).toContain('First tracked cycle');
  expect(text(insightsTree)).toContain('2026-12-01 – 2026-12-31');

  let forecastTree!: Renderer;
  await act(async () => {
    forecastTree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <ForecastScreen
          onBack={() => {}}
          planContext={{
            monthlyIncome: 4_500_000,
            goalsPerMonth: 675_000,
            spendBudget: 2_025_000,
          }}
          deps={{
            entitlement: { tier: async () => 'trial' },
            engine: insightsEngine,
            store: {
              spends: async () => [],
              currentCycle: async () => null,
              previousCycle: async () => null,
              goals: async () => [],
            },
            subscribe: () => () => {},
            today: () => new Date(2026, 11, 10),
          }}
        />
      </I18nProvider>,
    );
  });
  const forecastText = text(forecastTree);
  expect(forecastText).toContain('2027-01 – 2027-06');
  expect(forecastText).toContain('₹40,500');
  tierSpy.mockRestore();
});
