import { useMemo } from 'react';
import {
  phoneSharer,
  type ShareCard,
  type ShareReport,
  type Sharer as FileSharer,
} from '../../../core/share';
import type { Strings } from '../../../i18n';
import { formatRupees } from '../../../ui';
import type { MonthEndReview } from './useMonthEnd';

export type Sharer = Pick<FileSharer, 'card' | 'pdf'>;

/** One goal line: its name and when it is ready, before → after the month. */
export interface ShareGoal {
  name: string;
  before: string;
  after: string;
}

/** "1 December 2026" for "2026-12-01". */
function day(s: Strings, date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${s.goal.monthsLong[m - 1]} ${y}`;
}

/** The month's name and year from its pay date: "December 2026". */
function monthYear(s: Strings, review: MonthEndReview): string {
  const [y, m] = review.cycle.scheduled.split('-').map(Number);
  return `${s.goal.monthsLong[m - 1]} ${y}`;
}

/** The share card (FR-53): a percent and goal months, never a rupee amount. */
export function monthCard(
  s: Strings,
  review: MonthEndReview,
  goals: ShareGoal[],
): ShareCard {
  return {
    title: s.monthEnd.cardTitle(monthYear(s, review)),
    big: `${review.percentSpent}%`,
    line: s.monthEnd.cardLine,
    rows: goals.map(g => s.monthEnd.cardGoal(g.name, g.after)),
    footer: s.monthEnd.cardFooter,
  };
}

/** The monthly report (M9): every number as the review shows it. */
export function monthReport(
  s: Strings,
  review: MonthEndReview,
  goals: ShareGoal[],
  categoryName: (key: string) => string,
): ShareReport {
  const r = s.monthEnd.report;
  const over = review.unspent < 0;
  return {
    title: r.title(monthYear(s, review)),
    subtitle: r.dates(day(s, review.cycle.start), day(s, review.cycle.end)),
    sections: [
      {
        heading: r.summary,
        rows: [
          [r.spendPlan, formatRupees(review.spendPlan)],
          [r.spent, formatRupees(review.spent)],
          over
            ? [r.over, formatRupees(-review.unspent)]
            : [r.left, formatRupees(review.unspent)],
          [r.percent, `${review.percentSpent}%`],
          [r.toGoals, formatRupees(review.toGoals)],
        ],
      },
      {
        heading: s.monthEnd.whereItWent,
        rows:
          review.categories.length === 0
            ? [[s.monthEnd.noSpends, '']]
            : review.categories.map(c => [
                categoryName(c.key),
                formatRupees(c.total),
              ]),
      },
      ...(goals.length === 0
        ? []
        : [
            {
              heading: s.monthEnd.goalDates,
              rows: goals.map(
                g =>
                  [g.name, s.change.row(g.before, g.after)] as [string, string],
              ),
            },
          ]),
      {
        heading: s.monthEnd.tipTitle,
        rows: [[s.monthEnd.tips[review.tip], '']],
      },
    ],
    footer: r.footer,
  };
}

/** "payplan-2026-12.pdf" for the month paid on 2026-12-01. */
export function reportFileName(review: MonthEndReview): string {
  return `payplan-${review.cycle.scheduled.slice(0, 7)}.pdf`;
}

/** Shares the month as a picture card or a PDF through the phone's share sheet. */
export function useMonthShare(sharer: Sharer = phoneSharer) {
  return useMemo(
    () => ({
      card: (card: ShareCard, chooser: string) => sharer.card(card, chooser),
      report: (report: ShareReport, fileName: string, chooser: string) =>
        sharer.pdf(report, fileName, chooser),
    }),
    [sharer],
  );
}
