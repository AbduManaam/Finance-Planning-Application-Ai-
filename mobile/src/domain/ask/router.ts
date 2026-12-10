/**
 * The assistant's intent router (L0, docs/app-spec.md §7.6): matches a typed
 * question to one of the fixed intents of docs/ask-question-templates.md.
 * It reads words and amounts only; every number in an answer comes from the
 * engine (FR-55, FR-57).
 */

/**
 * Every intent of the founder's 30 questions (docs/ask-question-templates.md),
 * plus the advice refusal (FR-60) and unknown. The router knows all of them;
 * `ANSWERED` says which ones have answers yet.
 */
export type Intent =
  | 'afford.today'
  | 'afford.one_off'
  | 'afford.recurring_short'
  | 'afford.new_emi'
  | 'afford.goal_topup'
  | 'limit.today'
  | 'limit.week'
  | 'review.yesterday'
  | 'review.month_to_date'
  | 'review.bucket_month'
  | 'bucket.left'
  | 'bucket.saved_mtd'
  | 'bucket.on_track'
  | 'bucket.fixed_spent'
  | 'goal.ready_date'
  | 'goal.remaining'
  | 'goal.what_if_rate'
  | 'goal.what_if_date'
  | 'goal.emergency_status'
  | 'bill.next_due'
  | 'bill.month_total'
  | 'cycle.payday'
  | 'cycle.days_left'
  | 'review.last_month'
  | 'review.streak'
  | 'review.subscriptions'
  | 'plan.what_if_rule'
  | 'plan.what_if_fixed'
  | 'plan.what_if_late_salary'
  | 'alert.over_budget'
  | 'refuse.advice'
  | 'unknown';

/** The founder's first ten (build order), answered in this batch. */
export const ANSWERED: ReadonlySet<Intent> = new Set<Intent>([
  'afford.today',
  'afford.one_off',
  'limit.today',
  'limit.week',
  'review.month_to_date',
  'bucket.left',
  'goal.ready_date',
  'goal.remaining',
  'bill.next_due',
  'cycle.payday',
  'refuse.advice',
  'unknown',
]);

export interface Question {
  intent: Intent;
  /** The amount asked about, in paise. */
  amount?: number;
  /** The goal named in the question, as the user saved it. */
  goal?: string;
}

/**
 * Investment, tax and legal questions: the assistant never answers them
 * (FR-60, product non-negotiables). Checked first, so "can I afford gold"
 * is refused too.
 */
const ADVICE = [
  /\bmutual funds?\b/,
  /\bwhich (fund|stock|share|scheme|policy)\b/,
  /\bstocks?\b/,
  /\bshare market\b|\bshares\b/,
  /\bsip\b/,
  /\bgold\b|\bsilver\b/,
  /\bcrypto|\bbitcoin\b/,
  /\bnifty\b|\bsensex\b|\bipo\b/,
  /\btax(es)?\b|\bitr\b|\bgst\b/,
  /\binsurance\b/,
  /\bloan\b.*\b(good|deal|worth|take|should)\b/,
  /\bgood deal\b/,
  /\binvest(ing)? in\b/,
  /\b(should|where) (i|to) invest\b/,
  /\blegal\b|\blawyer\b|\bsue\b/,
  /ഓഹരി|സ്വർണ|നികുതി|മ്യൂച്വൽ|ഇൻഷുറൻസ്|ക്രിപ്റ്റോ/,
];

const AFFORD =
  /\bafford\b|\bbuy\b|\bpurchase\b|\bcan i (pay|spend|get)\b|\bif i pay\b|\bvaang|\bvang|വാങ്ങ|താങ്ങ/;
const PER_DAY = /\ba day\b|\bper day\b|\bdaily\b|\bevery day\b/;
const PER_MONTH =
  /\bemi\b|\bevery month\b|\ba month\b|\bper month\b|\bmonthly\b/;
const TO_GOAL = /\b(to|into|towards?) (my |the )?[a-z ]*goal\b/;
const TODAY = /\btoday\b|\binnu\b|ഇന്ന്/;
const WEEK = /\bweek\b|\bweekly\b|ആഴ്ച/;
const SALARY = /\bsalary\b|\bpay ?day\b|\bshambalam\b|ശമ്പള/;
const BILL = /\bbills?\b|\bemi\b|\brent\b|\bdue\b|ബിൽ|വാടക/;
const GOAL_WORD = /\bgoals?\b|ലക്ഷ്യ/;
const WHEN = /\bwhen\b|\bready\b|\bdate\b|\breach\b|\beppo|എപ്പോൾ|എന്ന്/;
const MORE_NEEDED =
  /\bhow much more\b|\bneed\b|\bremaining\b|\bstill\b|\bleft\b|\bbaaki\b|ബാക്കി|വേണം/;
const MONTH_NAME =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/;
const CATEGORY =
  /\b(food|eating out|travel|shopping|health|groceries|fuel|petrol)\b|ഭക്ഷണ/;
const SPENT_MONTH =
  /\b(have|did) i spen[dt]\b|\bspent (this|so far)\b|\bthis month\b|\bso far\b|ചെലവാക്കി|ചെലവായി/;
const SPEND_LEFT = /\b(spend|spending) bucket\b|\bleft\b|\bremaining\b|ബാക്കി/;
const CAN_SPEND =
  /\bcan i spend\b|\bsafe to spend\b|\bspend today\b|\bhow much (can|to) spend\b|ചെലവാക്കാം/;

type Rule = [Intent, (q: string, goal: string | undefined) => boolean];

