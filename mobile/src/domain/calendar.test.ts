import { buildCalendarEvents } from './calendar';

test('lists monthly paydays and monthly + anchored non-monthly bills sorted by date', () => {
  const events = buildCalendarEvents({
    from: '2026-12-01',
    to: '2027-01-31',
    incomes: [
      {
        id: 1,
        type: 'salary',
        name: 'Salary',
        amountPaise: 4_500_000,
        frequency: 'monthly',
        payDay: 1,
        minimumPaise: null,
        paysFixedCosts: true,
      },
    ],
    fixedCosts: [
      {
        id: 10,
        preset: 'rent',
        name: 'Rent',
        amountPaise: 1_200_000,
        dueDay: 5,
        repeatMonths: 1,
        paidFromIncomeId: 1,
        endsOnEpochDay: null,
        nextDueYearMonth: null,
      },
      {
        id: 11,
        preset: 'insurance',
        name: 'Health cover',
        amountPaise: 800_000,
        dueDay: 18,
        repeatMonths: 12,
        paidFromIncomeId: 1,
        endsOnEpochDay: null,
        nextDueYearMonth: 202701,
      },
    ],
  });

  expect(events.map(e => `${e.date} ${e.kind} ${e.name}`)).toEqual([
    '2026-12-01 payday Salary',
    '2026-12-05 bill Rent',
    '2027-01-01 payday Salary',
    '2027-01-05 bill Rent',
    '2027-01-18 bill Health cover',
  ]);
});

test('a payday and bill on the 31st share the last day of a leap February', () => {
  const events = buildCalendarEvents({
    from: '2028-02-01',
    to: '2028-02-29',
    incomes: [
      {
        id: 5,
        type: 'salary',
        name: 'Salary',
        amountPaise: 100_000,
        frequency: 'monthly',
        payDay: 31,
        minimumPaise: null,
        paysFixedCosts: true,
      },
    ],
    fixedCosts: [
      {
        id: 5,
        preset: 'rent',
        name: 'Rent',
        amountPaise: 10_000,
        dueDay: 31,
        repeatMonths: 1,
        paidFromIncomeId: 5,
        endsOnEpochDay: null,
        nextDueYearMonth: null,
      },
    ],
  });
  expect(events.map(event => [event.kind, event.date])).toEqual([
    ['payday', '2028-02-29'],
    ['bill', '2028-02-29'],
  ]);
});
