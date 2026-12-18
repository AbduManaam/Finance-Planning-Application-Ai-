/**
 * The assistant's intent router (L0, docs/app-spec.md §7.6): matches a typed
 * question to one of the fixed intents of docs/ask-question-templates.md.
 * It reads words and amounts only; every number in an answer comes from the
 * engine (FR-55, FR-57).
 */

/**
 * Every intent of the founder's 30 questions (docs/ask-question-templates.md),
 * plus the advice refusal (FR-60) and unknown. answer.ts has one handler for
 * each (a complete table, checked by the compiler).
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

export interface Question {
  intent: Intent;
  /** The amount asked about, in paise. */
  amount?: number;
  /** The goal named in the question, as the user saved it. */
  goal?: string;
  /** A spending category named (food, travel, …): review.bucket_month. */
  category?: string;
  /** A calendar month named, 1–12 ("by September"): goal.what_if_date. */
  month?: number;
  /** A standard rule named ("50-30-20", "6 jars"): plan.what_if_rule. */
  rule?: 'r50' | 'r75' | 'r80' | 'jars';
  /** The fixed cost named ("rent", "EMI"): plan.what_if_fixed. */
  cost?: string;
  /** How late, in days ("by a week" = 7): plan.what_if_late_salary. */
  days?: number;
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
  /शेयर|म्यूचुअल|सोना|चांदी|टैक्स|लोन|बीमा|क्रिप्टो|निवेश/,
];

const AFFORD =
  /\bafford\b|\bbuy\b|\bpurchase\b|\bcan i (pay|spend|get)\b|\bif i pay\b|\bvaang|\bvang|\bkhareed|\bkharid|വാങ്ങ|താങ്ങ|പറ്റുമോ|കഴിയുമോ|खरीद|ले सकते|ले सकता|चलेगा/;
const PER_DAY =
  /\ba day\b|\bper day\b|\bdaily\b|\bevery day\b|ദിവസം|रोज़|प्रतिदिन/;
const PER_MONTH =
  /\bemi\b|\bevery month\b|\ba month\b|\bper month\b|\bmonthly\b|മാസം|महीना|महीने|ईएमआई/;
const TO_GOAL = /\b(to|into|towards?) (my |the )?[a-z ]*goal\b/;
const TODAY = /\btoday\b|\binnu\b|\baaj\b|ഇന്ന്|आज/;
const WEEK = /\bweek\b|\bweekly\b|ആഴ്ച|सप्ताह|हफ्ता|हफ़्ता/;
const SALARY =
  /\bsalary\b|\bpay ?day\b|\bshambalam\b|\bvetan\b|\bpagar\b|ശമ്പള|वेतन|सैलरी|तनख्वाह/;
const BILL =
  /\bbills?\b|\bemi\b|\brent\b|\bdue\b|\bkiraya\b|ബിൽ|വാടക|बिल|किराया/;
const GOAL_WORD = /\bgoals?\b|\blakshya|ലക്ഷ്യ|लक्ष्य/;
const WHEN =
  /\bwhen\b|\bready\b|\bdate\b|\breach\b|\beppo|\bkab\b|എപ്പോൾ|എന്ന്|കഴിയും|कब|तारीख/;
const MORE_NEEDED =
  /\bhow much more\b|\bneed\b|\bremaining\b|\bstill\b|\bleft\b|\bbaaki\b|\bkitna\b|ബാക്കി|വേണം|ഇനി|कितना|बाकी/;
const MONTH_NAME =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/;
const CATEGORY =
  /\b(food|eating out|travel|shopping|health|groceries|fuel|petrol)\b|ഭക്ഷണ|യാത്ര|ഷോപ്പിങ്|ആരോഗ്യ|खाना|भोजन|यात्रा|खरीदारी|सेहत/;
const SPENT_MONTH =
  /\b(have|did) i spen[dt]\b|\bspent (this|so far)\b|\bthis month\b|\bso far\b|\bchelav|\bkharch|ചെലവാക്കി|ചെലവായി|खर्च/;
const SPEND_LEFT =
  /\b(spend|spending) bucket\b|\bleft\b|\bremaining\b|ബാക്കി|बचा|बाकी/;
