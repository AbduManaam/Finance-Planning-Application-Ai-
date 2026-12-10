import { useEffect, useMemo, useState } from 'react';
import { usePlan, type Rule, type RuleSummary } from './usePlan';

/** Spend, Invest, Save in basis points. Shares, never money. */
export type Shares = [number, number, number];

export const FULL = 10000;
export const STEP = 500;

/** A Spend · Invest · Save rule with these shares. */
export function customRule([spend, invest, save]: Shares): Rule {
  return {
    id: 'custom',
    buckets: [
      { name: 'Spend', kind: 'spend', bp: spend },
      { name: 'Invest', kind: 'invest', bp: invest },
      { name: 'Save', kind: 'save', bp: save },
    ],
  };
}

/** Moves one share by `delta` basis points, kept within 0–100%. */
export function nudge(shares: Shares, index: number, delta: number): Shares {
  const next = [...shares] as Shares;
  next[index] = Math.min(FULL, Math.max(0, next[index] + delta));
  return next;
}

/** Editor state for Custom; the engine previews the split once it totals 100% (FR-22). */
export function useCustomSplit(initial: Shares = [7000, 1500, 1500]) {
  const plan = usePlan();
  const [shares, setShares] = useState<Shares>(initial);
  const [summary, setSummary] = useState<RuleSummary | null>(null);
  const total = shares[0] + shares[1] + shares[2];
  const rule = useMemo(() => customRule(shares), [shares]);

  useEffect(() => {
    let live = true;
    setSummary(null);
    if (total !== FULL || !plan.base) {
      return;
    }
    plan.math
      .summary(plan.base.toPlan, rule, plan.goals, plan.today)
      .then(r => {
        if (live && r.ok) {
          setSummary(r.value);
        }
      });
    return () => {
      live = false;
    };
  }, [rule, total, plan.base, plan.math, plan.goals, plan.today]);

  return {
    shares,
    total,
    rule,
    summary,
    set: setShares,
    nudge: (index: number, delta: number) =>
      setShares(s => nudge(s, index, delta)),
  };
}
