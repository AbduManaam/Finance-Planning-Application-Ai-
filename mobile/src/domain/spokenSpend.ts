import type { Language } from '../core/store/types';

/** Detects language from Unicode script first, then common Manglish / Hinglish / English cues. */
export function detectTextLanguage(text: string): Language {
  if (/[\u0D00-\u0D7F]/.test(text)) {
    return 'ml';
  }
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hi';
  }
  const q = text.toLowerCase();
  if (
    /\b(chaya|chaaya|kaappi|kaapi|oonu|roopa|rupa|vazhi|chelav|koduthu|vaangi|evide|ethra|baaki|shambalam|eppo)\b/.test(
      q,
    )
  ) {
    return 'ml';
  }
  if (
    /\b(kharch|rupaye|rupaya|paise|kitna|kitne|bacha|bachat|aaj|mahina|udhar|vetan|pagar|kiraya|dawai|sabzi|khana|nashta)\b/.test(
      q,
    )
  ) {
    return 'hi';
  }
  return 'en';
}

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

/** Payment method words: English, Manglish, Malayalam, and Hindi/Hinglish. */
const UPI_WORDS =
  /\b(?:by|via|using|through|with|on|in)?\s*(?:upi|gpay|google\s*pay|phone\s*pe|paytm|bhim)\b|\b(?:upi|gpay|google\s*pay|phone\s*pe|paytm|bhim)\s*(?:vazhi|il|vayi|se)\b|യുപിഐ|ജിപേ|ഗൂഗിൾ\s*പേ|ഗൂഗിൾപേ|ഫോൺപേ|പേടിഎം|ഭീം|यूपीआई|जीपे|गूगल\s*पे|गूगलपे|फोनपे|पेटीएम|भीम/;
const CASH_WORDS =
  /\b(?:by|in|with|using|se)?\s*cash\b|\b(?:cash|panam|nakad)\s*(?:aayi|ayi|koduthu|se|mein)?\b|ക്യാഷ്|പണമായി|പണം|कैश|नकद|नक़द/;
const PAYMENT_FILLER =
  /\b(?:by|via|using|through|with|on|in|se)?\s*(?:upi|gpay|google\s*pay|phone\s*pe|paytm|bhim|cash|nakad)\b|\b(?:vazhi|vayi|aayi|ayi)\b|യുപിഐ(\s*വഴി)?|ജിപേ(\s*വഴി)?|ഗൂഗിൾ\s*പേ(\s*വഴി)?|ഗൂഗിൾപേ(\s*വഴി)?|ഫോൺപേ(\s*വഴി)?|പേടിഎം(\s*വഴി)?|ഭീം(\s*വഴി)?|ക്യാഷ്(\s*ആയി)?|പണമായി|यूपीआई(\s*(?:से|द्वारा))?|जीपे(\s*(?:से|द्वारा))?|गूगल\s*पे(\s*(?:से|द्वारा))?|गूगलपे(\s*(?:से|द्वारा))?|फोनपे(\s*(?:से|द्वारा))?|पेटीएम(\s*(?:से|द्वारा))?|भीम(\s*(?:से|द्वारा))?|कैश(\s*(?:से|में))?|नकद(\s*(?:से|में))?/g;

