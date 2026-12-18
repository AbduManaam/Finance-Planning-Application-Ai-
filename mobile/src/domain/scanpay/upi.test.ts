import { includes } from '../entitlement';
import {
  MAX_UPI_LINK,
  paiseToUpiAmount,
  parseUpiQr,
  upiAmountToPaise,
  upiPayeeAddress,
  upiPayLink,
} from './upi';

const FRESH_MART =
  'upi://pay?pa=freshmart@okaxis&pn=Fresh%20Mart&mc=5411&tr=TX1&am=540.00&cu=INR';

test('a merchant QR with a fixed amount', () => {
  expect(parseUpiQr(FRESH_MART)).toEqual({
    raw: FRESH_MART,
    payeeName: 'Fresh Mart',
    amountPaise: 54000,
  });
});

test('a person’s QR without an amount; + reads as a space', () => {
  expect(parseUpiQr('  upi://pay?pa=ravi.k@ybl&pn=Ravi+K  ')).toEqual({
    raw: 'upi://pay?pa=ravi.k@ybl&pn=Ravi+K',
    payeeName: 'Ravi K',
    amountPaise: null,
  });
  expect(parseUpiQr('UPI://PAY?PA=shop@sbi')?.payeeName).toBeNull();
  // A printed QR with a plain space is read, and the link gets %20.
  expect(parseUpiQr('upi://pay?pa=shop@sbi&pn=Fresh Mart')).toEqual({
    raw: 'upi://pay?pa=shop@sbi&pn=Fresh%20Mart',
    payeeName: 'Fresh Mart',
    amountPaise: null,
  });
});

test('anything that is not a UPI payment QR is refused', () => {
  for (const text of [
    '',
    'https://example.com/?pa=shop@ybl',
    'upi://mandate?pa=shop@ybl',
    'upi://pay?pn=No%20Address',
    'upi://pay?pa=not-an-address',
    'upi://pay?pa=shop@ybl&am=abc',
    'upi://pay?pa=shop@ybl&am=0',
    'upi://pay?pa=shop@ybl&am=1.234',
    'upi://pay?pa=shop@ybl&pn=%E0%A4',
    'upi://pay?pa=shop@ybl\n&am=1',
    `upi://pay?pa=shop@ybl&tn=${'x'.repeat(MAX_UPI_LINK)}`,
  ]) {
    expect(parseUpiQr(text)).toBeNull();
  }
});

test('long payee names are cut to the store’s limit', () => {
  const qr = parseUpiQr(`upi://pay?pa=a@b&pn=${'N'.repeat(60)}`);
  expect(qr?.payeeName).toHaveLength(40);
});

test('amounts move between text and paise by digits only', () => {
  expect(upiAmountToPaise('540')).toBe(54000);
  expect(upiAmountToPaise('540.5')).toBe(54050);
  expect(upiAmountToPaise('0.01')).toBe(1);
  expect(upiAmountToPaise('0.00')).toBeNull();
  expect(paiseToUpiAmount(54000)).toBe('540.00');
  expect(paiseToUpiAmount(5)).toBe('0.05');
  expect(() => paiseToUpiAmount(0)).toThrow(RangeError);
  expect(() => paiseToUpiAmount(1.5)).toThrow(RangeError);
});

test('a fixed-amount QR is passed on exactly, and only for that amount', () => {
  const qr = parseUpiQr(FRESH_MART)!;
  expect(upiPayLink(qr, 54000)).toBe(FRESH_MART);
  expect(upiPayLink(qr, 50000)).toBeNull();
  expect(upiPayLink(parseUpiQr('upi://pay?pa=ravi@ybl')!, 0)).toBeNull();
});

test('a typed amount and the currency are added to an open QR', () => {
  expect(upiPayLink(parseUpiQr('upi://pay?pa=ravi@ybl&pn=Ravi')!, 10000)).toBe(
    'upi://pay?pa=ravi@ybl&pn=Ravi&am=100.00&cu=INR',
  );
  expect(
    upiPayLink(parseUpiQr('upi://pay?pa=ravi@ybl&am=&cu=INR')!, 2550),
  ).toBe('upi://pay?pa=ravi@ybl&cu=INR&am=25.50');
});

test('Scan & Pay is in Plus and the trial, not in Free (FR-68, FR-88, FR-92)', () => {
  expect(includes('plus', 'scan_pay')).toBe(true);
  expect(includes('trial', 'scan_pay')).toBe(true);
  expect(includes('free', 'scan_pay')).toBe(false);
  expect(upiPayeeAddress(FRESH_MART)).toBe('freshmart@okaxis');
});
