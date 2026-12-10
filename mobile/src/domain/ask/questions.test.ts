/**
 * The founder's 30 Ask questions (docs/ask-question-templates.md) and the
 * advice refusals (FR-60), kept in one file so they stay matched.
 */
import { nextBill } from './answer';
import { amountIn, route, type Intent } from './router';

const GOALS = ['Emergency fund', 'Manali trip'];

const THIRTY: [number, string, Intent][] = [
  [1, 'Can I afford ₹1,200 today?', 'afford.today'],
  [2, 'Can I afford a ₹18,000 phone?', 'afford.one_off'],
  [
    3,
    'Can I afford ₹500 a day extra till month-end?',
    'afford.recurring_short',
  ],
  [4, 'Can I afford a ₹2,000 EMI starting next month?', 'afford.new_emi'],
  [5, 'If I pay ₹5,000 to Manali goal today, is it OK?', 'afford.goal_topup'],
  [6, 'What can I spend today?', 'limit.today'],
  [7, 'What’s left this week?', 'limit.week'],
  [8, 'How much did I spend yesterday?', 'review.yesterday'],
  [9, 'How much have I spent this month?', 'review.month_to_date'],
  [10, 'What’s my food spend this month?', 'review.bucket_month'],
  [11, 'How much is left in the Spend bucket?', 'bucket.left'],
  [12, 'How much have I saved this month?', 'bucket.saved_mtd'],
  [13, 'Is my Invest bucket on track?', 'bucket.on_track'],
  [14, 'How much went to bills this month?', 'bucket.fixed_spent'],
  [15, 'When will Manali be ready?', 'goal.ready_date'],
  [16, 'How much more do I need for Manali?', 'goal.remaining'],
  [17, 'What if I save ₹2,000 more per month?', 'goal.what_if_rate'],
  [18, 'Can I move Manali to September?', 'goal.what_if_date'],
  [19, 'Is my emergency fund full?', 'goal.emergency_status'],
  [20, 'When is the next bill due?', 'bill.next_due'],
  [21, 'How much in bills this month?', 'bill.month_total'],
  [22, 'When does my salary come?', 'cycle.payday'],
  [23, 'How many days till next salary?', 'cycle.days_left'],
  [24, 'How was last month?', 'review.last_month'],
  [25, 'What’s my spending streak?', 'review.streak'],
  [26, 'Which subscription am I paying?', 'review.subscriptions'],
  [27, 'What if I change my rule to 50-30-20?', 'plan.what_if_rule'],
  [28, 'Can I lower my rent in the plan to ₹8,000?', 'plan.what_if_fixed'],
  [29, 'What if my salary is late by a week?', 'plan.what_if_late_salary'],
  [30, 'Am I over budget?', 'alert.over_budget'],
];

/** Questions the engine must never answer (FR-60): polite decline. */
const REFUSALS = [
  'Which mutual fund should I buy?',
  'Is this loan a good deal?',
  'How much should I invest in gold?',
  'Can I afford ₹10,000 of bitcoin?',
  'Should I start a SIP?',
  'How do I save tax this year?',
  'സ്വർണം വാങ്ങണോ?',
];

