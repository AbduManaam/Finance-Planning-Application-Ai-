/**
 * Reading a UPI QR and building the link for the user's UPI app (FR-68,
 * FR-69). Amounts move between "540.50" text and integer paise by moving
 * digits only, never by arithmetic, so nothing is rounded here.
 *
 * The QR text itself is never stored (ADR-0010): only the payee's name is
 * kept, and the link is handed straight to the UPI app.
 */

/** A UPI payment QR, as PayPlan needs it. */
export interface UpiQr {
  /** The QR text, passed to the UPI app unchanged apart from the amount. */
  raw: string;
  /** The payee's name (`pn`), or null when the QR has none. */
  payeeName: string | null;
  /** The amount the QR fixes (`am`), in paise; null when the payer types it. */
  amountPaise: number | null;
}

/** UPI links longer than this are refused (the native side checks it too). */
export const MAX_UPI_LINK = 1000;

/** The longest payee name kept (the store's limit for a name). */
export const MAX_PAYEE_NAME = 40;

const PREFIX = 'upi://pay?';

/** Splits `a=1&b=2` into decoded pairs; null if any part cannot be decoded. */
function params(query: string): [string, string][] | null {
  const out: [string, string][] = [];
  for (const part of query.split('&')) {
    if (part === '') {
      continue;
    }
    const at = part.indexOf('=');
    const k = at < 0 ? part : part.slice(0, at);
    const v = at < 0 ? '' : part.slice(at + 1);
    try {
      out.push([
        decodeURIComponent(k).toLowerCase(),
        decodeURIComponent(v.replace(/\+/g, ' ')),
      ]);
    } catch {
      return null;
    }
  }
  return out;
}

/** "540", "540.5", "540.50" → paise; null for anything else or for zero. */
export function upiAmountToPaise(text: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (match === null) {
    return null;
  }
  const digits = `${match[1]}${(match[2] ?? '').padEnd(2, '0')}`;
  const paise = Number(digits);
  return paise > 0 ? paise : null;
}

/** Paise → the "540.00" form UPI links use. */
export function paiseToUpiAmount(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise <= 0) {
    throw new RangeError(`not a positive paise amount: ${paise}`);
  }
  const digits = String(paise).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/**
 * Reads a scanned QR. Null when it is not a UPI payment QR PayPlan can hand
 * on: not `upi://pay`, no payee address, a broken or zero amount, or a
 * mandate or collect link.
 */
export function parseUpiQr(text: string): UpiQr | null {
  // Some printed QRs carry plain spaces (pn=Fresh Mart): encode them, as
  // a link must not hold any.
  const raw = text.trim().replace(/ /g, '%20');
  if (
    raw.length > MAX_UPI_LINK ||
    raw.toLowerCase().slice(0, PREFIX.length) !== PREFIX ||
    // eslint-disable-next-line no-control-regex
    /[\s\u0000-\u001f\u007f]/.test(raw)
  ) {
    return null;
  }
  const pairs = params(raw.slice(PREFIX.length));
  if (pairs === null) {
    return null;
  }
  const get = (k: string) => pairs.find(([key]) => key === k)?.[1];
  const pa = get('pa');
  if (pa === undefined || !/^[^@\s]+@[^@\s]+$/.test(pa)) {
    return null;
  }
  const am = get('am');
  let amountPaise: number | null = null;
  if (am !== undefined && am !== '') {
    amountPaise = upiAmountToPaise(am);
    if (amountPaise === null) {
      return null;
    }
  }
  const pn = get('pn')?.trim();
  return {
    raw,
    payeeName:
      pn === undefined || pn === '' ? null : pn.slice(0, MAX_PAYEE_NAME),
    amountPaise,
  };
}

/** Extracts the UPI ID (`pa`) from a valid `upi://pay?...` link (in-memory only). */
export function upiPayeeAddress(raw: string): string | null {
  if (raw.toLowerCase().slice(0, PREFIX.length) !== PREFIX) {
    return null;
  }
  const pairs = params(raw.slice(PREFIX.length));
  const pa = pairs?.find(([k]) => k === 'pa')?.[1]?.trim();
  return pa && /^[^@\s]+@[^@\s]+$/.test(pa) ? pa : null;
}

/**
 * The link to open the UPI app with. A QR that fixes the amount is passed on
 * exactly as scanned (a merchant's signed QR must not change); otherwise the
 * typed amount and the currency are added. Null when the amount is not a
 * positive whole number of paise, does not match a fixed one, or the link
 * would be too long.
 */
export function upiPayLink(qr: UpiQr, amountPaise: number): string | null {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return null;
  }
  if (qr.amountPaise !== null) {
    return qr.amountPaise === amountPaise ? qr.raw : null;
  }
  const pairs = params(qr.raw.slice(PREFIX.length)) ?? [];
  const hasCurrency = pairs.some(([k]) => k === 'cu');
  // Drop an empty `am=` so the amount appears once.
  const base = qr.raw.replace(/([?&])am=(?=&|$)&?/i, '$1').replace(/&$/, '');
  const join = base.endsWith('?') ? '' : '&';
  const link = `${base}${join}am=${paiseToUpiAmount(amountPaise)}${
    hasCurrency ? '' : '&cu=INR'
  }`;
  return link.length > MAX_UPI_LINK ? null : link;
}
