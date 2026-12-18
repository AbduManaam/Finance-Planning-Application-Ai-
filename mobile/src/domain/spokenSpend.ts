import type { Language } from '../core/store/types';
import { amountIn } from './ask/router';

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
  /\b(?:by|via|using|through|with|on|in)?\s*(?:upi|gpay|google\s*pay|phone\s*pe|paytm|bhim)\b|\b(?:upi|gpay|google\s*pay|phone\s*pe|paytm)\s*(?:vazhi|il|vayi|se)\b|യുപിഐ|ജിപേ|ഫോൺപേ|പേടിഎം|यूपीआई|जीपे|फोनपे|पेटीएम/;
const CASH_WORDS =
  /\b(?:by|in|with|using|se)?\s*cash\b|\b(?:cash|panam|nakad)\s*(?:aayi|ayi|koduthu|se|mein)?\b|ക്യാഷ്|പണമായി|പണം|कैश|नकद|नक़द/;
const PAYMENT_FILLER =
  /\b(?:by|via|using|through|with|on|in|se)?\s*(?:upi|gpay|google\s*pay|phone\s*pe|paytm|bhim|cash|nakad)\b|\b(?:vazhi|vayi|aayi|ayi)\b|യുപിഐ(\s*വഴി)?|ജിപേ(\s*വഴി)?|ഫോൺപേ(\s*വഴി)?|പേടിഎം(\s*വഴി)?|ക്യാഷ്(\s*ആയി)?|പണമായി|यूपीआई(\s*(?:से|द्वारा))?|जीपे(\s*(?:से|द्वारा))?|फोनपे(\s*(?:से|द्वारा))?|पेटीएम(\s*(?:से|द्वारा))?|कैश(\s*(?:से|में))?|नकद(\s*(?:से|में))?/g;

/** Words that name a category: English, Manglish, Malayalam, and Hindi/Hinglish (first match wins). */
const CATEGORY_WORDS: [SpendCategory, RegExp][] = [
  [
    'food',
    /\b(tea|chai|chaya|chaaya|coffee|kaappi|kaapi|kappi|lunch|oonu|chooru|choru|dinner|breakfast|nashta|food|khana|bhakshanam|snacks?|kadi|meals?|hotel|restaurant|biriyani|biryani|porotta|parotta|roti|paratha|dosa|idli|appam|puttu|pazham|pal|paal|milk|doodh|mutta|anda|egg|chicken|meenu|fish|juice|bakery|swiggy|zomato)\b|ചായ|കാപ്പി|ഊണ്|ചോറ്|ഭക്ഷണ|ബിരിയാണി|പൊറോട്ട|ദോശ|ഇഡ്ഡലി|അപ്പം|പുട്ട്|പാൽ|മീൻ|മുട്ട|ജ്യൂസ്|ബേക്കറി|चाय|कॉफी|खाना|नाश्ता|भोजन|रोटी|बिरयानी|दूध|अंडा|जूस|समोसा|मिठाई/,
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
  /\b(i|have|just|spent|spend|paid|pay|gave|bought|buy|rupees?|rs\.?|inr|roopa|rupa|rupaykku|rupaykk|rupikk|rupaye|rupaya|rupiye|kharch|kharcha|diye|diya|liya|kharida|kiya|ke|liye|par|mein|me|ka|ki|chelavu|chilavu|chelavakki|chelavayi|koduthu|vaangi|vangi|medichu|medichathu|from (my )?(save|savings|invest|investments?|spend)( bucket)?)\b|₹|ചെലവാക്കി|ചെലവായി|ചെലവ്|കൊടുത്തു|വാങ്ങി|മേടിച്ചു|രൂപ(യ്ക്ക്|ക്ക്|യ്ക്കു|ക്കു)?|रुपये|रुपया|रूपए|रुपए|खर्च(\s*(?:किया|किए|हुआ|हुए))?|दिए|दिया|खरीदा|खरीदे|लिए|के लिए|पर|में|का|की/g;

/** Manglish, Hinglish, Malayalam, Hindi & English spoken number words mapped for common round spend amounts. */
const WORD_NUMBERS: [RegExp, string][] = [
  [
    /\b(?:oru|one|ek)\s+(?:ayiram|hazar|hazaar)\b|एक\s*हज़ार|एक\s*हजार/gi,
    '1000',
  ],
  [
    /\b(?:randu|two|do)\s+(?:ayiram|hazar|hazaar)\b|दो\s*हज़ार|दो\s*हजार/gi,
    '2000',
  ],
  [
    /\b(?:anju|five|paanch|panch)\s+(?:ayiram|hazar|hazaar)\b|पांच\s*हज़ार|पाँच\s*हज़ार|पांच\s*हजार/gi,
    '5000',
  ],
  [/\b(?:ayiram|hazar|hazaar)\b|हज़ार|हजार/gi, '1000'],
  [/\b(?:oru|one|ek)\s+(?:nooru|sau)\b|एक\s*सौ/gi, '100'],
  [/\b(?:irunnooru|irunooru|two\s+hundred|do\s+sau)\b|दो\s*सौ/gi, '200'],
  [/\b(?:munnooru|three\s+hundred|teen\s+sau)\b|तीन\s*सौ/gi, '300'],
  [/\b(?:naanooru|nanooru|four\s+hundred|char\s+sau)\b|चार\s*सौ/gi, '400'],
  [
    /\b(?:anjooru|annooru|five\s+hundred|paanch\s+sau|panch\s+sau)\b|पांच\s*सौ|पाँच\s*सौ/gi,
    '500',
  ],
  [/\b(?:nooru|sau)\b|सौ|നൂറ്/gi, '100'],
  [/\b(?:pathu|das)\b|दस|പത്ത്/gi, '10'],
  [/\b(?:irupathu|bees)\b|बीस|ഇരുപത്/gi, '20'],
  [/\b(?:muppathu|tees)\b|तीस|മുപ്പത്/gi, '30'],
  [/\b(?:naalpathu|chalis|chaalis)\b|चालीस|നാൽപ്പത്/gi, '40'],
  [/\b(?:anpathu|ambathu|pachas|pachaas)\b|पचास|അൻപത്/gi, '50'],
];

function normalizeSpokenNumbers(input: string): string {
  let out = input;
  for (const [re, digits] of WORD_NUMBERS) {
    out = out.replace(re, digits);
  }
  return out;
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
  const q = normalizeSpokenNumbers(raw);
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
