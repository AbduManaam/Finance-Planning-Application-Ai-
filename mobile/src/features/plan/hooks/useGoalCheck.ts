import { useCallback, useEffect, useState } from 'react';
import {
  checkDatedGoals,
  customSharesFromApprox,
  type DatedGoalCheck,
} from '../../../domain/goalCheck';
import { monthOf } from '../../../domain/plan';
import { usePlan, type Rule, type RuleOption } from './usePlan';

export type { DatedGoalCheck } from '../../../domain/goalCheck';
export { customSharesFromApprox };

/** Finds the RuleList option key matching a standard rule returned by Go. */
export function findOptionKey(
  options: RuleOption[],
  rule: Rule,
): string | null {
  const sameRule = (a: Rule, b: Rule) =>
    a.id === b.id &&
    JSON.stringify(a.buckets ?? []) === JSON.stringify(b.buckets ?? []);
  return options.find(o => sameRule(o.rule, rule))?.key ?? null;
}

/**
 * Checks all goals that have a target date against `rule` using Go engine
 * `checkGoalDate` (FR-17, FR-18). Supports keeping/dismissing a check card.
 */
export function useGoalCheck(rule: Rule | null, firstMonthPool?: number) {
  const plan = usePlan();
  const [checks, setChecks] = useState<DatedGoalCheck[]>([]);
  const [loading, setLoading] = useState(false);
  const [keptIds, setKeptIds] = useState<number[]>([]);

  const ruleJson = rule ? JSON.stringify(rule) : '';
  const hasDatedGoal = plan.goals.some(g => g.targetYearMonth !== null);

  useEffect(() => {
    setKeptIds([]);
    if (
      !rule ||
      rule.id === 'zero' ||
      !plan.base ||
      plan.base.toPlan <= 0 ||
      !hasDatedGoal
    ) {
      setChecks([]);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    checkDatedGoals({
      math: plan.math,
      start: monthOf(plan.today),
      goals: plan.goals,
      toPlan: plan.base.toPlan,
      current: rule,
      candidates: plan.options.map(o => o.rule),
      daysInCycle: plan.days,
      floor: plan.dailyFloor,
      ...(firstMonthPool !== undefined ? { firstMonthPool } : {}),
    }).then(next => {
      if (live) {
        setChecks(next);
        setLoading(false);
      }
    });
    return () => {
      live = false;
    };
  }, [
    rule,
    ruleJson,
    hasDatedGoal,
    plan.base,
    plan.goals,
    plan.options,
    plan.today,
    plan.days,
    plan.dailyFloor,
    plan.math,
    firstMonthPool,
  ]);

  const keep = useCallback((goalId: number) => {
    setKeptIds(prev => (prev.includes(goalId) ? prev : [...prev, goalId]));
  }, []);

  return {
    checks,
    loading,
    keptIds,
    keep,
    dailyFloor: plan.dailyFloor,
  };
}
