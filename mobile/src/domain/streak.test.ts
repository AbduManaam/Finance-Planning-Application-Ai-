import { computeHomeStreak } from './streak';

const spend = (id: number, spentOn: string) => ({
  id,
  amountPaise: 10000,
  bucketName: 'Spend',
  bucketKind: 'spend' as const,
  category: 'food',
  note: null,
  spentOn,
  source: 'manual' as const,
});

test('counts consecutive spend-logging days up to today or yesterday and cycle on-track days', () => {
  expect(
    computeHomeStreak({
      todayIso: '2026-12-10',
      cycleStart: '2026-12-01',
      withinBudget: true,
      spends: [
        spend(1, '2026-12-10'),
        spend(2, '2026-12-09'),
        spend(3, '2026-12-08'),
        spend(4, '2026-12-05'),
      ],
    }),
  ).toEqual({ loggingDays: 3, onTrackDays: 10 });

  expect(
    computeHomeStreak({
      todayIso: '2026-12-10',
      cycleStart: '2026-12-01',
      withinBudget: false,
      spends: [spend(1, '2026-12-09'), spend(2, '2026-12-08')],
    }),
  ).toEqual({ loggingDays: 2, onTrackDays: 0 });
});

test('two entries in a day count once and a missed full day resets the streak', () => {
  const input = {
    cycleStart: '2026-12-15',
    withinBudget: true,
    spends: [
      spend(1, '2026-12-31'),
      spend(2, '2027-01-01'),
      spend(3, '2027-01-01'),
    ],
  };
  expect(
    computeHomeStreak({ ...input, todayIso: '2027-01-01' }).loggingDays,
  ).toBe(2);
  expect(
    computeHomeStreak({ ...input, todayIso: '2027-01-03' }).loggingDays,
  ).toBe(0);
});
