import {
  checkDatedGoals,
  customSharesFromApprox,
  yearMonthIso,
} from './goalCheck';
import { PlanMath } from './plan';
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

test('yearMonthIso formats YYYYMM cleanly', () => {
  expect(yearMonthIso(202706)).toBe('2027-06');
  expect(yearMonthIso(202611)).toBe('2026-11');
});

test('customSharesFromApprox maps whole percents summing to 100 into basis points', () => {
  expect(customSharesFromApprox([58, 15, 27])).toEqual([5800, 1500, 2700]);
  expect(customSharesFromApprox([50, 30])).toBeNull();
  expect(customSharesFromApprox([50, 30, 30])).toBeNull();
});

test('checkDatedGoals ignores zero-based plans and goals without target dates', async () => {
  const math = new PlanMath(recordedEngine());
  expect(
    await checkDatedGoals({
      math,
      start: '2026-11',
      goals: ARJUN.goals,
      toPlan: 2700000,
      current: { id: 'zero' },
      candidates: [],
      daysInCycle: 30,
      floor: 20000,
    }),
  ).toEqual([]);

  expect(
    await checkDatedGoals({
      math,
      start: '2026-11',
      goals: ARJUN.goals.map(g => ({ ...g, targetYearMonth: null })),
      toPlan: 2700000,
      current: {
        id: 'r75',
        buckets: [
          { name: 'Spend', kind: 'spend', bp: 7500 },
          { name: 'Invest', kind: 'invest', bp: 1500 },
          { name: 'Save', kind: 'save', bp: 1000 },
        ],
      },
      candidates: [],
      daysInCycle: 30,
      floor: 20000,
    }),
  ).toEqual([]);
});
