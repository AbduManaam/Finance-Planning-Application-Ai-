import { useMemo } from 'react';
import {
  buildCalendarEvents,
  type CalendarEvent,
} from '../../../domain/calendar';
import { isoDay, monthAfter, payDateOfMonth } from '../../../domain/cycle';
import { computeHomeStreak, type HomeStreak } from '../../../domain/streak';
import { usePlan } from './usePlan';
import { useHome, type Spend } from './useHome';

export type { CalendarEvent, HomeStreak };

export function useDailyMint() {
  const plan = usePlan();
  const home = useHome();
  const todayIso = isoDay(plan.today);

  const streak = useMemo<HomeStreak>(
    () =>
      computeHomeStreak({
        todayIso,
        cycleStart: home.cycle?.start ?? null,
        withinBudget: home.spent <= home.spendMonth,
        spends: home.spends,
      }),
    [todayIso, home.cycle?.start, home.spent, home.spendMonth, home.spends],
  );

  const getMonthGrid = (offset: number) => {
    const ym = monthAfter(todayIso, offset);
    const from = `${ym}-01`;
    const endDay = payDateOfMonth(from, 31);
    const year = Number(ym.slice(0, 4));
    const monthIndex = Number(ym.slice(5, 7)) - 1;
    const daysInMonth = Number(endDay.slice(8, 10));
    const first = new Date(year, monthIndex, 1);
    const mondayFirstOffset = (first.getDay() + 6) % 7;
    const events = buildCalendarEvents({
      from,
      to: endDay,
      incomes: plan.incomes,
      fixedCosts: plan.costs,
    });
    const eventDays = new Set(events.map(e => Number(e.date.slice(8, 10))));
    const todayDay =
      todayIso.slice(0, 7) === ym ? Number(todayIso.slice(8, 10)) : null;
    return {
      ym,
      year,
      monthIndex,
      daysInMonth,
      mondayFirstOffset,
      todayDay,
      events,
      eventDays,
    };
  };

  const recentCycleCosts = useMemo(() => plan.costs, [plan.costs]);

  const spendById = (id: number): Spend | null =>
    home.spends.find(sp => sp.id === id) ?? null;

  return {
    plan,
    home,
    todayIso,
    streak,
    getMonthGrid,
    recentCycleCosts,
    spendById,
  };
}
