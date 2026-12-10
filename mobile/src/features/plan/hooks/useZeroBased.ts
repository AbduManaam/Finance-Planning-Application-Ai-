import { useEffect, useState } from 'react';
import { usePlan, type Allocation, type Period } from './usePlan';

/** Zero-based editor (FR-23): the engine says what is left; Choose opens only at ₹0. */
export function useZeroBased() {
  const plan = usePlan();
  const amount = plan.base?.toPlan ?? null;
  const [jobs, setJobs] = useState<Allocation[]>([]);
  const [left, setLeft] = useState<number | null>(amount);
  const [spend, setSpend] = useState<Period | null>(null);

  useEffect(() => {
    let live = true;
    if (amount === null) {
      return;
    }
    plan.math.zeroBased(amount, jobs).then(async r => {
      if (!live) {
        return;
      }
      if (r.complete) {
        setLeft(0);
        setSpend(await plan.math.periods(r.totals.spend, plan.today));
      } else {
        setLeft(r.left);
        setSpend(null);
      }
    });
    return () => {
      live = false;
    };
  }, [amount, jobs, plan.math, plan.today]);

  /** Adds a job unless it would assign more than is left; returns false then. */
  const add = async (job: Allocation): Promise<boolean> => {
    if (amount === null) {
      return false;
    }
    const next = [...jobs, job];
    const r = await plan.math.zeroBased(amount, next);
    if (!r.complete && (r.left === null || r.left < 0)) {
      return false;
    }
    setJobs(next);
    return true;
  };

  const remove = (index: number) =>
    setJobs(j => j.filter((_, i) => i !== index));

  return {
    amount,
    jobs,
    left,
    spend,
    complete: left === 0 && jobs.length > 0,
    add,
    remove,
    splitJson: JSON.stringify({ id: 'zero', amount, jobs }),
  };
}
