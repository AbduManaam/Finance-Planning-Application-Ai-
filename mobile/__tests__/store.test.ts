import { PayPlanStore, StoreError, StoreTransport } from '../src/store/store';

/** Records the request and answers with a fixed envelope. */
function answering(envelope: unknown) {
  const calls: { method: string; request: unknown }[] = [];
  const transport: StoreTransport = {
    call: async (method, request) => {
      calls.push({ method, request: JSON.parse(request) });
      return JSON.stringify(envelope);
    },
  };
  return { store: new PayPlanStore(transport), calls };
}

test('reads the profile, or null before the language is chosen', async () => {
  const { store, calls } = answering({ result: null });
  expect(await store.profile()).toBeNull();
  expect(calls).toEqual([{ method: 'profile.get', request: {} }]);
});

test('sends incomes with exact paise and returns the new id', async () => {
  const { store, calls } = answering({ result: { id: 7 } });
  const income = {
    id: 0,
    type: 'salary' as const,
    name: 'Salary',
    amountPaise: 4_500_000,
    frequency: 'monthly' as const,
    payDay: 1,
    minimumPaise: null,
    paysFixedCosts: true,
  };
  expect(await store.saveIncome(income)).toEqual({ id: 7 });
  expect(calls[0]).toEqual({
    method: 'inputs.saveIncome',
    request: { income },
  });
});

test('passes validation problems through', async () => {
  const { store } = answering({ result: { problems: ['NameMissing'] } });
  expect(
    await store.saveGoal({
      id: 0,
      preset: null,
      name: '',
      targetPaise: 1,
      savedPaise: 0,
      targetYearMonth: null,
      priority: 0,
    }),
  ).toEqual({ problems: ['NameMissing'] });
});

test('planId unwraps the result', async () => {
  const { store } = answering({ result: { planId: 3 } });
  expect(await store.planId()).toBe(3);
});

test('choosing a plan returns the refusal when already changed today', async () => {
  const refusal = {
    alreadyChangedToday: {
      lastChangedOn: '2026-12-09',
      nextAllowedOn: '2026-12-10',
    },
  };
  const { store, calls } = answering({ result: refusal });
  const choice = {
    planId: 1,
    rule: 'r75',
    splitJson: '{"buckets":[]}',
    reason: 'mid_month' as const,
    effectiveFrom: '2026-12-10',
  };
  expect(await store.choosePlan(choice)).toEqual(refusal);
  expect(calls[0].request).toEqual(choice);
});

test('a lost key surfaces as key_unavailable', async () => {
  const { store } = answering({
    error: {
      code: 'key_unavailable',
      message: 'the database key is not available',
    },
  });
  await expect(store.profile()).rejects.toMatchObject({
    name: 'StoreError',
    code: 'key_unavailable',
  });
});

test('money beyond the safe integer range is refused, not rounded', async () => {
  const transport: StoreTransport = {
    call: async () => '{"result":[{"amountPaise":9007199254740993}]}',
  };
  await expect(new PayPlanStore(transport).incomes()).rejects.toBeInstanceOf(
    StoreError,
  );
});

test('a failing native call becomes an internal StoreError', async () => {
  const transport: StoreTransport = {
    call: async () => {
      throw new Error('boom');
    },
  };
  await expect(new PayPlanStore(transport).goals()).rejects.toMatchObject({
    code: 'internal',
  });
});
