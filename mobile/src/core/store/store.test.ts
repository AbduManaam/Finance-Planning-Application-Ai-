import { PayPlanStore, StoreError, StoreTransport } from './store';
import { fakeStoreTransport } from '../../test/fakeStore';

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

test('startCycle and updateCycleIncome send salary adjustment fields without modifying income_sources (FR-39, FR-40)', async () => {
  const { store: startStore, calls: startCalls } = answering({
    result: {
      started: {
        id: 4,
        scheduled: '2026-11-15',
        start: '2026-11-15',
        end: '2026-12-14',
        partial: false,
        actualIncomePaise: 5000000,
        bonusChoice: 'goals',
        coverShortfallFromSavings: false,
      },
    },
  });
  const started = await startStore.startCycle({
    scheduled: '2026-11-15',
    start: '2026-11-15',
    end: '2026-12-14',
    partial: false,
    actualIncomePaise: 5000000,
    bonusChoice: 'goals',
    coverShortfallFromSavings: false,
  });
  expect('started' in started && started.started.actualIncomePaise).toBe(
    5000000,
  );
  expect('started' in started && started.started.bonusChoice).toBe('goals');
  expect(startCalls[0]).toEqual({
    method: 'cycle.start',
    request: {
      scheduled: '2026-11-15',
      start: '2026-11-15',
      end: '2026-12-14',
      partial: false,
      actualIncomePaise: 5000000,
      bonusChoice: 'goals',
      coverShortfallFromSavings: false,
    },
  });

  const { store: updStore, calls: updCalls } = answering({
    result: {
      id: 4,
      scheduled: '2026-11-15',
      start: '2026-11-15',
      end: '2026-12-14',
      partial: false,
      actualIncomePaise: 1500000,
      bonusChoice: null,
      coverShortfallFromSavings: true,
    },
  });
  const updated = await updStore.updateCycleIncome(4, 1500000, null, true);
  expect(updated.coverShortfallFromSavings).toBe(true);
  expect(updCalls[0]).toEqual({
    method: 'cycle.updateIncome',
    request: {
      id: 4,
      actualIncomePaise: 1500000,
      bonusChoice: null,
      coverShortfallFromSavings: true,
    },
  });
});

test('saves, searches, lists by spend, and deletes receipts through the store', async () => {
  const { store: saveStore, calls: saveCalls } = answering({
    result: { id: 9 },
  });
  const item = {
    spendId: 4,
    title: 'Mixer grinder bill',
    merchant: 'Preethi',
    amountPaise: 450000,
    category: 'shopping',
    warrantyUntil: '2028-12-10',
    note: 'Kitchen warranty',
    filePath: '/data/user/0/app.payplan.mobile/files/receipts/r1.jpg',
    fileSizeBytes: 82400,
  };
  expect(await saveStore.saveReceipt(item)).toEqual({ id: 9 });
  expect(saveCalls[0]).toEqual({
    method: 'receipts.save',
    request: { receipt: item },
  });

  const { store: searchStore, calls: searchCalls } = answering({ result: [] });
  await searchStore.searchReceipts('Preethi', 50);
  expect(searchCalls[0]).toEqual({
    method: 'receipts.search',
    request: { query: 'Preethi', limit: 50 },
  });

  const { store: delStore, calls: delCalls } = answering({
    result: {
      deleted: true,
      filePath: '/data/user/0/app.payplan.mobile/files/receipts/r1.jpg',
    },
  });
  expect(await delStore.deleteReceipt(9)).toEqual({
    deleted: true,
    filePath: '/data/user/0/app.payplan.mobile/files/receipts/r1.jpg',
  });
  expect(delCalls[0]).toEqual({
    method: 'receipts.delete',
    request: { id: 9 },
  });
});

test('records goal savings, withdrawals, reversals, cycle summary, and history via store', async () => {
  const { store: recStore, calls: recCalls } = answering({
    result: {
      recorded: {
        id: 11,
        goalId: 5,
        goalName: 'Emergency',
        cycleId: 2,
        type: 'contribution',
        source: 'manual',
        deltaPaise: 100000,
        balanceAfterPaise: 350000,
        occurredOn: '2026-12-16',
        occurredAtEpochMs: 1765843200000,
        recordedOn: '2026-12-16',
        recordedAtEpochMs: 1765843200000,
        note: 'Bonus',
        sourceRef: null,
        reversedEntryId: null,
      },
      goal: {
        id: 5,
        preset: 'emergency_fund',
        name: 'Emergency',
        targetPaise: 5400000,
        savedPaise: 350000,
        targetYearMonth: null,
        priority: 1,
        status: 'active',
      },
    },
  });
  await recStore.recordGoalSaving({
    goalId: 5,
    amountPaise: 100000,
    note: 'Bonus',
    idempotencyKey: 'k-1',
  });
  expect(recCalls[0]).toEqual({
    method: 'goals.recordSaving',
    request: {
      goalId: 5,
      amountPaise: 100000,
      note: 'Bonus',
      idempotencyKey: 'k-1',
    },
  });

  const { store: wdStore, calls: wdCalls } = answering({
    result: { problem: 'InsufficientSaved' },
  });
  expect(
    await wdStore.recordGoalWithdrawal({ goalId: 5, amountPaise: 500000 }),
  ).toEqual({ problem: 'InsufficientSaved' });
  expect(wdCalls[0]).toEqual({
    method: 'goals.recordWithdrawal',
    request: { goalId: 5, amountPaise: 500000 },
  });

  const { store: revStore, calls: revCalls } = answering({
    result: { problem: 'AlreadyReversed' },
  });
  expect(
    await revStore.reverseGoalContribution({ entryId: 11, note: 'Undo' }),
  ).toEqual({ problem: 'AlreadyReversed' });
  expect(revCalls[0]).toEqual({
    method: 'goals.reverseContribution',
    request: { entryId: 11, note: 'Undo' },
  });

  const { store: histStore, calls: histCalls } = answering({ result: [] });
  await histStore.goalContributions(5, 25);
  expect(histCalls[0]).toEqual({
    method: 'goals.contributions',
    request: { goalId: 5, limit: 25 },
  });

  const { store: cycStore, calls: cycCalls } = answering({ result: null });
  await cycStore.currentCycleGoalSaved(5);
  expect(cycCalls[0]).toEqual({
    method: 'goals.currentCycleSaved',
    request: { goalId: 5 },
  });
});

