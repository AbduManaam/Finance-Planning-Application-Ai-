import { buildExportCsv, csvCell, paiseToDecimal } from './exportCsv';

test('paiseToDecimal formats integer paise without floating-point arithmetic', () => {
  expect(paiseToDecimal(0)).toBe('0.00');
  expect(paiseToDecimal(5)).toBe('0.05');
  expect(paiseToDecimal(24500)).toBe('245.00');
  expect(paiseToDecimal(-125050)).toBe('-1250.50');
  expect(paiseToDecimal(null)).toBe('');
});

test('csvCell escapes quotes and neutralises formula prefixes', () => {
  expect(csvCell('Tea & "Snacks"')).toBe('"Tea & ""Snacks"""');
  expect(csvCell('=cmd()')).toBe('"\'=cmd()"');
  expect(csvCell('  =SUM(1,2)')).toBe('"\'  =SUM(1,2)"');
  expect(csvCell('\n@cmd')).toBe('"\'\n@cmd"');
  expect(csvCell(125.5)).toBe('"125.5"');
});

test('buildExportCsv serialises plan inputs, spends, cycles, and scan payments', () => {
  const csv = buildExportCsv({
    exportedOn: '2026-12-14',
    incomes: [
      {
        id: 1,
        type: 'salary',
        name: 'Tech Corp',
        amountPaise: 4_500_000,
        frequency: 'monthly',
        payDay: 1,
        minimumPaise: null,
        paysFixedCosts: true,
      },
    ],
    fixedCosts: [
      {
        id: 2,
        preset: 'rent',
        name: 'Rent',
        amountPaise: 1_200_000,
        dueDay: 5,
        repeatMonths: 1,
        paidFromIncomeId: 1,
        endsOnEpochDay: null,
        nextDueYearMonth: null,
      },
    ],
    goals: [
      {
        id: 3,
        preset: 'trip',
        name: 'Manali',
        targetPaise: 6_000_000,
        savedPaise: 500_000,
        targetYearMonth: 202706,
        priority: 0,
      },
    ],
    goalContributions: [
      {
        id: 10,
        goalId: 3,
        goalName: 'Manali',
        cycleId: null,
        type: 'opening',
        source: 'migration',
        deltaPaise: 250_000,
        balanceAfterPaise: 250_000,
        occurredOn: null,
        occurredAtEpochMs: null,
        recordedOn: '2026-12-16',
        recordedAtEpochMs: 1765843200000,
        note: 'Migrated saved balance',
        sourceRef: 'migration:v16',
        reversedEntryId: null,
      },
    ],
    spends: [
      {
        id: 4,
        amountPaise: 20_000,
        bucketName: 'Spend',
        bucketKind: 'spend',
        category: 'food',
        note: 'Lunch',
        spentOn: '2026-12-10',
        source: 'manual',
        paymentMethod: 'upi',
      },
    ],
    currentCycle: {
      id: 5,
      scheduled: '2026-12-01',
      start: '2026-12-01',
      end: '2026-12-31',
      partial: false,
    },
    balanceSnapshots: [
      {
        id: 20,
        cycleId: 5,
        asOfEpochMs: 1765843200000,
        asOfDate: '2026-12-16',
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
        status: 'active',
        supersedesSnapshotId: null,
        note: null,
        createdAtEpochMs: 1765843200000,
        billItems: [],
      },
    ],
    scanPayments: [],
  });

  expect(csv).toContain(
    '"income","1","1","Tech Corp","salary","monthly","45000.00","pays_fixed_costs"',
  );
  expect(csv).toContain(
    '"fixed_cost","2","day_5","Rent","rent","every_1m","12000.00"',
  );
  expect(csv).toContain(
    '"goal","3","202706","Manali","trip","saved=5000.00","60000.00"',
  );
  expect(csv).toContain(
    '"goal_contribution","10","recorded:2026-12-16","Migrated saved balance","opening/migration","balance=2500.00","2500.00"',
  );
  expect(csv).toContain(
    '"spend","4","2026-12-10","Lunch","food","Spend (spend)","200.00","manual/upi"',
  );
  expect(csv).toContain('"cycle","5","2026-12-01..2026-12-31"');
  expect(csv).toContain(
    '"balance_snapshot","20","2026-12-16","checkin","bank_plus_cash/active","unpaid=2500.00","15000.00","income=received"',
  );
});
