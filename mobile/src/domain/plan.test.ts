import { PlanMath, daysInMonth, monthOf } from './plan';
import { recordedEngine } from '../test/fakeEngine';
import { ARJUN } from '../test/fakeStore';

jest.mock('../core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: { call: jest.fn(), contractVersion: () => 1 },
}));
jest.mock('../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: { call: jest.fn(), onChanged: jest.fn() },
}));

jest.setTimeout(30000);

const math = new PlanMath(recordedEngine());
const NOV_15 = new Date(2026, 10, 15);

test('month helpers', () => {
  expect(monthOf(NOV_15)).toBe('2026-11');
  expect(daysInMonth(NOV_15)).toBe(30);
  expect(daysInMonth(new Date(2027, 1, 1))).toBe(28);
});

test('base: Arjun has ₹27,000 to plan and a ₹54,000 emergency fund', async () => {
  const r = await math.base(ARJUN.incomes, ARJUN.fixedCosts);
  expect(r).toEqual({
    ok: true,
    value: {
      income: 4500000,
      monthlyFixed: 1800000,
      toPlan: 2700000,
      emergencyFund: 5400000,
    },
  });
});

test('base: no income is not a plan', async () => {
  expect(await math.base([], ARJUN.fixedCosts)).toEqual({
    ok: false,
    error: { kind: 'no_income' },
  });
});

test('summary: 75·15·10 gives ₹675 a day and Jun / Dec 2027 (CLAUDE.md)', async () => {
  const rules = await math.standardRules();
  const r75 = rules!.find(r => r.id === 'r75')!;
  const r = await math.summary(2700000, r75, ARJUN.goals, NOV_15);
  if (!r.ok) {
    throw new Error(JSON.stringify(r.error));
  }
  expect(r.value.spend).toEqual({ month: 2025000, week: 472500, day: 67500 });
  expect(r.value.setAside.month).toBe(675000);
  expect(r.value.goals.map(g => g.readyBy)).toEqual(['2027-06', '2027-12']);
});

test('zeroBased: reports what is left until ₹0, negative when over', async () => {
  expect(await math.zeroBased(2700000, [])).toEqual({
    complete: false,
    left: 2700000,
  });
  expect(
    await math.zeroBased(2700000, [
      { name: 'Too much', kind: 'spend', amount: 3000000 },
    ]),
  ).toEqual({ complete: false, left: -300000 });
  expect(
    await math.zeroBased(2700000, [
      { name: 'Rent buffer', kind: 'save', amount: 2700000 },
    ]),
  ).toEqual({ complete: true, totals: { spend: 0, invest: 0, save: 2700000 } });
});

test('cycleIncome: resolves ₹38k lower, ₹50k goals/spend/ignore, and ₹15k shortfall in Go (FR-39, FR-40)', async () => {
  const rules = await math.standardRules();
  const r75 = rules!.find(r => r.id === 'r75')!;

  const lower = await math.cycleIncome({
    expectedIncome: 4500000,
    actualIncome: 3800000,
    costs: ARJUN.fixedCosts,
    rule: r75,
    daysInCycle: 30,
  });
  expect(lower).toEqual({
    ok: true,
    value: expect.objectContaining({
      kind: 'lower',
      expected: 4500000,
      actual: 3800000,
      monthlyFixed: 1800000,
      toPlan: 2000000,
      shortBy: 700000,
      totals: { spend: 1500000, invest: 300000, save: 200000 },
      spend: { month: 1500000, week: 350000, day: 50000 },
      goalsPerMonth: 500000,
    }),
  });

  const extraGoals = await math.cycleIncome({
    expectedIncome: 4500000,
    actualIncome: 5000000,
    costs: ARJUN.fixedCosts,
    rule: r75,
    daysInCycle: 30,
    bonusChoice: 'goals',
  });
  expect(extraGoals).toEqual({
    ok: true,
    value: expect.objectContaining({
      kind: 'extra',
      extra: 500000,
      totals: { spend: 2025000, invest: 405000, save: 770000 },
      spend: { month: 2025000, week: 472500, day: 67500 },
      goalsPerMonth: 1175000,
    }),
  });

  const extraSpend = await math.cycleIncome({
    expectedIncome: 4500000,
    actualIncome: 5000000,
    costs: ARJUN.fixedCosts,
    rule: r75,
    daysInCycle: 30,
    bonusChoice: 'spend',
  });
  expect(extraSpend).toEqual({
    ok: true,
    value: expect.objectContaining({
      kind: 'extra',
      totals: { spend: 2525000, invest: 405000, save: 270000 },
      spend: { month: 2525000, week: 588700, day: 84100 },
      goalsPerMonth: 675000,
    }),
  });

  const extraIgnore = await math.cycleIncome({
    expectedIncome: 4500000,
    actualIncome: 5000000,
    costs: ARJUN.fixedCosts,
    rule: r75,
    daysInCycle: 30,
    bonusChoice: 'ignore',
  });
  expect(extraIgnore).toEqual({
    ok: true,
    value: expect.objectContaining({
      kind: 'extra',
      totals: { spend: 2025000, invest: 405000, save: 270000 },
      spend: { month: 2025000, week: 472500, day: 67500 },
      goalsPerMonth: 675000,
    }),
  });

  const shortfall = await math.cycleIncome({
    expectedIncome: 4500000,
    actualIncome: 1500000,
    costs: ARJUN.fixedCosts,
    rule: r75,
    daysInCycle: 30,
  });
  expect(shortfall).toEqual({
    ok: true,
    value: expect.objectContaining({
      kind: 'shortfall',
      shortfall: 300000,
      toPlan: 0,
      totals: { spend: 0, invest: 0, save: 0 },
      spend: { month: 0, week: 0, day: 0 },
      goalsPerMonth: 0,
    }),
  });
});

