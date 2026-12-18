import { detectTextLanguage, parseSpokenSpend } from './spokenSpend';

test('English: amount, item, category and bucket from one sentence (FR-26)', () => {
  expect(parseSpokenSpend('Spent 200 on tea')).toEqual({
    amountPaise: 20000,
    note: 'tea',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('Paid ₹1,250 for medicines')).toEqual({
    amountPaise: 125000,
    note: 'medicines',
    category: 'health',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('auto 80 rupees')).toEqual({
    amountPaise: 8000,
    note: 'auto',
    category: 'travel',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('spent 2k on a shirt from savings')).toEqual({
    amountPaise: 200000,
    note: 'a shirt',
    category: 'shopping',
    bucket: 'save',
    paymentMethod: null,
  });
  expect(parseSpokenSpend('Spent 200 on tea by UPI')).toEqual({
    amountPaise: 20000,
    note: 'tea',
    category: 'food',
    bucket: null,
    paymentMethod: 'upi',
  });
  expect(parseSpokenSpend('Paid 80 for auto in cash')).toEqual({
    amountPaise: 8000,
    note: 'auto',
    category: 'travel',
    bucket: null,
    paymentMethod: 'cash',
  });
});

test('Malayalam: the amount and category are found, the item is what is left', () => {
  expect(parseSpokenSpend('ചായയ്ക്ക് 30 രൂപ ചെലവാക്കി')).toEqual({
    amountPaise: 3000,
    note: 'ചായയ്ക്ക്',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('ചായയ്ക്ക് 30 രൂപ ക്യാഷ് കൊടുത്തു')).toEqual({
    amountPaise: 3000,
    note: 'ചായയ്ക്ക്',
    category: 'food',
    bucket: null,
    paymentMethod: 'cash',
  });
  expect(parseSpokenSpend('ബസിന് 50 രൂപ യുപിഐ വഴി കൊടുത്തു')).toEqual({
    amountPaise: 5000,
    note: 'ബസിന്',
    category: null,
    bucket: null,
    paymentMethod: 'upi',
  });
});

test('nothing is guessed: no amount stays empty, an unknown item has no category', () => {
  expect(parseSpokenSpend('spent on a gift')).toEqual({
    amountPaise: null,
    note: 'a gift',
    category: null,
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('')).toEqual({
    amountPaise: null,
    note: null,
    category: null,
    bucket: null,
    paymentMethod: null,
  });
});

test('native Malayalam digits are recognised without transliterating the note', () => {
  expect(parseSpokenSpend('ചായയ്ക്ക് ൩൦ രൂപ')).toMatchObject({
    amountPaise: 3000,
    note: 'ചായയ്ക്ക്',
  });
});

test('Manglish: spoken items, amounts, numbers and UPI/cash words are recognised', () => {
  expect(parseSpokenSpend('chaya 30 roopa gpay vazhi koduthu')).toEqual({
    amountPaise: 3000,
    note: 'chaya',
    category: 'food',
    bucket: null,
    paymentMethod: 'upi',
  });
  expect(parseSpokenSpend('marunnu anjooru roopa cash aayi vaangi')).toEqual({
    amountPaise: 50000,
    note: 'marunnu',
    category: 'health',
    bucket: null,
    paymentMethod: 'cash',
  });
  expect(parseSpokenSpend('autoykku ambathu roopa')).toEqual({
    amountPaise: 5000,
    note: 'autoykku',
    category: 'travel',
    bucket: null,
    paymentMethod: null,
  });
});

test('Hindi & Hinglish: script detection, amount, category, and payment method work cleanly', () => {
  expect(detectTextLanguage('ചായ 30 രൂപ')).toBe('ml');
  expect(detectTextLanguage('चाय 30 रुपये')).toBe('hi');
  expect(detectTextLanguage('tea 30 rupees')).toBe('en');

  expect(parseSpokenSpend('चाय 30 रुपये यूपीआई से')).toEqual({
    amountPaise: 3000,
    note: 'चाय',
    category: 'food',
    bucket: null,
    paymentMethod: 'upi',
  });
  expect(parseSpokenSpend('सब्जी पचास रुपये नकद')).toEqual({
    amountPaise: 5000,
    note: 'सब्जी',
    category: 'shopping',
    bucket: null,
    paymentMethod: 'cash',
  });
});