/** Words that name a category: English, Manglish, Malayalam, and Hindi/Hinglish (first match wins). */
const CATEGORY_WORDS: [SpendCategory, RegExp][] = [
  [
    'food',
    /\b(tea|chai|chaya|chaaya|coffee|kaappi|kaapi|kappi|lunch|oonu|chooru|choru|dinner|breakfast|nashta|food|khana|bhakshanam|snacks?|kadi|meals?|hotel|restaurant|biriyani|biryani|porotta|parotta|roti|paratha|dosa|idli|appam|puttu|pazham|pal|paal|milk|doodh|mutta|anda|egg|chicken|meenu|fish|juice|bakery|swiggy|zomato)\b|ചായ|കാപ്പി|ഊണ്|ഊണി|ചോറ്|ഭക്ഷണ|ബിരിയാണി|പൊറോട്ട|ദോശ|ഇഡ്ഡലി|അപ്പം|പുട്ട്|പാൽ|മീൻ|മുട്ട|ജ്യൂസ്|ബേക്കറി|चाय|कॉफी|खाना|नाश्ता|भोजन|रोटी|बिरयानी|दूध|अंडा|जूस|समोसा|मिठाई/,
  ],
  [
    'travel',
    /\b(bus|bussu|ksrtc|auto|autoykku|autorickshaw|taxi|cab|uber|ola|rapido|train|metro|petrol|diesel|fuel|vandi|parking|ticket|toll)\b|ബസ്|ഓട്ടോ|ടാക്സി|ട്രെയിൻ|മെട്രോ|പെട്രോൾ|ഡീസൽ|ടിക്കറ്റ്|വണ്ടി|बस|ऑटो|टैक्सी|ट्रेन|मेट्रो|पेट्रोल|डीजल|टिकट|किराया/,
  ],
  [
    'bills',
    /\b(bills?|recharge|electricity|current|bijli|kseb|water|paani|wifi|internet|broadband|gas|cylinder|dth|rent|waadaka|vadaka|kiraya)\b|ബിൽ|റീചാർജ്|കറന്റ്|വൈദ്യുതി|വെള്ളം|വൈഫൈ|ഗ്യാസ്|വാടക|बिल|रिचार्ज|बिजली|पानी|वाईफाई|गैस|सिलेंडर/,
  ],
  [
    'health',
    /\b(medicines?|marunnu|marunn|dawai|dawa|tablets?|goli|guli|doctor|hospital|aashupathri|ashupathri|clinic|pharmacy|medical|lab|scan|checkup)\b|മരുന്ന്|ഡോക്ടർ|ആശുപത്രി|ക്ലിനിക്|മെഡിക്കൽ|दवा|दवाई|गोली|डॉक्टर|अस्पताल|क्लिनिक|मेडिकल/,
  ],
  [
    'shopping',
    /\b(shirt|dress|clothes|kapde|thuni|shoes|joota|slipper|chappal|bag|amazon|flipkart|myntra|groceries|grocery|ration|vegetables|sabzi|pachakkari|pachakari|supermarket|shopping|saadhanangal|sadhanam)\b|ഷർട്ട്|ഡ്രസ്|തുണി|ചെരുപ്പ്|പച്ചക്കറി|സാധനങ്ങൾ|ഷോപ്പിങ്|शर्ट|कपड़े|जूते|चप्पल|सब्जी|राशन|सब्ज़ी|सामान|शॉपिंग/,
  ],
];

/** Filler around the item: English, Manglish, Malayalam, and Hindi/Hinglish verbs/currency words. */
const FILLER =
  /\b(i|have|just|spent|spend|paid|pay|gave|bought|buy|rupees?|rs\.?|inr|paise|paisa|roopa|rupa|rupaykku|rupaykk|rupikk|rupaye|rupaya|rupiye|kharch|kharcha|diye|diya|liya|kharida|kiya|ke|liye|par|mein|me|ka|ki|chelavu|chilavu|chelavakki|chelavayi|koduthu|vaangi|vangi|medichu|medichathu|from (my )?(save|savings|invest|investments?|spend)( bucket)?)\b|₹|ചെലവാക്കി|ചെലവായി|ചെലവ്|കൊടുത്തു|വാങ്ങി|മേടിച്ചു|അടിച്ചു|രൂപ(യ്ക്ക്|ക്ക്|യ്ക്കു|ക്കു)?|പൈസ|रुपये|रुपया|रूपए|रुपए|पैसे|पैसा|खर्च(\s*(?:किया|किए|हुआ|हुए))?|दिए|दिया|खरीदा|खरीदे|लिए|के लिए|पर|में|का|की/g;

/**
 * Detects whether payment method phrasing is ambiguous/conflicting (e.g. "cash or UPI",
 * "cash and ... UPI", or card alternatives) and returns null instead of guessing.
 */
function detectPaymentMethod(q: string): PaymentMethod | null {
  const hasUpi = UPI_WORDS.test(q);
  const hasCash = CASH_WORDS.test(q);
  const hasCard = /\b(?:card|credit\s*card|debit\s*card)\b|കാർഡ്|कार्ड/.test(q);
  const hasAlternative =
    /\b(?:cash|upi|gpay|google\s*pay|phone\s*pe|paytm|bhim|nakad|panam)\s+(?:or|അല്ലെങ്കിൽ|या)\b|\b(?:or|അല്ലെങ്കിൽ|या)\s+(?:cash|upi|gpay|google\s*pay|phone\s*pe|paytm|bhim|nakad|panam)\b/.test(
      q,
    );
  if ((hasUpi && hasCash) || hasCard || hasAlternative) {
    return null;
  }
  if (hasUpi) {
    return 'upi';
  }
  if (hasCash) {
    return 'cash';
  }
  return null;
}

