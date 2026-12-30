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

test('representative mixed-language, Malayalam, English, and ambiguous spoken phrases', () => {
  expect(parseSpokenSpend('ചായക്ക് 20 രൂപ കൊടുത്തു')).toEqual({
    amountPaise: 2000,
    note: 'ചായക്ക്',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('പെട്രോൾ അടിച്ചു 500 രൂപ ഗൂഗിൾ പേ വഴി')).toEqual({
    amountPaise: 50000,
    note: 'പെട്രോൾ',
    category: 'travel',
    bucket: null,
    paymentMethod: 'upi',
  });
  expect(parseSpokenSpend('I paid 250 rupees for lunch using cash')).toEqual({
    amountPaise: 25000,
    note: 'lunch',
    category: 'food',
    bucket: null,
    paymentMethod: 'cash',
  });
  expect(parseSpokenSpend('ഇന്ന് grocery വാങ്ങി 850 രൂപ UPI')).toEqual({
    amountPaise: 85000,
    note: 'ഇന്ന് grocery',
    category: 'shopping',
    bucket: null,
    paymentMethod: 'upi',
  });
  expect(parseSpokenSpend('Bus ticket 35 rupees')).toEqual({
    amountPaise: 3500,
    note: 'bus ticket',
    category: 'travel',
    bucket: null,
    paymentMethod: null,
  });
  // Ambiguous speech never invents an amount or payment method.
  expect(parseSpokenSpend('ചായ വാങ്ങി')).toEqual({
    amountPaise: null,
    note: 'ചായ',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('coffee')).toEqual({
    amountPaise: null,
    note: 'coffee',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
});

test('C01.1A.6.1 regression: compound spoken numbers, conflicting amounts, and payment ambiguity', () => {
  expect(parseSpokenSpend('two hundred and fifty rupees for lunch')).toEqual({
    amountPaise: 25000,
    note: 'lunch',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('five hundred and fifty rupees for tea')).toEqual({
    amountPaise: 55000,
    note: 'tea',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('paid 250 cash or UPI')).toEqual({
    amountPaise: 25000,
    note: null,
    category: null,
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('paid 100 or 200 for tea')).toEqual({
    amountPaise: null,
    note: 'tea',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('paid 100 cash and 50 UPI')).toEqual({
    amountPaise: null,
    note: null,
    category: null,
    bucket: null,
    paymentMethod: null,
  });
});

test('C01.1A.6.1 regression: additional compound amounts, decimals, partial compounds, and multilingual equivalents', () => {
  // Higher compounds, hyphenated forms, and thousands + hundreds + tens
  expect(
    parseSpokenSpend(
      'Spent one thousand two hundred and seventy-five on groceries',
    ),
  ).toEqual({
    amountPaise: 127500,
    note: 'groceries',
    category: 'shopping',
    bucket: null,
    paymentMethod: null,
  });

  // Decimals & k-scales
  expect(parseSpokenSpend('Paid 45.50 for snacks')).toEqual({
    amountPaise: 4550,
    note: 'snacks',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('Spent 1.5k on clothes')).toEqual({
    amountPaise: 150000,
    note: 'clothes',
    category: 'shopping',
    bucket: null,
    paymentMethod: null,
  });
  // Sub-paisa precision is rejected cleanly
  expect(parseSpokenSpend('Paid 12.345 for tea').amountPaise).toBeNull();

  // Partially understood compounds never truncate down to prefix hundreds
  expect(
    parseSpokenSpend('two hundred and something rupees for lunch').amountPaise,
  ).toBeNull();
  expect(parseSpokenSpend('five hundred and').amountPaise).toBeNull();

  // Quantity words ("one shirt") do not conflict with the real price
  expect(parseSpokenSpend('Paid 500 rupees for one shirt')).toMatchObject({
    amountPaise: 50000,
    note: 'one shirt',
    category: 'shopping',
  });
  expect(parseSpokenSpend('Bought one shirt 500 rupees')).toMatchObject({
    amountPaise: 50000,
    note: 'one shirt',
    category: 'shopping',
  });

  // Payment ambiguity with card or "or" never defaults to cash or UPI
  expect(parseSpokenSpend('paid 300 cash or card')).toMatchObject({
    amountPaise: 30000,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('paid 300 upi or cash')).toMatchObject({
    amountPaise: 30000,
    paymentMethod: null,
  });

  // Multilingual compound & conflict equivalents (Malayalam, Manglish, Hindi, Hinglish)
  expect(parseSpokenSpend('അഞ്ഞൂറ്റി അൻപത് രൂപ ചായക്ക്')).toEqual({
    amountPaise: 55000,
    note: 'ചായക്ക്',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('ഇരുനൂറ്റിയൻപത് രൂപ ഊണിന്')).toEqual({
    amountPaise: 25000,
    note: 'ഊണിന്',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('दो सौ पचास रुपये खाना')).toEqual({
    amountPaise: 25000,
    note: 'खाना',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('पांच सौ पचास रुपये चाय यूपीआई से')).toEqual({
    amountPaise: 55000,
    note: 'चाय',
    category: 'food',
    bucket: null,
    paymentMethod: 'upi',
  });
  expect(parseSpokenSpend('do sau pachaas rupaye lunch')).toEqual({
    amountPaise: 25000,
    note: 'lunch',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('ചായ 100 അല്ലെങ്കിൽ 200 രൂപ')).toMatchObject({
    amountPaise: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('चाय 250 नकद या यूपीआई')).toMatchObject({
    amountPaise: 25000,
    paymentMethod: null,
  });
});

test('C01.1A.6.1b regression: paise-only, rupees+paise, and fractional/point thousand expressions', () => {
  expect(parseSpokenSpend('Fifty paise')).toEqual({
    amountPaise: 50,
    note: null,
    category: null,
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('Fifty paise for mint')).toEqual({
    amountPaise: 50,
    note: 'mint',
    category: null,
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('One and a half thousand')).toEqual({
    amountPaise: 150000,
    note: null,
    category: null,
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('One point five thousand')).toEqual({
    amountPaise: 150000,
    note: null,
    category: null,
    bucket: null,
    paymentMethod: null,
  });

  // Related fractional, decimal, rupee+paise, and regional cases
  expect(
    parseSpokenSpend('Spent two hundred rupees and fifty paise on snacks'),
  ).toEqual({
    amountPaise: 20050,
    note: 'snacks',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('Zero point five rupees for candy')).toMatchObject({
    amountPaise: 50,
    note: 'candy',
  });
  expect(parseSpokenSpend('Two point five hundred for lunch')).toMatchObject({
    amountPaise: 25000,
    note: 'lunch',
    category: 'food',
  });
  expect(parseSpokenSpend('Half a thousand on groceries')).toMatchObject({
    amountPaise: 50000,
    note: 'groceries',
    category: 'shopping',
  });
  expect(parseSpokenSpend('डेढ़ हज़ार किराया')).toMatchObject({
    amountPaise: 150000,
  });
  expect(parseSpokenSpend('ഒന്നര ആയിരം സാധനങ്ങൾ')).toMatchObject({
    amountPaise: 150000,
    category: 'shopping',
  });
  expect(parseSpokenSpend('പത്തു പൈസ')).toEqual({
    amountPaise: 10,
    note: null,
    category: null,
    bucket: null,
    paymentMethod: null,
  });

  // Unreliable or unsupported fractional expressions remain unresolved (never partial amounts)
  expect(parseSpokenSpend('One and a third thousand').amountPaise).toBeNull();
  expect(parseSpokenSpend('One point thousand').amountPaise).toBeNull();
  expect(parseSpokenSpend('Half thousand').amountPaise).toBeNull();
  expect(parseSpokenSpend('1/2 thousand').amountPaise).toBeNull();
  expect(parseSpokenSpend('50.5 paise').amountPaise).toBeNull();
});

test('C01.1A.7.1 regression: compound spoken decimals with and without currency across languages', () => {
  expect(parseSpokenSpend('Two hundred point five')).toEqual({
    amountPaise: 20050,
    note: null,
    category: null,
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('Two hundred point five rupees for snacks')).toEqual({
    amountPaise: 20050,
    note: 'snacks',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(
    parseSpokenSpend('Two hundred and fifty point two five rupees for lunch'),
  ).toEqual({
    amountPaise: 25025,
    note: 'lunch',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('Two hundred and a half rupees for tea')).toEqual({
    amountPaise: 20050,
    note: 'tea',
    category: 'food',
    bucket: null,
    paymentMethod: null,
  });
  expect(parseSpokenSpend('दो सौ दशमलव पांच')).toMatchObject({
    amountPaise: 20050,
  });
  expect(parseSpokenSpend('दो सौ दशमलव पांच रुपये चाय')).toMatchObject({
    amountPaise: 20050,
    note: 'चाय',
    category: 'food',
  });
  expect(parseSpokenSpend('ഇരുനൂറ് പോയിന്റ് അഞ്ച്')).toMatchObject({
    amountPaise: 20050,
  });
  expect(parseSpokenSpend('ഇരുനൂറ് പോയിന്റ് അഞ്ച് രൂപ ചായ')).toMatchObject({
    amountPaise: 20050,
    category: 'food',
  });

  // Incomplete or ambiguous point expressions stay unresolved
  expect(parseSpokenSpend('Two hundred point').amountPaise).toBeNull();
  expect(parseSpokenSpend('Two hundred point tea').amountPaise).toBeNull();
  expect(parseSpokenSpend('Point five').amountPaise).toBeNull();
  expect(
    parseSpokenSpend('Two hundred point five six seven rupees').amountPaise,
  ).toBeNull();
});
