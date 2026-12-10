import { formatRupees, paiseToInput, parseRupees } from './money';

describe('formatRupees', () => {
  test.each([
    [0, '₹0'],
    [5, '₹0.05'],
    [100, '₹1'],
    [67500, '₹675'],
    [4500000, '₹45,000'],
    [4500050, '₹45,000.50'],
    [1343000, '₹13,430'],
    [1234567800, '₹1,23,45,678'],
    [-95800, '−₹958'],
  ])('%d paise → %s', (paise, shown) => {
    expect(formatRupees(paise)).toBe(shown);
  });

  test('rejects a non-integer', () => {
    expect(() => formatRupees(1.5)).toThrow(RangeError);
  });
});

describe('parseRupees', () => {
  test.each([
    ['45000', 4500000],
    ['45,000', 4500000],
    ['₹ 12,000', 1200000],
    ['12000.5', 1200050],
    ['12000.05', 1200005],
    ['0', 0],
    ['12000.', 1200000],
  ])('%s → %d paise', (text, paise) => {
    expect(parseRupees(text)).toBe(paise);
  });

  test.each(['', 'abc', '12.345', '-5', '1e5', '123456789012'])(
    'rejects %p',
    text => {
      expect(parseRupees(text)).toBeNull();
    },
  );

  test('round-trips with paiseToInput', () => {
    for (const p of [0, 5, 100, 4500050, 1234567800]) {
      expect(parseRupees(paiseToInput(p))).toBe(p);
    }
  });
});
