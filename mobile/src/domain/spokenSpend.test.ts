import { parseSpokenSpend } from './spokenSpend';

test('English: amount, item, category and bucket from one sentence (FR-26)', () => {
  expect(parseSpokenSpend('Spent 200 on tea')).toEqual({
    amountPaise: 20000,
    note: 'tea',
    category: 'food',
    bucket: null,
  });
  expect(parseSpokenSpend('Paid ₹1,250 for medicines')).toEqual({
    amountPaise: 125000,
    note: 'medicines',
    category: 'health',
    bucket: null,
  });
  expect(parseSpokenSpend('auto 80 rupees')).toEqual({
    amountPaise: 8000,
    note: 'auto',
    category: 'travel',
    bucket: null,
  });
  expect(parseSpokenSpend('spent 2k on a shirt from savings')).toEqual({
    amountPaise: 200000,
    note: 'a shirt',
    category: 'shopping',
    bucket: 'save',
  });
});

test('Malayalam: the amount and category are found, the item is what is left', () => {
  expect(parseSpokenSpend('ചായയ്ക്ക് 30 രൂപ ചെലവാക്കി')).toEqual({
    amountPaise: 3000,
    note: 'ചായയ്ക്ക്',
    category: 'food',
    bucket: null,
  });
});

test('nothing is guessed: no amount stays empty, an unknown item has no category', () => {
  expect(parseSpokenSpend('spent on a gift')).toEqual({
    amountPaise: null,
    note: 'a gift',
    category: null,
    bucket: null,
  });
  expect(parseSpokenSpend('')).toEqual({
    amountPaise: null,
    note: null,
    category: null,
    bucket: null,
  });
});