const UNITS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ek: 1,
  एक: 1,
  do: 2,
  दो: 2,
  teen: 3,
  तीन: 3,
  char: 4,
  chaar: 4,
  चार: 4,
  paanch: 5,
  panch: 5,
  पांच: 5,
  पाँच: 5,
  chhah: 6,
  chhe: 6,
  छह: 6,
  saat: 7,
  सात: 7,
  aath: 8,
  आठ: 8,
  nau: 9,
  नौ: 9,
  oru: 1,
  onnu: 1,
  ഒരു: 1,
  ഒന്ന്: 1,
  randu: 2,
  രണ്ട്: 2,
  moonnu: 3,
  മൂന്ന്: 3,
  naalu: 4,
  നാല്: 4,
  anju: 5,
  അഞ്ച്: 5,
  aaru: 6,
  ആറ്: 6,
  ezhu: 7,
  ഏഴ്: 7,
  ettu: 8,
  എട്ട്: 8,
  onpathu: 9,
  ഒമ്പത്: 9,
  ഒൻപത്: 9,
};

const TEENS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  das: 10,
  दस: 10,
  gyarah: 11,
  ग्यारह: 11,
  barah: 12,
  बारह: 12,
  terah: 13,
  तेरह: 13,
  chaudah: 14,
  चौदह: 14,
  pandrah: 15,
  पंद्रह: 15,
  solah: 16,
  सोलह: 16,
  satrah: 17,
  सत्रह: 17,
  atharah: 18,
  अठारह: 18,
  unnis: 19,
  उन्नीस: 19,
  pathu: 10,
  പത്ത്: 10,
  പത്തു: 10,
  pathinonnu: 11,
  പതിനൊന്ന്: 11,
  panthrandu: 12,
  പന്ത്രണ്ട്: 12,
  pathimoonnu: 13,
  പതിമൂന്ന്: 13,
  pathinaalu: 14,
  പതിനാല്: 14,
  pathinanchu: 15,
  പതിനഞ്ച്: 15,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  bees: 20,
  बीस: 20,
  pachees: 25,
  pachis: 25,
  पच्चीस: 25,
  tees: 30,
  तीस: 30,
  paintees: 35,
  पैंतीस: 35,
  chalis: 40,
  chaalis: 40,
  चालीस: 40,
  paintalis: 45,
  पैंतालीस: 45,
  pachas: 50,
  pachaas: 50,
  पचास: 50,
  pachpan: 55,
  पचपन: 55,
  saath: 60,
  sath: 60,
  साठ: 60,
  sattar: 70,
  सत्तर: 70,
  pachattar: 75,
  पचहत्तर: 75,
  assi: 80,
  अस्सी: 80,
  nabbe: 90,
  नब्बे: 90,
  irupathu: 20,
  irupathi: 20,
  ഇരുപത്: 20,
  ഇരുപത്തി: 20,
  muppathu: 30,
  muppathi: 30,
  മുപ്പത്: 30,
  മുപ്പത്തി: 30,
  naalpathu: 40,
  naalpathi: 40,
  നാൽപ്പത്: 40,
  നാൽപത്: 40,
  നാൽപ്പത്തി: 40,
  anpathu: 50,
  ambathu: 50,
  anpathi: 50,
  ambathi: 50,
  അൻപത്: 50,
  അമ്പത്: 50,
  അൻപത്തി: 50,
  അമ്പത്തി: 50,
  arupathu: 60,
  അറുപത്: 60,
  അറുപത്തി: 60,
  ezhupathu: 70,
  എഴുപത്: 70,
  എഴുപത്തി: 70,
  enpathu: 80,
  എൺപത്: 80,
  എൺപത്തി: 80,
  thonnooru: 90,
  തൊണ്ണൂറ്: 90,
  തൊണ്ണൂറ്റി: 90,
};

const HUNDREDS: Record<string, number> = {
  hundred: 100,
  sau: 100,
  सौ: 100,
  nooru: 100,
  നൂറ്: 100,
  നൂറ്റി: 100,
  irunnooru: 200,
  irunooru: 200,
  ഇരുനൂറ്: 200,
  ഇരുന്നൂറ്: 200,
  ഇരുനൂറ്റി: 200,
  ഇരുന്നൂറ്റി: 200,
  munnooru: 300,
  മുന്നൂറ്: 300,
  മുന്നൂറ്റി: 300,
  naanooru: 400,
  nanooru: 400,
  നാനൂറ്: 400,
  നാനൂറ്റി: 400,
  anjooru: 500,
  annooru: 500,
  അഞ്ഞൂറ്: 500,
  അഞ്ഞൂറ്റി: 500,
  arunooru: 600,
  അറുനൂറ്: 600,
  അറുനൂറ്റി: 600,
  ezhunooru: 700,
  എഴുന്നൂറ്: 700,
  എഴുന്നൂറ്റി: 700,
  ennooru: 800,
  എണ്ണൂറ്: 800,
  എണ്ണൂറ്റി: 800,
  thollayiram: 900,
  തൊള്ളായിരം: 900,
  തൊള്ളായിരത്തി: 900,
};

