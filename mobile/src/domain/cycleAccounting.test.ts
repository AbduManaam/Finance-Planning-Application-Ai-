import { PayPlanEngine, type EngineTransport } from '../core/engine/engine';
import type {
  BalanceSnapshot,
  Cycle,
  GoalContribution,
  PlanVersion,
  SmsItem,
  Spend,
} from '../core/store';
import { recordedEngine, recordedEngineTransport } from '../test/fakeEngine';
import {
  computeCycleAccounting,
  assessSnapshotFreshness,
} from './cycleAccounting';
import { PlanMath } from './plan';

jest.mock('../core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: { call: jest.fn(), contractVersion: () => 1 },
}));
jest.mock('../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: { call: jest.fn(), onChanged: jest.fn() },
}));

/**
 * Local Jest transport mirroring Go `engine/funded.go` & `sum` alongside
 * recorded Golden fixtures so domain reconciliation tests run without native JNI.
 */
function fundedTestTransport(): EngineTransport {
  return {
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
      if (method === 'firstCycleBudget') {
        return JSON.stringify({ result: { amount: 2083800 } });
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
}

const math = new PlanMath(new PayPlanEngine(fundedTestTransport()));

const CYCLE: Cycle = {
  id: 10,
  scheduled: '2026-12-07',
  start: '2026-12-07',
  end: '2027-01-06',
  partial: false,
};

const VERSION: PlanVersion = {
  id: 1,
  planId: 1,
  rule: 'r75',
  splitJson: '{"spend":7500,"invest":1500,"save":1000}',
  reason: 'onboarding',
  effectiveFrom: '2026-12-07',
  createdAtEpochMs: 1765065600000,
};

function makeSnapshot(over: Partial<BalanceSnapshot> = {}): BalanceSnapshot {
  return {
    id: 1,
    cycleId: 10,
    asOfEpochMs: Date.UTC(2026, 11, 21, 9, 0),
    asOfDate: '2026-12-21',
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
    createdAtEpochMs: Date.UTC(2026, 11, 21, 9, 0),
    billItems: [
      {
        id: 1,
        snapshotId: 1,
        fixedCostId: 2,
        nameSnapshot: 'Electricity',
        dueAmountPaise: 250_000,
        status: 'unpaid_included',
        settledSpendId: null,
        updatedAtEpochMs: Date.UTC(2026, 11, 21, 9, 0),
      },
    ],
    ...over,
  };
}

test('skip (null snapshot) keeps Estimated mode unchanged via recorded spendStatus', async () => {
  const estMath = new PlanMath(recordedEngine());
  const recordedRes = await computeCycleAccounting({
    math: estMath,
    cycle: CYCLE,
    fullMonthSpend: 2_025_000,
    changes: [],
    carriedIn: 0,
    shortfall: 0,
    spends: [],
    daysLeft: 30,
    todayIso: '2026-12-07',
    plannedGoalPool: 675_000,
    cycleNetSaved: 0,
    snapshot: null,
    cashWithdrawals: [],
    smsWaiting: [],
    smsAnswered: [],
    goalContributions: [],
  });
  expect(recordedRes?.status.mode).toBe('estimated');
  expect(recordedRes?.status.effectiveSpendLeft).toBe(2_025_000);
  expect(recordedRes?.status.daily).toBe(67_500);

  const proratedRes = await computeCycleAccounting({
    math,
    cycle: CYCLE,
    fullMonthSpend: 2_083_800,
    changes: [],
    carriedIn: 0,
    shortfall: 0,
    spends: [],
    daysLeft: 17,
    todayIso: '2026-12-21',
    plannedGoalPool: 500_000,
    cycleNetSaved: 0,
    snapshot: null,
    cashWithdrawals: [],
    smsWaiting: [],
    smsAnswered: [],
    goalContributions: [],
  });
  expect(proratedRes?.status.mode).toBe('estimated');
  expect(proratedRes?.status.effectiveSpendLeft).toBe(2_083_800);
  expect(proratedRes?.status.daily).toBe(122_500);
});

test('approved Task 05 example: ₹15,000 funds - ₹2,500 bills - ₹5,000 goals -> ₹7,500 / 17 = ₹441/day', async () => {
  const res = await computeCycleAccounting({
    math,
    cycle: CYCLE,
    fullMonthSpend: 2_083_800,
    changes: [VERSION],
    carriedIn: 0,
    shortfall: 0,
    spends: [],
    daysLeft: 17,
    todayIso: '2026-12-21',
    plannedGoalPool: 500_000,
    cycleNetSaved: 0,
    snapshot: makeSnapshot(),
    cashWithdrawals: [],
    smsWaiting: [],
    smsAnswered: [],
    goalContributions: [],
  });
  expect(res?.status.mode).toBe('funded');
  expect(res?.status.binding).toBe('funded');
  expect(res?.status.effectiveSpendLeft).toBe(750_000);
  expect(res?.status.daily).toBe(44_100);
  expect(res?.status.affordableGoalCommitment).toBe(500_000);
  expect(res?.unpaidBillCount).toBe(1);
});

test('confirmed ₹0 yields ₹0 spendable and allows low funded daily below ₹200 floor', async () => {
  const zero = await computeCycleAccounting({
    math,
    cycle: CYCLE,
    fullMonthSpend: 2_083_800,
    changes: [VERSION],
    carriedIn: 0,
    shortfall: 0,
    spends: [],
    daysLeft: 17,
    todayIso: '2026-12-21',
    plannedGoalPool: 500_000,
    cycleNetSaved: 0,
    snapshot: makeSnapshot({
      reportedBalancePaise: 0,
      unpaidBillsIncludedPaise: 0,
      plannedGoalCommitmentPaise: 0,
      billItems: [],
    }),
    cashWithdrawals: [],
    smsWaiting: [],
    smsAnswered: [],
    goalContributions: [],
  });
  expect(zero?.status.mode).toBe('funded');
  expect(zero?.status.effectiveSpendLeft).toBe(0);
  expect(zero?.status.daily).toBe(0);

  const belowFloor = await computeCycleAccounting({
    math,
    cycle: CYCLE,
    fullMonthSpend: 2_083_800,
    changes: [VERSION],
    carriedIn: 0,
    shortfall: 0,
    spends: [],
    daysLeft: 17,
    todayIso: '2026-12-21',
    plannedGoalPool: 0,
    cycleNetSaved: 0,
    snapshot: makeSnapshot({
      reportedBalancePaise: 200_000,
      unpaidBillsIncludedPaise: 0,
      cycleGoalCommitmentState: 'already_outside',
      plannedGoalCommitmentPaise: 0,
      billItems: [],
    }),
    cashWithdrawals: [],
    smsWaiting: [],
    smsAnswered: [],
    goalContributions: [],
  });
  expect(belowFloor?.status.effectiveSpendLeft).toBe(200_000);
  expect(belowFloor?.status.daily).toBe(11_700);
});

test('reconciles pre/post spends, bill settlement, ATM scopes, CC swipes, refunds, and goal ledger cashImpact without double counting', async () => {
  const t0 = Date.UTC(2026, 11, 21, 9, 0);
  const spends: Spend[] = [
    // Pre-snapshot (same day before t0) + explicitly marked includedInSnapshotId -> never deducted from funds
    {
      id: 1,
      amountPaise: 100_000,
      bucketName: 'Spend',
      bucketKind: 'spend',
      category: 'food',
      note: 'Pre morning coffee',
      spentOn: '2026-12-21',
      createdAtEpochMs: t0 - 60_000,
      source: 'manual',
      paymentMethod: 'upi',
    },
    {
      id: 2,
      amountPaise: 50_000,
      bucketName: 'Spend',
      bucketKind: 'spend',
      category: 'food',
      note: 'Backdated flagged included',
      spentOn: '2026-12-22',
      includedInSnapshotId: 1,
      source: 'manual',
      paymentMethod: 'upi',
    },
    // Post-snapshot UPI spend (₹400) and CC swipe (₹600)
    {
      id: 3,
      amountPaise: 40_000,
      bucketName: 'Spend',
      bucketKind: 'spend',
      category: 'food',
      note: 'Dinner UPI',
      spentOn: '2026-12-22',
      createdAtEpochMs: t0 + 60_000,
      source: 'manual',
      paymentMethod: 'upi',
    },
    {
      id: 4,
      amountPaise: 60_000,
      bucketName: 'Spend',
      bucketKind: 'spend',
      category: 'travel',
      note: 'Cab CC',
      spentOn: '2026-12-22',
      createdAtEpochMs: t0 + 120_000,
      source: 'sms',
      paymentMethod: 'credit_card',
    },
  ];
  const smsAnswered: SmsItem[] = [
    // Pre-snapshot debit referenced by post-snapshot ₹200 refund -> credits ₹200 back
    {
      id: 10,
      direction: 'debit',
      kind: 'normal',
      amountPaise: 20_000,
      counterparty: 'HDFC',
      accountLast4: '1234',
      sentOn: '2026-12-20',
      sentAtEpochMs: t0 - 86_400_000,
      status: 'done',
      spend: null,
      incomeSourceId: null,
    },
    {
      id: 11,
      direction: 'credit',
      kind: 'refund',
      amountPaise: 20_000,
      counterparty: 'HDFC',
      accountLast4: '1234',
      sentOn: '2026-12-21',
      sentAtEpochMs: t0 + 180_000,
      status: 'done',
      spend: null,
      incomeSourceId: null,
      matchedId: 10,
    },
    // Post-snapshot debit cancelled by reversal -> should NOT double-credit
    {
      id: 12,
      direction: 'debit',
      kind: 'normal',
      amountPaise: 30_000,
      counterparty: 'HDFC',
      accountLast4: '1234',
      sentOn: '2026-12-21',
      sentAtEpochMs: t0 + 190_000,
      status: 'cancelled',
      spend: null,
      incomeSourceId: null,
    },
    {
      id: 13,
      direction: 'credit',
      kind: 'reversal',
      amountPaise: 30_000,
      counterparty: 'HDFC',
      accountLast4: '1234',
      sentOn: '2026-12-21',
      sentAtEpochMs: t0 + 200_000,
      status: 'done',
      spend: null,
      incomeSourceId: null,
      matchedId: 12,
    },
  ];
  const atm: SmsItem[] = [
    {
      id: 20,
      direction: 'debit',
      kind: 'normal',
      instrument: 'atm',
      amountPaise: 100_000,
      counterparty: 'ATM',
      accountLast4: '1234',
      sentOn: '2026-12-21',
      sentAtEpochMs: t0 + 300_000,
      status: 'wallet',
      spend: null,
      incomeSourceId: null,
    },
  ];
  const goalContributions: GoalContribution[] = [
    // ₹500 moved outside scope after t0 (e.g. transferred to external mutual fund)
    {
      id: 30,
      goalId: 1,
      goalName: 'Emergency fund',
      cycleId: 10,
      type: 'contribution',
      source: 'manual',
      cashImpact: 'outside_scope',
      deltaPaise: 50_000,
      balanceAfterPaise: 50_000,
      occurredOn: '2026-12-22',
      occurredAtEpochMs: t0 + 400_000,
      recordedOn: '2026-12-22',
      recordedAtEpochMs: t0 + 400_000,
      note: null,
      sourceRef: null,
      reversedEntryId: null,
    },
  ];
  // Snapshot: ₹15,000 reported, bill paid manually after t0 (so unpaid=0, paid_after_snapshot bill=₹2,500)
  const snap = makeSnapshot({
    asOfEpochMs: t0,
    unpaidBillsIncludedPaise: 0,
    billItems: [
      {
        id: 1,
        snapshotId: 1,
        fixedCostId: 2,
        nameSnapshot: 'Electricity',
        dueAmountPaise: 250_000,
        status: 'paid_after_snapshot',
        settledSpendId: null,
        updatedAtEpochMs: t0 + 500_000,
      },
    ],
  });

  // In bank_plus_cash: ATM is internal (₹0 outflow).
  // AdjustedFunds = 15000 + 200 (refund) - 400 (UPI) - 2500 (paid bill) - 500 (outside_scope goal) - 600 (CC) = 11200
  // Remaining goal commitment = 5000 - 500 (cycleNetSaved) = 4500 -> FundedCapacity = 11200 - 4500 = 6700
  const plusCash = await computeCycleAccounting({
    math,
    cycle: CYCLE,
    fullMonthSpend: 2_083_800,
    changes: [VERSION],
    carriedIn: 0,
    shortfall: 0,
    spends,
    daysLeft: 17,
    todayIso: '2026-12-22',
    plannedGoalPool: 500_000,
    cycleNetSaved: 50_000,
    snapshot: snap,
    cashWithdrawals: atm,
    smsWaiting: [],
    smsAnswered,
    goalContributions,
  });
  expect(plusCash?.status.spentTotal).toBe(250_000); // ₹1,000 + ₹500 + ₹400 + ₹600
  expect(plusCash?.status.adjustedFunds).toBe(1_120_000);
  expect(plusCash?.status.remainingGoalCommitment).toBe(450_000);
  expect(plusCash?.status.fundedCapacity).toBe(670_000);
  expect(plusCash?.status.effectiveSpendLeft).toBe(670_000);

  // In bank_only: ATM ₹1,000 leaves bank scope -> fundedCapacity drops to ₹5,700
  const bankOnly = await computeCycleAccounting({
    math,
    cycle: CYCLE,
    fullMonthSpend: 2_083_800,
    changes: [VERSION],
    carriedIn: 0,
    shortfall: 0,
    spends,
    daysLeft: 17,
    todayIso: '2026-12-22',
    plannedGoalPool: 500_000,
    cycleNetSaved: 50_000,
    snapshot: makeSnapshot({ ...snap, scope: 'bank_only' }),
    cashWithdrawals: atm,
    smsWaiting: [],
    smsAnswered,
    goalContributions,
  });
  expect(bankOnly?.status.adjustedFunds).toBe(1_020_000);
  expect(bankOnly?.status.fundedCapacity).toBe(570_000);
});

test('assessSnapshotFreshness flags 7+ day age, pending SMS debits, and partial/waiting salary', () => {
  const t0 = Date.UTC(2026, 11, 10, 9, 0);
  const snap = makeSnapshot({ asOfDate: '2026-12-10', asOfEpochMs: t0 });
  expect(
    assessSnapshotFreshness({
      snapshot: snap,
      todayIso: '2026-12-12',
      smsWaiting: [],
      cycle: CYCLE,
    }),
  ).toEqual({
    hasSnapshot: true,
    isStaleByAge: false,
    ageDays: 2,
    pendingSmsCount: 0,
    waitingIncome: false,
    isStale: false,
  });

  const stale = assessSnapshotFreshness({
    snapshot: snap,
    todayIso: '2026-12-18',
    smsWaiting: [
      {
        id: 99,
        direction: 'debit',
        kind: 'normal',
        amountPaise: 10_000,
        counterparty: 'HDFC',
        accountLast4: '1234',
        sentOn: '2026-12-10',
        sentAtEpochMs: t0 + 10_000,
        status: 'pending',
        spend: null,
        incomeSourceId: null,
      },
    ],
    cycle: { ...CYCLE, waitingForRest: true },
  });
  expect(stale).toEqual({
    hasSnapshot: true,
    isStaleByAge: true,
    ageDays: 8,
    pendingSmsCount: 1,
    waitingIncome: true,
    isStale: true,
  });
});
