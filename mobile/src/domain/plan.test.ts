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