const THOUSANDS: Record<string, number> = {
  thousand: 1000,
  hazar: 1000,
  hazaar: 1000,
  हज़ार: 1000,
  हजार: 1000,
  ayiram: 1000,
  ആയിരം: 1000,
  ആയിരത്തി: 1000,
  രണ്ടായിരം: 2000,
  രണ്ടായിരത്തി: 2000,
  മൂവായിരം: 3000,
  നാലായിരം: 4000,
  അയ്യായിരം: 5000,
};

const CURRENCY_AFTER_UNIT =
  /^(?:rupees?|rs\.?|inr|paise|paisa|roopa|rupa|rupaykku|rupaykk|rupikk|rupaye|rupaya|rupiye|രൂപ(?:യ്ക്ക്|ക്ക്|യ്ക്കു|ക്കു)?|പൈസ|रुपये|रुपया|रूपए|रुपए|पैसे|पैसा)$/;

const SCALE_WORD_ONLY =
  /^(?:hundred|thousand|lakhs?|l|k|sau|hazar|hazaar|nooru|ayiram|सौ|हज़ार|हजार|लाख|നൂറ്|ആയിരം|ലക്ഷം)$/;

const ZERO_DIGIT_WORDS: Record<string, string> = {
  zero: '0',
  oh: '0',
  शून्य: '0',
  ശൂന്യം: '0',
};

const POINT_WORDS = new Set([
  'point',
  'दशमलव',
  'पॉइंट',
  'प्वाइंट',
  'പോയിന്റ്',
  'പോയിൻറ്',
  'പോയന്റ്',
]);

const SCALE: Record<string, number> = {
  hundred: 2,
  k: 3,
  thousand: 3,
  lakh: 5,
  lakhs: 5,
  l: 5,
};

