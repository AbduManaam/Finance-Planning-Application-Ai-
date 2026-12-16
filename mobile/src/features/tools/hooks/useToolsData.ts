import { useEffect, useState } from 'react';
import { entitlement, type PlanTier } from '../../../core/entitlement';
import { phoneSharer } from '../../../core/share';
import {
  store,
  type IncomeSource,
  type PlanVersion,
} from '../../../core/store';
import { isoDay } from '../../../domain/cycle';
import { buildExportCsv } from '../../../domain/exportCsv';
import { buildWorkbook } from '../../../domain/exportWorkbook';

export interface WeddingPackPreview {
  budget: string;
  paid: string;
  remaining: string;
  categories: { id: string; name: string; amount: string; pct: number }[];
  payments: {
    id: string;
    title: string;
    date: string;
    amount: string;
    status: string;
  }[];
  vendors: {
    id: string;
    name: string;
    role: string;
    paid: string;
    due: string;
  }[];
  contributions: { id: string; who: string; note: string; amount: string }[];
  checklist: { id: string; title: string; month: string; done: boolean }[];
  whatIfOptions: {
    id: string;
    label: string;
    detail: string;
    budget: string;
  }[];
}

export const WEDDING_PACK_PREVIEW: WeddingPackPreview = {
  budget: '₹8,00,000',
  paid: '₹2,40,000',
  remaining: '₹5,60,000',
  categories: [
    { id: 'hall', name: 'Venue & Catering', amount: '₹3,60,000', pct: 45 },
    { id: 'gold', name: 'Jewellery & Gifts', amount: '₹2,00,000', pct: 25 },
    { id: 'attire', name: 'Outfits & Decor', amount: '₹1,40,000', pct: 18 },
    { id: 'buffer', name: 'Travel & Buffer', amount: '₹1,00,000', pct: 12 },
  ],
  payments: [
    {
      id: 'p1',
      title: 'Auditorium advance',
      date: '15 Dec',
      amount: '₹1,00,000',
      status: 'Paid',
    },
    {
      id: 'p2',
      title: 'Catering deposit',
      date: '10 Jan',
      amount: '₹1,40,000',
      status: 'Paid',
    },
    {
      id: 'p3',
      title: 'Jewellery instalment',
      date: '05 Feb',
      amount: '₹2,00,000',
      status: 'Upcoming',
    },
  ],
  vendors: [
    {
      id: 'v1',
      name: 'Malabar Convention Hall',
      role: 'Venue',
      paid: '₹1,00,000',
      due: '₹1,20,000',
    },
    {
      id: 'v2',
      name: 'Kochi Feast Caterers',
      role: 'Food',
      paid: '₹1,40,000',
      due: '₹1,40,000',
    },
    {
      id: 'v3',
      name: 'Zari Studio',
      role: 'Bridal attire',
      paid: '₹0',
      due: '₹90,000',
    },
  ],
  contributions: [
    {
      id: 'c1',
      who: 'Own savings',
      note: 'Transferred to Wedding bucket',
      amount: '₹2,40,000',
    },
    {
      id: 'c2',
      who: 'Parents (promised)',
      note: 'Venue share',
      amount: '₹2,50,000',
    },
    {
      id: 'c3',
      who: 'Monthly Goal SIP',
      note: '10 months left',
      amount: '₹31,000 / mo',
    },
  ],
  checklist: [
    {
      id: 'k1',
      title: 'Lock venue date & pay booking advance',
      month: 'Done',
      done: true,
    },
    {
      id: 'k2',
      title: 'Confirm catering menu & guest count',
      month: 'Jan',
      done: true,
    },
    {
      id: 'k3',
      title: 'Finalise outfits & photography',
      month: 'Feb',
      done: false,
    },
    {
      id: 'k4',
      title: 'Clear remaining vendor balance',
      month: 'May',
      done: false,
    },
  ],
  whatIfOptions: [
    {
      id: 'w1',
      label: 'Trim guest list by 20%',
      detail: 'Saves ~₹95,000 without touching gold budget',
      budget: '₹7,05,000',
    },
    {
      id: 'w2',
      label: 'Move date out 3 months',
      detail: 'Reduces monthly goal pressure by ₹8,500/mo',
      budget: '₹8,00,000',
    },
    {
      id: 'w3',
      label: 'Add ₹1,00,000 family contribution',
      detail: 'Shortens runway to 7 months comfortably',
      budget: '₹7,00,000',
    },
  ],
};

export function useToolsSnapshot() {
  const [tier, setTier] = useState<PlanTier>('trial');
  const [incomes, setIncomes] = useState<IncomeSource[]>([]);
  const [history, setHistory] = useState<PlanVersion[]>([]);
  const [busy, setBusy] = useState<'csv' | 'excel' | null>(null);
  const [exportStatus, setExportStatus] = useState<'ok' | 'failed' | null>(
    null,
  );

  useEffect(() => {
    let live = true;
    Promise.all([
      entitlement.tier().catch(() => 'trial' as PlanTier),
      store.incomes().catch(() => []),
      store
        .planId()
        .then(id => store.planHistory(id))
        .catch(() => []),
    ]).then(([t, inc, hist]) => {
      if (!live) return;
      setTier(t);
      setIncomes(inc);
      setHistory(hist);
    });
    return () => {
      live = false;
    };
  }, []);

  const exportFile = async (title: string, kind: 'csv' | 'excel') => {
    setBusy(kind);
    setExportStatus(null);
    try {
      const day = isoDay(new Date());
      const [inc, costs, goals, spends, cycle, scanPayments] =
        await Promise.all([
          store.incomes(),
          store.fixedCosts(),
          store.goals(),
          store.spends('0001-01-01', '9999-12-31'),
          store.currentCycle(),
          store.scanPayments(),
        ]);
      const snapshot = {
        exportedOn: day,
        incomes: inc,
        fixedCosts: costs,
        goals,
        spends,
        currentCycle: cycle,
        scanPayments,
      };
      const ok =
        kind === 'excel'
          ? await phoneSharer.workbook(
              JSON.stringify(buildWorkbook(snapshot)),
              `payplan-${day}.xlsx`,
              title,
            )
          : await phoneSharer.csv(
              buildExportCsv(snapshot),
              `payplan-${day}.csv`,
              title,
            );
      setExportStatus(ok ? 'ok' : 'failed');
    } catch {
      setExportStatus('failed');
    } finally {
      setBusy(null);
    }
  };

  return {
    tier,
    incomes,
    history,
    busy,
    exportStatus,
    exportFile,
  };
}