test('simulateGoalsBreakdown: Task 03 acceptance, duplicates, reorder, completed, zero savings, horizon, schedule & overflow', async () => {
  const mkGoal = (
    id: number,
    name: string,
    targetPaise: number,
    savedPaise: number,
    priority: number,
  ) => ({
    id,
    preset: null,
    name,
    targetPaise,
    savedPaise,
    targetYearMonth: null,
    priority,
  });

  // Acceptance: ₹7,500 Emergency + ₹5,000 Trip at ₹9,500/month from Dec 2026.
  const emergency = mkGoal(101, 'Emergency', 750000, 0, 1);
  const trip = mkGoal(102, 'Trip', 500000, 0, 2);
  const acc = await math.simulateGoalsBreakdown(
    '2026-12',
    [{ from: '2026-12', amount: 950000 }],
    [emergency, trip],
  );
  expect(acc).not.toBeNull();
  expect(acc!.version).toBe(1);
  expect(acc!.horizonReached).toBe(false);
  expect(acc!.goals.map(g => g.readyBy)).toEqual(['2026-12', '2027-01']);
  expect(acc!.months).toEqual([
    {
      month: '2026-12',
      pool: 950000,
      allocated: 950000,
      unallocatedPool: 0,
      allocations: [
        {
          goalIndex: 0,
          goalId: 101,
          goalName: 'Emergency',
          openingSaved: 0,
          plannedContribution: 750000,
          projectedClosing: 750000,
          remaining: 0,
          completed: true,
        },
        {
          goalIndex: 1,
          goalId: 102,
          goalName: 'Trip',
          openingSaved: 0,
          plannedContribution: 200000,
          projectedClosing: 200000,
          remaining: 300000,
          completed: false,
        },
      ],
    },
    {
      month: '2027-01',
      pool: 950000,
      allocated: 300000,
      unallocatedPool: 650000,
      allocations: [
        {
          goalIndex: 0,
          goalId: 101,
          goalName: 'Emergency',
          openingSaved: 750000,
          plannedContribution: 0,
          projectedClosing: 750000,
          remaining: 0,
          completed: true,
        },
        {
          goalIndex: 1,
          goalId: 102,
          goalName: 'Trip',
          openingSaved: 200000,
          plannedContribution: 300000,
          projectedClosing: 500000,
          remaining: 0,
          completed: true,
        },
      ],
    },
  ]);
  expect(emergency.savedPaise).toBe(0);
  expect(trip.savedPaise).toBe(0);

  // Priority reorder flips December contributions.
  const reordered = await math.simulateGoalsBreakdown(
    '2026-12',
    [{ from: '2026-12', amount: 950000 }],
    [trip, emergency],
  );
  expect(
    reordered!.months[0].allocations.map(a => a.plannedContribution),
  ).toEqual([500000, 450000]);
  expect(reordered!.months[1].unallocatedPool).toBe(650000);

  // Duplicate names map distinctly by goalIndex/goalId.
  const dup = await math.simulateGoalsBreakdown(
    '2026-12',
    [{ from: '2026-12', amount: 500000 }],
    [mkGoal(201, 'Trip', 400000, 100000, 1), mkGoal(202, 'Trip', 600000, 0, 2)],
  );
  expect(dup!.months[0].allocations[0]).toMatchObject({
    goalIndex: 0,
    goalId: 201,
    plannedContribution: 300000,
  });
  expect(dup!.months[0].allocations[1]).toMatchObject({
    goalIndex: 1,
    goalId: 202,
    plannedContribution: 200000,
  });

  // Completed goal gets ₹0 and lets next goal receive funds.
  const completed = await math.simulateGoalsBreakdown(
    '2026-12',
    [{ from: '2026-12', amount: 500000 }],
    [mkGoal(301, 'Done', 100000, 150000, 1), mkGoal(302, 'Next', 400000, 0, 2)],
  );
  expect(completed!.goals[0].alreadyReached).toBe(true);
  expect(completed!.months[0].allocations[1].plannedContribution).toBe(400000);
  expect(completed!.months[0].unallocatedPool).toBe(100000);

  // Zero savings & bounded horizon.
  const noSave = await math.simulateGoalsBreakdown(
    '2026-12',
    [{ from: '2026-12', amount: 0 }],
    [mkGoal(401, 'Goal', 1000000, 0, 1)],
    6,
  );
  expect(noSave!.horizonReached).toBe(true);
  expect(noSave!.goals[0].reachable).toBe(false);
  expect(noSave!.months).toHaveLength(6);

  // Schedule step-up across months.
  const stepped = await math.simulateGoalsBreakdown(
    '2026-12',
    [
      { from: '2026-12', amount: 200000 },
      { from: '2027-01', amount: 600000 },
    ],
    [mkGoal(501, 'Trip', 1000000, 0, 1)],
  );
  expect(
    stepped!.months.map(m => [m.month, m.allocated, m.unallocatedPool]),
  ).toEqual([
    ['2026-12', 200000, 0],
    ['2027-01', 600000, 0],
    ['2027-02', 200000, 400000],
  ]);

  // Horizon > 600 rejected cleanly.
  const badHorizon = await math.simulateGoalsBreakdown(
    '2026-12',
    [{ from: '2026-12', amount: 100000 }],
    [mkGoal(401, 'Goal', 1000000, 0, 1)],
    601,
  );
  expect(badHorizon).toBeNull();
});