function cleanEdgeWord(raw: string): string {
  return raw.replace(/^[.,!?()[\]"'“”‘’]+|[.,!?()[\]"'“”‘’]+$/g, '');
}

function sub100Value(
  words: string[],
  start: number,
): { value: number; next: number } | null {
  const w = words[start];
  if (!w) {
    return null;
  }
  if (w in TEENS) {
    return { value: TEENS[w], next: start + 1 };
  }
  if (w in TENS) {
    const base = TENS[w];
    // Allow hyphen-less compound "twenty five" -> 25 (avoid combining two tens like "fifty sixty").
    if (
      base % 10 === 0 &&
      start + 1 < words.length &&
      words[start + 1] in UNITS
    ) {
      return { value: base + UNITS[words[start + 1]], next: start + 2 };
    }
    return { value: base, next: start + 1 };
  }
  if (w in UNITS) {
    return { value: UNITS[w], next: start + 1 };
  }
  return null;
}

interface SpokenParseResult {
  normalizedText: string;
  incompleteCompound: boolean;
}

/**
 * Replaces coherent English/Malayalam/Manglish/Hindi/Hinglish spoken number
 * phrases (including compound numbers such as "two hundred and fifty" or
 * "five hundred and fifty") with digits, while flagging partially understood
 * compounds as ambiguous rather than keeping a partial prefix.
 */
function integerPrefix(
  words: string[],
  start: number,
): { value: number; next: number } | null {
  const w = words[start];
  if (!w) {
    return null;
  }
  if (w in ZERO_DIGIT_WORDS) {
    return { value: 0, next: start + 1 };
  }
  if (/^\d+$/.test(w)) {
    return { value: Number(w), next: start + 1 };
  }
  return sub100Value(words, start);
}

function readFractionalDigits(
  words: string[],
  start: number,
): { digits: string; next: number } | null {
  if (start >= words.length) {
    return null;
  }
  if (/^\d+$/.test(words[start])) {
    return { digits: words[start], next: start + 1 };
  }
  let pos = start;
  let seq = '';
  while (pos < words.length) {
    const w = words[pos];
    if (w in ZERO_DIGIT_WORDS) {
      seq += ZERO_DIGIT_WORDS[w];
      pos += 1;
    } else if (w in UNITS) {
      seq += String(UNITS[w]);
      pos += 1;
    } else {
      break;
    }
  }
  if (seq !== '') {
    return { digits: seq, next: pos };
  }
  const sub = sub100Value(words, start);
  if (sub && sub.value >= 10) {
    return { digits: String(sub.value).padStart(2, '0'), next: sub.next };
  }
  return null;
}

/**
 * Replaces coherent English/Malayalam/Manglish/Hindi/Hinglish spoken number
 * phrases (including compound numbers such as "two hundred and fifty" and
 * fractional/decimal phrases such as "one and a half thousand" or "one point
 * five thousand") with digits, while flagging partially understood compounds
 * as ambiguous rather than keeping a partial prefix.
 */
function normalizeSpokenNumbers(input: string): SpokenParseResult {
  if (/\d\s*\/\s*\d/.test(input)) {
    return { normalizedText: input, incompleteCompound: true };
  }
  const prepared = input
    // Split letter-hyphenated spoken compounds like "twenty-five" without breaking numeric ranges.
    .replace(/([a-z])-([a-z])/gi, '$1 $2')
    // Split fused Malayalam regional compounds so prefixes join cleanly with tens/units.
    .replace(
      /(ആയിരത്തി|രണ്ടായിരത്തി|നൂറ്റി|ഇരുന്നൂറ്റി|ഇരുനൂറ്റി|മുന്നൂറ്റി|നാനൂറ്റി|അഞ്ഞൂറ്റി|അറുനൂറ്റി|എഴുന്നൂറ്റി|എണ്ണൂറ്റി|തൊള്ളായിരത്തി|ഇരുപത്തി|മുപ്പത്തി|നാൽപ്പത്തി|നാൽപത്തി|അൻപത്തി|അമ്പത്തി|അറുപത്തി|എഴുപത്തി|എൺപത്തി|തൊണ്ണൂറ്റി)യ(?=ൻപ|മ്പ|ഞ്ച്|റ)/g,
      '$1 അ',
    )
    .replace(
      /(ആയിരത്തി|രണ്ടായിരത്തി|നൂറ്റി|ഇരുന്നൂറ്റി|ഇരുനൂറ്റി|മുന്നൂറ്റി|നാനൂറ്റി|അഞ്ഞൂറ്റി|അറുനൂറ്റി|എഴുന്നൂറ്റി|എണ്ണൂറ്റി|തൊള്ളായിരത്തി|ഇരുപത്തി|മുപ്പത്തി|നാൽപ്പത്തി|നാൽപത്തി|അൻപത്തി|അമ്പത്തി|അറുപത്തി|എഴുപത്തി|എൺപത്തി|തൊണ്ണൂറ്റി)യാ(?=റ്)/g,
      '$1 ആ',
    )
    .replace(
      /(ആയിരത്തി|രണ്ടായിരത്തി|നൂറ്റി|ഇരുന്നൂറ്റി|ഇരുനൂറ്റി|മുന്നൂറ്റി|നാനൂറ്റി|അഞ്ഞൂറ്റി|അറുനൂറ്റി|എഴുന്നൂറ്റി|എണ്ണൂറ്റി|തൊള്ളായിരത്തി|ഇരുപത്തി|മുപ്പത്തി|നാൽപ്പത്തി|നാൽപത്തി|അൻപത്തി|അമ്പത്തി|അറുപത്തി|എഴുപത്തി|എൺപത്തി|തൊണ്ണൂറ്റി)(?=[^\s])/g,
      '$1 ',
    )
    .replace(/(?:\bdedh|डेढ़)\s+(?:sau|सौ)/gi, '150')
    .replace(/(?:\bdhai|ढाई)\s+(?:sau|सौ)/gi, '250')
    .replace(/(?:\bdedh|डेढ़)\s+(?:hazar|hazaar|हज़ार|हजार)/gi, '1500')
    .replace(/(?:\bdhai|ढाई)\s+(?:hazar|hazaar|हज़ार|हजार)/gi, '2500')
    .replace(/(?:\bdedh|डेढ़)\s+(?:lakh|लाख)/gi, '1.5 lakh')
    .replace(/(?:\bdhai|ढाई)\s+(?:lakh|लाख)/gi, '2.5 lakh')
    .replace(/ഒന്നര\s*(?:ആയിരം|ആയിരത്തി)/g, '1500')
    .replace(/രണ്ടര\s*(?:ആയിരം|ആയിരത്തി)/g, '2500')
    .replace(/ഒന്നര\s*ലക്ഷം/g, '1.5 lakh');

  const rawTokens = prepared.split(/\s+/).filter(Boolean);
  const words = rawTokens.map(cleanEdgeWord);
  const out: string[] = [];
  let incompleteCompound = false;
  let i = 0;

  while (i < rawTokens.length) {
    // Handle standalone "half a <scale|rupee>" (and reject bare ambiguous "half <scale>")
    if (words[i] === 'half') {
      if (words[i + 1] === 'a' && words[i + 2]) {
        const unit = words[i + 2];
        if (
          unit === 'thousand' ||
          unit === 'k' ||
          unit === 'hazar' ||
          unit === 'hazaar' ||
          unit === 'ayiram'
        ) {
          out.push('500');
          i += 3;
          continue;
        }
        if (unit === 'hundred' || unit === 'sau' || unit === 'nooru') {
          out.push('50');
          i += 3;
          continue;
        }
        if (unit === 'lakh' || unit === 'lakhs') {
          out.push('50000');
          i += 3;
          continue;
        }
        if (CURRENCY_AFTER_UNIT.test(unit)) {
          out.push('0.5');
          i += 2;
          continue;
        }
        incompleteCompound = true;
        break;
      }
      if (words[i + 1] && SCALE_WORD_ONLY.test(words[i + 1])) {
        incompleteCompound = true;
        break;
      }
    }

    // Reject leading bare "point <number>" (e.g. "point five") as ambiguous.
    if (
      POINT_WORDS.has(words[i] ?? '') &&
      readFractionalDigits(words, i + 1) !== null
    ) {
      incompleteCompound = true;
      break;
    }

    // Check fractional ("<N> and a half/quarter ...") or decimal ("<N> point <digits> ...")
    const basePrefix = integerPrefix(words, i);
    if (basePrefix) {
      const fPos = basePrefix.next;
      if (POINT_WORDS.has(words[fPos] ?? '')) {
        const frac = readFractionalDigits(words, fPos + 1);
        if (!frac) {
          incompleteCompound = true;
          break;
        }
        const afterWord = words[frac.next] ?? '';
        if (SCALE_WORD_ONLY.test(afterWord)) {
          out.push(`${basePrefix.value}.${frac.digits} ${afterWord}`);
          i = frac.next + 1;
        } else {
          out.push(`${basePrefix.value}.${frac.digits}`);
          i = frac.next;
        }
        continue;
      }
      if (words[fPos] === 'and') {
        let decSuffix: string | null = null;
        let nextAfterFrac = fPos;
        if (words[fPos + 1] === 'a' && words[fPos + 2] === 'half') {
          decSuffix = '5';
          nextAfterFrac = fPos + 3;
        } else if (words[fPos + 1] === 'half') {
          decSuffix = '5';
          nextAfterFrac = fPos + 2;
        } else if (words[fPos + 1] === 'a' && words[fPos + 2] === 'quarter') {
          decSuffix = '25';
          nextAfterFrac = fPos + 3;
        } else if (
          words[fPos + 1] === 'three' &&
          (words[fPos + 2] === 'quarters' || words[fPos + 2] === 'quarter')
        ) {
          decSuffix = '75';
          nextAfterFrac = fPos + 3;
        } else if (words[fPos + 1] === 'a' && words[fPos + 2]) {
          // Unsupported fraction phrase like "one and a third thousand"
          incompleteCompound = true;
          break;
        }
        if (decSuffix !== null) {
          const afterWord = words[nextAfterFrac] ?? '';
          const hasScaleOrCurrency =
            SCALE_WORD_ONLY.test(afterWord) ||
            CURRENCY_AFTER_UNIT.test(afterWord);
          if (hasScaleOrCurrency || basePrefix.value >= 10) {
            if (SCALE_WORD_ONLY.test(afterWord)) {
              out.push(`${basePrefix.value}.${decSuffix} ${afterWord}`);
              i = nextAfterFrac + 1;
            } else {
              out.push(`${basePrefix.value}.${decSuffix}`);
              i = nextAfterFrac;
            }
            continue;
          }
          // Bare "one and a half <non-money noun>" is not treated as an amount unless it blocks scale/currency.
        }
      }
    }

    let cursor = i;
    let total = 0;
    let matchedAny = false;
    let sawThousand = false;
    let sawHundred = false;

    // 1. Optional thousands component: "<1..99> thousand" or fused Malayalam thousand
    const first = words[cursor];
    if (first && first in THOUSANDS && THOUSANDS[first] >= 1000) {
      if (
        cursor > 0 &&
        ['half', 'quarter', 'third', 'point'].includes(words[cursor - 1] ?? '')
      ) {
        incompleteCompound = true;
        break;
      }
      if (
        THOUSANDS[first] === 1000 &&
        (first === 'thousand' ||
          first === 'hazar' ||
          first === 'hazaar' ||
          first === 'हज़ार' ||
          first === 'हजार' ||
          first === 'ayiram' ||
          first === 'ആയിരം' ||
          first === 'ആയിരത്തി')
      ) {
        total += 1000;
      } else {
        total += THOUSANDS[first];
      }
      cursor += 1;
      matchedAny = true;
      sawThousand = true;
    } else {
      const subBeforeThousand = sub100Value(words, cursor);
      if (
        subBeforeThousand &&
        subBeforeThousand.next < words.length &&
        words[subBeforeThousand.next] in THOUSANDS &&
        THOUSANDS[words[subBeforeThousand.next]] === 1000
      ) {
        total += subBeforeThousand.value * 1000;
        cursor = subBeforeThousand.next + 1;
        matchedAny = true;
        sawThousand = true;
      }
    }

    // Check optional "and" after thousands when followed by hundreds/sub100
    if (sawThousand && words[cursor] === 'and') {
      const afterAnd = words[cursor + 1];
      const nextSub = sub100Value(words, cursor + 1);
      const nextIsHundred =
        Boolean(afterAnd && afterAnd in HUNDREDS) ||
        Boolean(
          nextSub &&
            words[nextSub.next] &&
            words[nextSub.next] in HUNDREDS &&
            HUNDREDS[words[nextSub.next]] === 100,
        );
      if (!nextSub && !nextIsHundred) {
        incompleteCompound = true;
        break;
      }
      cursor += 1;
    }

    // 2. Optional hundreds component: "<1..19> hundred" or fused regional hundred
    const hWord = words[cursor];
    if (hWord && hWord in HUNDREDS) {
      if (
        cursor > 0 &&
        !sawThousand &&
        ['half', 'quarter', 'third', 'point'].includes(words[cursor - 1] ?? '')
      ) {
        incompleteCompound = true;
        break;
      }
      total += HUNDREDS[hWord];
      cursor += 1;
      matchedAny = true;
      sawHundred = true;
    } else {
      const subBeforeHundred = sub100Value(words, cursor);
      if (
        subBeforeHundred &&
        (!sawThousand || subBeforeHundred.value < 10) &&
        subBeforeHundred.value <= 19 &&
        subBeforeHundred.next < words.length &&
        words[subBeforeHundred.next] in HUNDREDS &&
        HUNDREDS[words[subBeforeHundred.next]] === 100
      ) {
        total += subBeforeHundred.value * 100;
        cursor = subBeforeHundred.next + 1;
        matchedAny = true;
        sawHundred = true;
      }
    }

    // 3. Optional "and <sub100|a half|a quarter>" (EN compounds like "two hundred and fifty")
    let compoundFractionSuffix: string | null = null;
    if (sawHundred || sawThousand) {
      if (words[cursor] === 'and') {
        const subWord = sub100Value(words, cursor + 1);
        const digitToken = words[cursor + 1];
        const digitMatch = /^\d{1,2}$/.exec(digitToken ?? '');
        if (subWord) {
          total += subWord.value;
          cursor = subWord.next;
        } else if (digitMatch) {
          total += Number(digitMatch[0]);
          cursor += 2;
        } else if (words[cursor + 1] === 'a' && words[cursor + 2] === 'half') {
          compoundFractionSuffix = '5';
          cursor += 3;
        } else if (words[cursor + 1] === 'half') {
          compoundFractionSuffix = '5';
          cursor += 2;
        } else if (
          words[cursor + 1] === 'a' &&
          words[cursor + 2] === 'quarter'
        ) {
          compoundFractionSuffix = '25';
          cursor += 3;
        } else if (
          words[cursor + 1] === 'three' &&
          (words[cursor + 2] === 'quarters' || words[cursor + 2] === 'quarter')
        ) {
          compoundFractionSuffix = '75';
          cursor += 3;
        } else {
          // Partially understood compound (e.g. "two hundred and something" / trailing "and")
          incompleteCompound = true;
          break;
        }
      } else {
        const subAfterScale = sub100Value(words, cursor);
        if (subAfterScale) {
          total += subAfterScale.value;
          cursor = subAfterScale.next;
        }
      }
    } else {
      // 4. Standalone teens/tens/compound tens (25, 50) OR unit only when followed immediately by currency
      const standalone = sub100Value(words, cursor);
      if (standalone) {
        const isBareUnit =
          standalone.next === cursor + 1 && Boolean(words[cursor] in UNITS);
        const nextWord = words[standalone.next] ?? '';
        if (!isBareUnit || CURRENCY_AFTER_UNIT.test(nextWord)) {
          total += standalone.value;
          cursor = standalone.next;
          matchedAny = true;
        }
      }
    }

    if (matchedAny && total > 0) {
      if (compoundFractionSuffix !== null) {
        out.push(`${total}.${compoundFractionSuffix}`);
        i = cursor;
        continue;
      }
      if (POINT_WORDS.has(words[cursor] ?? '')) {
        const frac = readFractionalDigits(words, cursor + 1);
        if (!frac) {
          incompleteCompound = true;
          break;
        }
        out.push(`${total}.${frac.digits}`);
        i = frac.next;
        continue;
      }
      out.push(String(total));
      i = cursor;
      continue;
    }

    out.push(rawTokens[i]);
    i += 1;
  }

  return { normalizedText: out.join(' '), incompleteCompound };
}

function parseDigitPaise(
  wholeRaw: string,
  fraction: string,
  scaleWord: string | undefined,
): number | null {
  const whole = wholeRaw.replace(/,/g, '');
  const zeros = scaleWord ? SCALE[scaleWord] ?? 0 : 0;
  if (fraction.length > zeros + 2 || whole.length + zeros > 11) {
    return null;
  }
  const digits = `${whole}${fraction.padEnd(zeros + 2, '0')}`.replace(
    /^0+(?=\d)/,
    '',
  );
  const paise = Number(digits);
  return Number.isFinite(paise) && paise > 0 ? paise : null;
}

const PAISE_UNIT_FOLLOW = /^(?:paise|paisa|പൈസ|पैसे|पैसा)(?:$|\s|[.,!?])/;
const RUPEE_CONNECTOR_ONLY =
  /^(?:\s|rupees?|rs\.?|inr|roopa|rupa|രൂപ|रुपये|रुपया|and|&|और)*$/;

/**
 * Extracts a single unambiguous amount in paise; handles standalone paise
 * ("Fifty paise" -> 50 paise = ₹0.50), rupees + paise, fractional scales
 * ("One and a half thousand" / "One point five thousand" -> ₹1,500), and
 * rejects ambiguous, incomplete, or conflicting expressions with null.
 */
function extractSpokenAmount(normalized: SpokenParseResult): number | null {
  if (normalized.incompleteCompound) {
    return null;
  }
  const text = normalized.normalizedText;
  const re =
    /(?:₹|\brs\.?|\binr)?\s*(\d[\d,]*)(?:\.(\d+))?\s*(k|thousand|hundred|lakhs?|l)?\b/g;
  const items: Array<{
    kind: 'rupee' | 'paise';
    valuePaise: number;
    index: number;
    end: number;
  }> = [];

  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const after = text.slice(end).trimStart();
    if (PAISE_UNIT_FOLLOW.test(after)) {
      if (m[2] || m[3]) {
        return null;
      }
      const paise = Number(m[1].replace(/,/g, ''));
      if (
        !Number.isSafeInteger(paise) ||
        paise <= 0 ||
        paise > 10_000_000_000
      ) {
        return null;
      }
      items.push({ kind: 'paise', valuePaise: paise, index: start, end });
    } else {
      const parsed = parseDigitPaise(m[1], m[2] ?? '', m[3]);
      if (parsed === null) {
        return null;
      }
      items.push({ kind: 'rupee', valuePaise: parsed, index: start, end });
    }
  }

  if (items.length === 1) {
    return items[0].valuePaise;
  }
  if (
    items.length === 2 &&
    items[0].kind === 'rupee' &&
    items[1].kind === 'paise' &&
    items[1].valuePaise < 100
  ) {
    const between = text.slice(items[0].end, items[1].index);
    if (RUPEE_CONNECTOR_ONLY.test(between)) {
      return items[0].valuePaise + items[1].valuePaise;
    }
  }
  return null;
}

/** Reads a spoken spend: English, Malayalam, Manglish, Hindi, or Hinglish. */
export function parseSpokenSpend(text: string): SpokenSpend {
  const raw = text
    .normalize('NFC')
    .replace(/[൦-൯]/g, d => String(d.charCodeAt(0) - 0x0d66))
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  const parsedNumbers = normalizeSpokenNumbers(raw);
  const q = parsedNumbers.normalizedText;
  const amountPaise = extractSpokenAmount(parsedNumbers);
  const category = CATEGORY_WORDS.find(([, re]) => re.test(q))?.[0] ?? null;
  const bucket = /\bfrom (my )?(save|savings)\b/.test(q)
    ? 'save'
    : /\bfrom (my )?(invest|investments?)\b/.test(q)
    ? 'invest'
    : null;
  const paymentMethod = detectPaymentMethod(q);

  // The item: what follows "on"/"for"/"at", else what is left of the words.
  const after = /\b(?:on|for|at)\s+(.+)$/.exec(q);
  const rest = (after ? after[1] : q)
    .replace(FILLER, ' ')
    .replace(PAYMENT_FILLER, ' ')
    .replace(
      /(?:₹\s*)?\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|hundred|lakhs?)?\b/g,
      ' ',
    )
    .replace(/\b(on|for|at)\b/g, ' ')
    .replace(/[.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:and|or|और|या|അല്ലെങ്കിൽ)\s+/g, '')
    .replace(/\s+(?:and|or|और|या|അല്ലെങ്കിൽ)$/g, '')
    .replace(/^(?:and|or|और|या|അല്ലെങ്കിൽ)$/g, '')
    .trim();
  return {
    amountPaise,
    note: rest === '' ? null : rest,
    category,
    bucket,
    paymentMethod,
  };
}