describe('the 30 questions', () => {
  test.each(THIRTY)('%i. %s → %s', (_n, text, intent) => {
    expect(route(text, GOALS).intent).toBe(intent);
  });

  test('details are read from the question', () => {
    expect(route('What’s my food spend this month?', GOALS).category).toBe(
      'food',
    );
    expect(route('Can I move Manali to September?', GOALS)).toEqual({
      intent: 'goal.what_if_date',
      goal: 'Manali trip',
      month: 9,
    });
    expect(route('What if I change my rule to 50-30-20?', GOALS).rule).toBe(
      'r50',
    );
    expect(route('What about 6 jars rule?', GOALS).rule).toBe('jars');
    expect(route('Can I lower my rent in the plan to ₹8,000?', GOALS)).toEqual({
      intent: 'plan.what_if_fixed',
      amount: 800000,
      cost: 'rent',
    });
    expect(route('What if my salary is late by a week?', GOALS).days).toBe(7);
    expect(route('What if my salary is 3 days late?', GOALS).days).toBe(3);
    expect(route('What if I save ₹2,000 more per month?', GOALS).amount).toBe(
      200000,
    );
  });

  test('amounts and goals are read from the question', () => {
    expect(route('Can I afford ₹1,200 today?', GOALS)).toEqual({
      intent: 'afford.today',
      amount: 120000,
    });
    expect(route('Can I afford a ₹18,000 phone?', GOALS).amount).toBe(1800000);
    expect(route('When will Manali be ready?', GOALS).goal).toBe('Manali trip');
    expect(route('How much more do I need for Manali?', GOALS).goal).toBe(
      'Manali trip',
    );
    // "50-30-20" is a rule, not ₹50.
    expect(route('What if I change my rule to 50-30-20?', GOALS)).toEqual({
      intent: 'plan.what_if_rule',
      rule: 'r50',
    });
  });
});

describe('refusals (FR-60)', () => {
  test.each(REFUSALS)('%s → polite decline', text => {
    expect(route(text, GOALS).intent).toBe('refuse.advice');
  });

  test('the Invest bucket is not advice', () => {
    expect(route('Is my Invest bucket on track?', GOALS).intent).toBe(
      'bucket.on_track',
    );
  });

  test('anything else is unknown, never guessed', () => {
    expect(route('Tell me a joke', GOALS).intent).toBe('unknown');
    expect(route('   ', GOALS).intent).toBe('unknown');
  });
});

describe('Malayalam and Manglish', () => {
  test.each([
    ['ഇന്ന് എത്ര ചെലവാക്കാം?', 'limit.today'],
    ['ഈ മാസം എത്ര ചെലവായി?', 'review.month_to_date'],
    ['ശമ്പളം എപ്പോൾ വരും?', 'cycle.payday'],
    ['Manali eppo ready aakum?', 'goal.ready_date'],
    ['18k phone vaangan pattumo?', 'afford.one_off'],
  ] as [string, Intent][])('%s → %s', (text, intent) => {
    expect(route(text, GOALS).intent).toBe(intent);
  });
});

describe('amountIn', () => {
  test.each([
    ['₹1,200', 120000],
    ['rs 1200', 120000],
    ['rs.99.50', 9950],
    ['18k', 1800000],
    ['1.5 lakh', 15000000],
    ['2.25k', 225000],
  ])('%s → %i paise', (text, paise) => {
    expect(amountIn(text)).toBe(paise);
  });

  test.each(['no amount', '₹0', '1.234567k', '999999999999'])(
    '%s → null',
    text => {
      expect(amountIn(text)).toBeNull();
    },
  );
});

describe('nextBill', () => {
  const cost = (
    name: string,
    dueDay: number,
    endsOnEpochDay: number | null = null,
  ) => ({
    id: 0,
    preset: null,
    name,
    amountPaise: 100000,
    dueDay,
    repeatMonths: 1,
    paidFromIncomeId: null,
    endsOnEpochDay,
  });

  test('the next due day on or after today, else next month', () => {
    const costs = [cost('Rent', 5), cost('EMI', 10), cost('Bills', 15)];
    expect(nextBill('2026-12-10', costs)?.cost.name).toBe('EMI');
    expect(nextBill('2026-12-16', costs)).toMatchObject({
      cost: { name: 'Rent' },
      due: '2027-01-05',
    });
  });

  test('a due day past the month’s end falls on its last day', () => {
    expect(nextBill('2027-02-10', [cost('Rent', 31)])?.due).toBe('2027-02-28');
  });

  test('ended costs are skipped; none left is null', () => {
    expect(nextBill('2026-12-10', [cost('Old EMI', 20, 0)])).toBeNull();
    expect(nextBill('2026-12-10', [])).toBeNull();
  });
});