const CAN_SPEND =
  /\bcan i spend\b|\bsafe to spend\b|\bspend today\b|\bhow much (can|to) spend\b|\bchelavakkam\b|ചെലവാക്കാം|സുരക്ഷിത|खर्च कर/;

type Rule = [Intent, (q: string, goal: string | undefined) => boolean];

/** Questions without an amount, in order: the first match wins. */
const RULES: Rule[] = [
  [
    'alert.over_budget',
    q => /\bover ?budget\b|\boverspen|\bover the limit\b/.test(q),
  ],
  ['review.streak', q => /\bstreak\b/.test(q)],
  ['review.subscriptions', q => /\bsubscriptions?\b/.test(q)],
  ['review.last_month', q => /\blast month\b|കഴിഞ്ഞ മാസ|पिछले महीने/.test(q)],
  ['review.yesterday', q => /\byesterday\b|ഇന്നലെ|कल/.test(q)],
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
  ['bucket.saved_mtd', q => /\bsaved\b|സേവ് ചെയ്ത|ബക്കറ്റ്|बचाया|बचत/.test(q)],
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
  const q = text
    .normalize('NFC')
    .replace(/[൦-൯]/g, d => String(d.charCodeAt(0) - 0x0d66))
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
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
  const intent = rule[0];
  const out: Question = { intent, ...named };
  switch (intent) {
    case 'plan.what_if_rule': {
      // "50-30-20" names a rule, not an amount.
      const r = ruleIn(q);
      return r === null ? out : { ...out, rule: r };
    }
    case 'review.bucket_month': {
      const c = CATEGORY.exec(q);
      return c === null ? out : { ...out, category: categoryKey(c[0]) };
    }
    case 'goal.what_if_date': {
      const m = MONTH_NAME.exec(q);
      return m === null ? out : { ...out, month: MONTHS.indexOf(m[1]) + 1 };
    }
    case 'plan.what_if_fixed': {
      const c = /\b(rent|emi|bills?|power|phone|wifi|internet)\b|വാടക/.exec(q);
      return {
        ...out,
        ...(amount !== null ? { amount } : {}),
        ...(c !== null ? { cost: c[0] } : {}),
      };
    }
    case 'plan.what_if_late_salary':
      return { ...out, days: lateDays(q) };
    default:
      return amount !== null ? { ...out, amount } : out;
  }
}

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

function ruleIn(q: string): Question['rule'] | null {
  if (/\bjars?\b/.test(q)) {
    return 'jars';
  }
  const m = /\b(\d{2})[-·/ ](\d{2})(?:[-·/ ](\d{2}))?\b/.exec(q);
  switch (m === null ? '' : [m[1], m[2], m[3]].filter(Boolean).join('-')) {
    case '50-30-20':
      return 'r50';
    case '75-15-10':
      return 'r75';
    case '80-20':
      return 'r80';
    default:
      return null;
  }
}

/** Category words as the spend sheet saves them (food, travel, …). */
function categoryKey(word: string): string {
  if (/eating out|groceries|ഭക്ഷണ|खाना|भोजन/.test(word)) {
    return 'food';
  }
  if (/fuel|petrol|യാത്ര|यात्रा/.test(word)) {
    return 'travel';
  }
  if (/ഷോപ്പിങ്|खरीदारी/.test(word)) {
    return 'shopping';
  }
  if (/ആരോഗ്യ|सेहत/.test(word)) {
    return 'health';
  }
  return word;
}

/** "by a week" → 7, "3 days" → 3, "2 weeks" → 14; a week when unsaid. */
function lateDays(q: string): number {
  const d = /\b(\d{1,2}) days?\b/.exec(q);
  if (d !== null) {
    return Number(d[1]);
  }
  const w = /\b(\d) weeks?\b/.exec(q);
  return w !== null ? Number(w[1]) * 7 : 7;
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
  const norm = q
    .replace(/[൦-൯]/g, d => String(d.charCodeAt(0) - 0x0d66))
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966));
  const m =
    /(?:₹|\brs\.?|\binr)?\s*(\d[\d,]*)(?:\.(\d+))?\s*(k|thousand|lakhs?|l)?\b/.exec(
      norm,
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
