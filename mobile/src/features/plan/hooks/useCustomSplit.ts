import { useEffect, useMemo, useState } from 'react';
import { usePlan, type Rule, type RuleSummary } from './usePlan';

/** Spend, Invest, Save in basis points. Shares, never money. */
export type Shares = [number, number, number];

export const FULL = 10000;
/** One slider step: 1%. */
export const STEP = 100;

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

/** Sets one share to `bp`, kept within 0–100% and whole steps. */
export function setShare(shares: Shares, index: number, bp: number): Shares {
  const next = [...shares] as Shares;
  next[index] = Math.min(FULL, Math.max(0, Math.round(bp / STEP) * STEP));
  return next;
}

/** Amounts shown while editing, all from the engine. */
export interface CustomAmounts {
  /** Each part's money, in paise. */
  parts: (number | null)[];
  /** The money the total is over or under 100% by; null at 100%. */
  off: number | null;
}

/**
 * Editor state for Custom (FR-22). Each part shows its money as it moves; the
 * full engine preview (periods, goal dates) runs once the total is 100%.
 */
export function useCustomSplit(initial: Shares = [7000, 1500, 1500]) {
  const plan = usePlan();
  const [shares, setShares] = useState<Shares>(initial);
  const [summary, setSummary] = useState<RuleSummary | null>(null);
  const [amounts, setAmounts] = useState<CustomAmounts>({
    parts: [null, null, null],
    off: null,
  });
  const total = shares[0] + shares[1] + shares[2];
  const rule = useMemo(() => customRule(shares), [shares]);
  const toPlan = plan.base?.toPlan ?? null;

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

  useEffect(() => {
    let live = true;
    if (toPlan === null) {
      return;
    }
    const offBp = Math.abs(total - FULL);
    Promise.all([
      ...shares.map(bp => plan.math.share(toPlan, bp)),
      // Past 200% the overflow is more than all the money; the % alone says it.
      offBp > 0 && offBp <= FULL
        ? plan.math.share(toPlan, offBp)
        : Promise.resolve(null),
    ]).then(r => {
      if (live) {
        setAmounts({ parts: r.slice(0, 3), off: r[3] });
      }
    });
    return () => {
      live = false;
    };
  }, [shares, total, toPlan, plan.math]);

  return {
    shares,
    total,
    rule,
    summary,
    toPlan,
    /** Each part's money: the exact split at 100%, else that share alone. */
    parts: shares.map(
      (_, i) => summary?.buckets[i]?.amount ?? amounts.parts[i] ?? null,
    ),
    off: total === FULL ? null : amounts.off,
    set: setShares,
    setShare: (index: number, bp: number) =>
      setShares(s => setShare(s, index, bp)),
  };
}
