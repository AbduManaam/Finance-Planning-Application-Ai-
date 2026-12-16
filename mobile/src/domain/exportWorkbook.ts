import { paiseToDecimal as money, type ExportSnapshot } from './exportCsv';

interface Table {
  name: string;
  headers: string[];
  widths: number[];
  currency: number[];
  rows: (string | number | null | undefined)[][];
}

function label(value?: string | null) {
  if (!value) return '';
  if (value === 'upi' || value === 'sms') return value.toUpperCase();
  return value[0].toUpperCase() + value.slice(1).replace(/_/g, ' ');
}

function month(ym: number | null | undefined) {
  if (!ym) return '';
  const value = String(ym);
  return value.slice(0, 4) + '-' + value.slice(4);
}

/** Currency cells stay decimal strings until the native writer marks them numeric. */
export function buildWorkbook(data: ExportSnapshot): Table[] {
  const c = data.currentCycle;
  return [
    {
      name: 'Expenses',
      headers: [
        'Date',
        'Description',
        'Amount (₹)',
        'Category',
        'Paid with',
        'Bucket',
        'Source',
        'ID',
      ],
      widths: [16, 34, 19, 19, 16, 20, 16, 10],
      currency: [2],
      rows: data.spends.map(s => [
        s.spentOn,
        s.note || label(s.category) || s.bucketName,
        money(s.amountPaise),
        label(s.category),
        label(s.paymentMethod),
        s.bucketName,
        label(s.source),
        s.id,
      ]),
    },
    {
      name: 'Income',
      headers: [
        'Source',
        'Amount (₹)',
        'Frequency',
        'Pay day',
        'Type',
        'Pays bills',
        'ID',
      ],
      widths: [29, 19, 18, 13, 20, 14, 10],
      currency: [1],
      rows: data.incomes.map(i => [
        i.name,
        money(i.amountPaise),
        label(i.frequency),
        i.payDay,
        label(i.type),
        i.paysFixedCosts ? 'Yes' : 'No',
        i.id,
      ]),
    },
    {
      name: 'Fixed costs',
      headers: [
        'Bill',
        'Amount (₹)',
        'Due day',
        'Repeats',
        'Next due month',
        'Type',
        'ID',
      ],
      widths: [29, 19, 13, 22, 21, 18, 10],
      currency: [1],
      rows: data.fixedCosts.map(b => [
        b.name,
        money(b.amountPaise),
        b.dueDay,
        b.repeatMonths === 1
          ? 'Monthly'
          : 'Every ' + b.repeatMonths + ' months',
        month(b.nextDueYearMonth),
        label(b.preset),
        b.id,
      ]),
    },
    {
      name: 'Goals',
      headers: [
        'Goal',
        'Target (₹)',
        'Saved (₹)',
        'Target month',
        'Priority',
        'Type',
        'ID',
      ],
      widths: [29, 19, 19, 18, 13, 23, 10],
      currency: [1, 2],
      rows: data.goals.map(g => [
        g.name,
        money(g.targetPaise),
        money(g.savedPaise),
        month(g.targetYearMonth),
        g.priority,
        label(g.preset),
        g.id,
      ]),
    },
    {
      name: 'Current cycle',
      headers: [
        'Start',
        'End',
        'Actual income (₹)',
        'Scheduled',
        'Cycle',
        'Bonus',
        'Use savings',
        'ID',
      ],
      widths: [16, 16, 23, 16, 13, 17, 17, 10],
      currency: [2],
      rows: c
        ? [
            [
              c.start,
              c.end,
              money(c.actualIncomePaise),
              c.scheduled,
              c.partial ? 'Partial' : 'Full',
              label(c.bonusChoice),
              c.coverShortfallFromSavings ? 'Yes' : 'No',
              c.id,
            ],
          ]
        : [],
    },
    {
      name: 'Recent scans',
      headers: [
        'Date',
        'Payee',
        'Amount (₹)',
        'Status',
        'Category',
        'Bucket',
        'ID',
      ],
      widths: [16, 32, 19, 18, 19, 20, 10],
      currency: [2],
      rows: data.scanPayments.map(s => [
        s.handedOffOn,
        s.payeeName,
        money(s.amountPaise),
        label(s.status),
        label(s.category),
        s.bucketName,
        s.id,
      ]),
    },
    {
      name: 'Goal savings history',
      headers: [
        'Date',
        'Recorded',
        'Goal',
        'Type',
        'Source',
        'Change (₹)',
        'Balance (₹)',
        'Note',
        'ID',
      ],
      widths: [16, 16, 26, 16, 16, 19, 19, 30, 10],
      currency: [5, 6],
      rows: (data.goalContributions ?? []).map(entry => [
        entry.occurredOn ?? 'Migrated',
        entry.recordedOn,
        entry.goalName,
        label(entry.type),
        label(entry.source),
        money(entry.deltaPaise),
        money(entry.balanceAfterPaise),
        entry.note,
        entry.id,
      ]),
    },
    {
      name: 'Available money checks',
      headers: [
        'Date',
        'Status',
        'Scope',
        'Reported (₹)',
        'Unpaid bills (₹)',
        'Saved in scope (₹)',
        'Income state',
        'Source',
        'ID',
      ],
      widths: [16, 14, 18, 19, 19, 19, 16, 14, 10],
      currency: [3, 4, 5],
      rows: (data.balanceSnapshots ?? []).map(s => [
        s.asOfDate,
        label(s.status),
        label(s.scope),
        money(s.reportedBalancePaise),
        money(s.unpaidBillsIncludedPaise),
        money(s.savedInScopePaise),
        label(s.incomeState),
        label(s.source),
        s.id,
      ]),
    },
  ];
}
