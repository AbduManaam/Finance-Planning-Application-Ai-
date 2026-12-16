/**
 * CSV data export builder (FR-5).
 * Formats integer paise by string slicing only (zero money math in JS) and
 * escapes CSV cells safely against formula injection.
 */
import type {
  BalanceSnapshot,
  Cycle,
  FixedCost,
  Goal,
  GoalContribution,
  IncomeSource,
  ScanPayment,
  Spend,
} from '../core/store';

export interface ExportSnapshot {
  exportedOn: string;
  incomes: IncomeSource[];
  fixedCosts: FixedCost[];
  goals: Goal[];
  goalContributions?: GoalContribution[];
  balanceSnapshots?: BalanceSnapshot[];
  spends: Spend[];
  currentCycle: Cycle | null;
  scanPayments: ScanPayment[];
}

/** Converts integer paise to rupee decimals by string digits only (12345 → "123.45"). */
export function paiseToDecimal(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) {
    return '';
  }
  const neg = paise < 0;
  const digits = String(Math.abs(paise));
  const padded = digits.padStart(3, '0');
  const intPart = padded.slice(0, -2);
  const fracPart = padded.slice(-2);
  return `${neg ? '-' : ''}${intPart}.${fracPart}`;
}

export function csvCell(
  value: string | number | boolean | null | undefined,
): string {
  if (value === null || value === undefined) {
    return '""';
  }
  const str = String(value);
  // Neutralise spreadsheet formula triggers while preserving plain numbers.
  const safe =
    typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u.test(str)
      ? `'${str}`
      : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function row(cells: (string | number | boolean | null | undefined)[]): string {
  return cells.map(csvCell).join(',');
}

export function buildExportCsv(data: ExportSnapshot): string {
  const lines: string[] = [
    row([
      'section',
      'id',
      'date',
      'name_or_note',
      'category_or_type',
      'bucket_or_frequency',
      'amount_inr',
      'extra',
    ]),
  ];

  for (const inc of data.incomes) {
    lines.push(
      row([
        'income',
        inc.id,
        inc.payDay ?? '',
        inc.name,
        inc.type,
        inc.frequency,
        paiseToDecimal(inc.amountPaise),
        inc.paysFixedCosts ? 'pays_fixed_costs' : '',
      ]),
    );
  }

  for (const fc of data.fixedCosts) {
    lines.push(
      row([
        'fixed_cost',
        fc.id,
        `day_${fc.dueDay}`,
        fc.name,
        fc.preset ?? '',
        `every_${fc.repeatMonths}m`,
        paiseToDecimal(fc.amountPaise),
        fc.nextDueYearMonth ? String(fc.nextDueYearMonth) : '',
      ]),
    );
  }

  for (const g of data.goals) {
    lines.push(
      row([
        'goal',
        g.id,
        g.targetYearMonth ? String(g.targetYearMonth) : '',
        g.name,
        g.preset ?? '',
        `saved=${paiseToDecimal(g.savedPaise)}`,
        paiseToDecimal(g.targetPaise),
        `priority=${g.priority}`,
      ]),
    );
  }

  for (const gc of data.goalContributions ?? []) {
    lines.push(
      row([
        'goal_contribution',
        gc.id,
        gc.occurredOn ?? `recorded:${gc.recordedOn}`,
        gc.note ?? gc.goalName,
        `${gc.type}/${gc.source}`,
        `balance=${paiseToDecimal(gc.balanceAfterPaise)}`,
        paiseToDecimal(gc.deltaPaise),
        [gc.goalName, gc.sourceRef].filter(Boolean).join(' · '),
      ]),
    );
  }

  for (const sp of data.spends) {
    lines.push(
      row([
        'spend',
        sp.id,
        sp.spentOn,
        sp.note ?? '',
        sp.category ?? '',
        `${sp.bucketName} (${sp.bucketKind})`,
        paiseToDecimal(sp.amountPaise),
        [sp.source, sp.paymentMethod].filter(Boolean).join('/'),
      ]),
    );
  }

  if (data.currentCycle) {
    const c = data.currentCycle;
    lines.push(
      row([
        'cycle',
        c.id,
        `${c.start}..${c.end}`,
        c.partial ? 'partial' : 'full',
        c.bonusChoice ?? '',
        c.coverShortfallFromSavings ? 'savings_cover' : '',
        paiseToDecimal(c.actualIncomePaise),
        `scheduled=${c.scheduled}`,
      ]),
    );
  }

  for (const sc of data.scanPayments) {
    lines.push(
      row([
        'scan_payment',
        sc.id,
        sc.handedOffOn,
        sc.payeeName ?? '',
        sc.category ?? '',
        `${sc.bucketName} (${sc.bucketKind})`,
        paiseToDecimal(sc.amountPaise),
        sc.status,
      ]),
    );
  }

  for (const snap of data.balanceSnapshots ?? []) {
    lines.push(
      row([
        'balance_snapshot',
        snap.id,
        snap.asOfDate,
        snap.note ?? snap.source,
        `${snap.scope}/${snap.status}`,
        `unpaid=${paiseToDecimal(snap.unpaidBillsIncludedPaise)}`,
        paiseToDecimal(snap.reportedBalancePaise),
        `income=${snap.incomeState}`,
      ]),
    );
  }

  return lines.join('\r\n') + '\r\n';
}
