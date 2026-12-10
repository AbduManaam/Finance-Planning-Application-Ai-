import type { Strings } from '../../../i18n';
import type { Rule, RuleId } from '../hooks/usePlan';
import { sharesLabel } from '../hooks/usePlan';

/** A rule's display name; Custom carries its own shares ("Custom 70·15·15"). */
export function ruleName(s: Strings, rule: Rule): string {
  if (rule.id === 'custom') {
    const shares = sharesLabel(rule);
    return shares
      ? `${s.plan.rules.custom.name} ${shares}`
      : s.plan.rules.custom.name;
  }
  return s.plan.rules[rule.id].name;
}

export function ruleText(s: Strings, id: RuleId) {
  return s.plan.rules[id];
}

/** An engine bucket name in the user's language (falls back to the name). */
export function bucketName(s: Strings, name: string): string {
  return s.plan.buckets[name] ?? name;
}

/** "2027-06" → "Jun 2027". */
export function monthLabel(s: Strings, ym: string): string {
  const [year, month] = ym.split('-');
  return `${s.goal.months[Number(month) - 1]} ${year}`;
}
