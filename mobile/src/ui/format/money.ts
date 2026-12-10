/**
 * Showing and reading rupee amounts. Money is integer paise (CLAUDE.md);
 * these functions only move digits around as text and never do arithmetic,
 * so no rounding can happen here. All money math is in the Go engine.
 */

/** Groups a string of digits the Indian way: 12,34,567. */
function groupIndian(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const last3 = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const parts: string[] = [];
  while (rest.length > 2) {
    parts.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest.length > 0) {
    parts.unshift(rest);
  }
  return `${parts.join(',')},${last3}`;
}

/**
 * Formats paise as rupees: 4500000 → "₹45,000", 4500050 → "₹45,000.50".
 * Paise are shown only when not zero. Negative amounts get a leading "−".
 */
export function formatRupees(paise: number): string {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(`not an integer paise amount: ${paise}`);
  }
  const text = String(paise);
  const negative = text.startsWith('-');
  const digits = (negative ? text.slice(1) : text).padStart(3, '0');
  const rupees = digits.slice(0, -2).replace(/^0+(?=\d)/, '');
  const fraction = digits.slice(-2);
  const shown = `₹${groupIndian(rupees)}${
    fraction === '00' ? '' : `.${fraction}`
  }`;
  return negative ? `−${shown}` : shown;
}

/** Rupees as typed into a field: digits only, for re-editing a saved amount. */
export function paiseToInput(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    return '';
  }
  const digits = String(paise).padStart(3, '0');
  const rupees = digits.slice(0, -2).replace(/^0+(?=\d)/, '');
  const fraction = digits.slice(-2);
  return fraction === '00' ? rupees : `${rupees}.${fraction}`;
}

/**
 * Reads a typed rupee amount ("12,000", "12000.5") as integer paise.
 * Returns null when the text is not a plain amount with at most 2 decimals
 * or 11 rupee digits (well inside the safe integer range).
 */
export function parseRupees(text: string): number | null {
  const cleaned = text.replace(/[\s,₹]/g, '');
  const match = /^(\d{1,11})(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (match === null) {
    return null;
  }
  const paiseDigits = `${match[1]}${(match[2] ?? '').padEnd(2, '0')}`;
  return Number(paiseDigits);
}
