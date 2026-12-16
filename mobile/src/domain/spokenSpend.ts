import { amountIn } from './ask/router';

/** The Add spend sheet's categories (FR-25). */
export type SpendCategory =
  | 'food'
  | 'travel'
  | 'shopping'
  | 'bills'
  | 'health'
  | 'other';

/** How a spoken or typed spend was paid (FR-26). */
export type PaymentMethod = 'cash' | 'upi';

/** What was heard, to fill the Add spend sheet; the user still taps Add (FR-26). */
export interface SpokenSpend {
  /** Paise, read as digits; null when no amount was heard. */
  amountPaise: number | null;
  /** What it was for, as said: "tea", "bus to Kochi". */
  note: string | null;
  category: SpendCategory | null;
  /** "from Save" or "from Invest"; null means the usual Spend bucket. */
  bucket: 'save' | 'invest' | null;
  /** "cash" or "upi"; null when not spoken. */
  paymentMethod: PaymentMethod | null;
}

/** Payment method words, English and Malayalam. */
const UPI_WORDS =
  /\b(?:by|via|using|through|with|on|in)?\s*(?:upi|gpay|google\s*pay|phonepe|paytm|bhim)\b|യുപിഐ|ജിപേ|ഫോൺപേ|പേടിഎം/;
const CASH_WORDS = /\b(?:by|in|with|using)?\s*cash\b|ക്യാഷ്|പണമായി/;
const PAYMENT_FILLER =
  /\b(?:by|via|using|through|with|on|in)?\s*(?:upi|gpay|google\s*pay|phonepe|paytm|bhim|cash)\b|യുപിഐ(\s*വഴി)?|ജിപേ(\s*വഴി)?|ഫോൺപേ(\s*വഴി)?|പേടിഎം(\s*വഴി)?|ക്യാഷ്(\s*ആയി)?|പണമായി/g;

/** Words that name a category, English then Malayalam (first match wins). */
const CATEGORY_WORDS: [SpendCategory, RegExp][] = [
  [
    'food',
    /\b(tea|chai|coffee|lunch|dinner|breakfast|food|snacks?|meals?|hotel|restaurant|biriyani|biryani|juice|swiggy|zomato)\b|ചായ|കാപ്പി|ഊണ്|ഭക്ഷണ|ബിരിയാണി|ജ്യൂസ്/,
  ],
  [
    'travel',
    /\b(bus|auto|taxi|cab|uber|ola|rapido|train|metro|petrol|diesel|fuel|parking|ticket)\b|ബസ്|ഓട്ടോ|ടാക്സി|ട്രെയിൻ|പെട്രോൾ/,
  ],
  [
    'bills',
    /\b(bills?|recharge|electricity|current|water|wifi|internet|gas|cylinder)\b|ബിൽ|റീചാർജ്|കറന്റ്/,
  ],
  [
    'health',
    /\b(medicines?|tablets?|doctor|hospital|clinic|pharmacy|medical)\b|മരുന്ന്|ഡോക്ടർ|ആശുപത്രി/,
  ],
  [
    'shopping',
    /\b(shirt|dress|clothes|shoes|amazon|flipkart|myntra|groceries|grocery|vegetables|supermarket|shopping)\b|ഷർട്ട്|ഡ്രസ്|പച്ചക്കറി|സാധനങ്ങൾ/,
  ],
];

/** Filler around the item: verbs, currency words, "from Save". */
const FILLER =
  /\b(i|have|just|spent|spend|paid|pay|gave|bought|buy|rupees?|rs\.?|inr|from (my )?(save|savings|invest|investments?|spend)( bucket)?)\b|₹|ചെലവാക്കി|ചെലവായി|കൊടുത്തു|വാങ്ങി|രൂപ(യ്ക്ക്|ക്ക്)?/g;

/** Reads a spoken spend: "Spent 200 on tea by UPI", "ചായയ്ക്ക് 30 രൂപ". */
export function parseSpokenSpend(text: string): SpokenSpend {
  const q = text
    .normalize('NFC')
    .replace(/[൦-൯]/g, d => String(d.charCodeAt(0) - 0x0d66))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  const amountPaise = amountIn(q);
  const category = CATEGORY_WORDS.find(([, re]) => re.test(q))?.[0] ?? null;
  const bucket = /\bfrom (my )?(save|savings)\b/.test(q)
    ? 'save'
    : /\bfrom (my )?(invest|investments?)\b/.test(q)
    ? 'invest'
    : null;
  const paymentMethod: PaymentMethod | null = UPI_WORDS.test(q)
    ? 'upi'
    : CASH_WORDS.test(q)
    ? 'cash'
    : null;

  // The item: what follows "on"/"for"/"at", else what is left of the words.
  const after = /\b(?:on|for|at)\s+(.+)$/.exec(q);
  const rest = (after ? after[1] : q)
    .replace(FILLER, ' ')
    .replace(PAYMENT_FILLER, ' ')
    .replace(/(?:₹\s*)?\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|lakhs?)?\b/g, ' ')
    .replace(/\b(on|for|at)\b/g, ' ')
    .replace(/[.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    amountPaise,
    note: rest === '' ? null : rest,
    category,
    bucket,
    paymentMethod,
  };
}