/** Questions without an amount, in order: the first match wins. */
const RULES: Rule[] = [
  [
    'alert.over_budget',
    q => /\bover ?budget\b|\boverspen|\bover the limit\b/.test(q),
  ],
  ['review.streak', q => /\bstreak\b/.test(q)],
  ['review.subscriptions', q => /\bsubscriptions?\b/.test(q)],
  ['review.last_month', q => /\blast month\b|കഴിഞ്ഞ മാസ/.test(q)],
  ['review.yesterday', q => /\byesterday\b|ഇന്നലെ/.test(q)],
  [
    'plan.what_if_late_salary',
    q => SALARY.test(q) && /\blate\b|\bdelay/.test(q),
  ],
  [
    'plan.what_if_rule',
    q => /\brule\b|\b\d{2}[-·/ ]\d{2}[-·/ ]\d{2}\b/.test(q),
  ],
  [
    'plan.what_if_fixed',
    q => BILL.test(q) && /\b(lower|raise|reduce|increase|change|cut)\b/.test(q),
  ],
  ['goal.emergency_status', q => /\bemergency fund\b/.test(q) && !WHEN.test(q)],
  ['goal.what_if_rate', q => /\bwhat if i save\b|\bsave .*\bmore\b/.test(q)],
  [
    'goal.what_if_date',
    (q, goal) =>
      (goal !== undefined || GOAL_WORD.test(q)) &&
      (/\bmove\b|\bearlier\b|\bsooner\b/.test(q) ||
        (/\bby\b|\bin\b|\bto\b/.test(q) && MONTH_NAME.test(q))),
  ],
  [
    'goal.remaining',
    (q, goal) =>
      (goal !== undefined || GOAL_WORD.test(q)) &&
      MORE_NEEDED.test(q) &&
      !WHEN.test(q),
  ],
  [
    'goal.ready_date',
    (q, goal) => goal !== undefined || (GOAL_WORD.test(q) && WHEN.test(q)),
  ],
  [
    'cycle.days_left',
    q =>
      SALARY.test(q) &&
      /\bhow many days\b|\bdays (till|until|to|before)\b/.test(q),
  ],
  ['cycle.payday', q => SALARY.test(q)],
  ['bucket.on_track', q => /\binvest\b|\bon track\b/.test(q)],
  ['bucket.saved_mtd', q => /\bsaved\b|സേവ് ചെയ്ത/.test(q)],
  [
    'bucket.fixed_spent',
    q => BILL.test(q) && /\bwent to\b|\bpaid\b|\bspent on\b/.test(q),
  ],
  [
    'bill.month_total',
    q => BILL.test(q) && /\bthis month\b|\btotal\b|\bhow much\b/.test(q),
  ],
  ['bill.next_due', q => BILL.test(q)],
  ['review.bucket_month', q => CATEGORY.test(q)],
  ['review.month_to_date', q => SPENT_MONTH.test(q) && !CAN_SPEND.test(q)],
  ['limit.week', q => WEEK.test(q)],
  ['bucket.left', q => SPEND_LEFT.test(q) && !TODAY.test(q)],
  ['limit.today', q => CAN_SPEND.test(q) || TODAY.test(q)],
];

/** Routes a typed question; `goalNames` are the user's saved goals. */
export function route(text: string, goalNames: readonly string[]): Question {
  const q = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (q === '') {
    return { intent: 'unknown' };
  }
  if (ADVICE.some(r => r.test(q))) {
    return { intent: 'refuse.advice' };
  }
  const goal = goalNames.find(name => {
    const n = name.toLowerCase().trim();
    // "Manali trip" is found by "Manali" too.
    const head = n.split(' ')[0];
    return (
      n !== '' && (q.includes(n) || (head.length >= 4 && q.includes(head)))
    );
  });
  const named = goal !== undefined ? { goal } : {};
  const amount = amountIn(q);
  if (amount !== null && AFFORD.test(q)) {
    const intent: Intent =
      TO_GOAL.test(q) || goal !== undefined
        ? 'afford.goal_topup'
        : PER_DAY.test(q)
        ? 'afford.recurring_short'
        : PER_MONTH.test(q)
        ? 'afford.new_emi'
        : TODAY.test(q)
        ? 'afford.today'
        : 'afford.one_off';
    return { intent, amount, ...named };
  }
  const rule = RULES.find(([, test]) => test(q, goal));
  if (rule === undefined) {
    return { intent: 'unknown' };
  }
  // "50-30-20" names a rule, not an amount.
  return amount !== null && rule[0] !== 'plan.what_if_rule'
    ? { intent: rule[0], amount, ...named }
    : { intent: rule[0], ...named };
}

const SCALE: Record<string, number> = {
  k: 3,
  thousand: 3,
  lakh: 5,
  lakhs: 5,
  l: 5,
};

/**
 * The first rupee amount in a question, in paise: "₹1,200", "rs 1200",
 * "18k", "1.5 lakh". Read as digits (no arithmetic on money), like
 * parseRupees; null when there is none or it is not a plain amount.
 */
export function amountIn(q: string): number | null {
  const m =
    /(?:₹|\brs\.?|\binr)?\s*(\d[\d,]*)(?:\.(\d+))?\s*(k|thousand|lakhs?|l)?\b/.exec(
      q,
    );
  if (m === null) {
    return null;
  }
  const whole = m[1].replace(/,/g, '');
  const fraction = m[2] ?? '';
  const zeros = m[3] ? SCALE[m[3]] : 0;
  if (fraction.length > zeros + 2 || whole.length + zeros > 11) {
    return null;
  }
  // Shift the decimal point by the scale, then to paise (two more places).
  const digits = `${whole}${fraction.padEnd(zeros + 2, '0')}`.replace(
    /^0+(?=\d)/,
    '',
  );
  const paise = Number(digits);
  return paise > 0 ? paise : null;
}