test('available-money snapshot methods send expected bridge requests (Task 06)', async () => {
  const snap = {
    id: 2,
    cycleId: 4,
    asOfEpochMs: 1766300000000,
    asOfDate: '2026-12-21',
    scope: 'bank_plus_cash' as const,
    reportedBalancePaise: 1_500_000,
    incomeState: 'received' as const,
    billsState: 'some_unpaid' as const,
    unpaidBillsIncludedPaise: 250_000,
    periodicReservesIncludedPaise: 0,
    savedInScopePaise: 0,
    cycleGoalCommitmentState: 'included' as const,
    plannedGoalCommitmentPaise: 500_000,
    source: 'checkin' as const,
    status: 'active' as const,
    supersedesSnapshotId: null,
    note: null,
    createdAtEpochMs: 1766300000000,
    billItems: [],
  };
  const { store: snapStore, calls: snapCalls } = answering({ result: snap });
  await snapStore.saveBalanceSnapshot({
    scope: 'bank_plus_cash',
    reportedBalancePaise: 1_500_000,
    incomeState: 'received',
    billsState: 'some_unpaid',
    unpaidBillsIncludedPaise: 250_000,
    periodicReservesIncludedPaise: 0,
    savedInScopePaise: 0,
    cycleGoalCommitmentState: 'included',
    plannedGoalCommitmentPaise: 500_000,
    source: 'checkin',
    billItems: [],
  });
  await snapStore.cycleSnapshot();
  await snapStore.markSnapshotBillPaid(9, 12);
  await snapStore.markSpendIncludedInSnapshot(12, 2);
  const { store: clrStore, calls: clrCalls } = answering({
    result: { cleared: true },
  });
  await clrStore.clearBalanceSnapshot();

  expect(snapCalls.map(c => c.method)).toEqual([
    'cycle.saveSnapshot',
    'cycle.snapshot',
    'cycle.markBillPaid',
    'ledger.markSpendIncludedInSnapshot',
  ]);
  expect(snapCalls[2].request).toEqual({ billItemId: 9, settledSpendId: 12 });
  expect(snapCalls[3].request).toEqual({ id: 12, snapshotId: 2 });
  expect(clrCalls[0]).toEqual({ method: 'cycle.clearSnapshot', request: {} });
});

test('setDisplayName normalizes, supports Malayalam/Unicode, preserves other profile settings, and keeps backward compatibility when omitted', async () => {
  const { store, calls } = answering({ result: null });
  await store.setDisplayName('  Arjun Menon  ');
  await store.setDisplayName(null);
  expect(calls).toEqual([
    {
      method: 'profile.setDisplayName',
      request: { displayName: '  Arjun Menon  ' },
    },
    { method: 'profile.setDisplayName', request: { displayName: null } },
  ]);

  const fake = new PayPlanStore(
    fakeStoreTransport({
      profile: {
        language: 'ml',
        persona: 'buddy',
        dailyFloorPaise: 30_000,
        appLockEnabled: true,
        ageBand: '25_34',
        occupation: 'salaried',
        onboardingStep: 'done',
        noFixedCosts: false,
        planPerSource: true,
        font: 'inter',
      },
    }).transport,
  );

  const initial = await fake.profile();
  expect(initial?.displayName).toBeUndefined();
  await fake.setDisplayName('  അർജുൻ കെ പി ✨  ');
  const updated = await fake.profile();
  expect(updated?.displayName).toBe('അർജുൻ കെ പി ✨');
  expect(updated?.language).toBe('ml');
  expect(updated?.font).toBe('inter');
  expect(updated?.dailyFloorPaise).toBe(30_000);

  await fake.setDisplayName('A'.repeat(75));
  expect((await fake.profile())?.displayName?.length).toBe(60);

  await fake.setDisplayName('   ');
  expect((await fake.profile())?.displayName).toBeNull();
});
