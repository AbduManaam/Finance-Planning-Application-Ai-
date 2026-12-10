import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Screen,
  formatRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { BucketList } from '../components/BucketList';
import { ChooseRule, type ChosenPlan } from '../components/ChooseRule';
import type { PlanChoice } from '../hooks/useChangePlan';
import { GoalDates } from '../components/GoalDates';
import { PeriodSummary } from '../components/PeriodSummary';
import { ruleName, ruleText } from '../components/text';
import { usePlan } from '../hooks/usePlan';

export interface RuleDetailScreenProps {
  optionKey: string;
  onBack: () => void;
  onChosen: (chosen: ChosenPlan) => void;
  /** Once a plan is saved: opens the change screen (FR-45). */
  onChange?: (choice: PlanChoice) => void;
}

/** One rule in full: how it works, the split, periods, goal dates, good for / trade-off. */
export function RuleDetailScreen({
  optionKey,
  onBack,
  onChosen,
  onChange,
}: RuleDetailScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const plan = usePlan();
  const option = plan.options.find(o => o.key === optionKey);
  if (!option || !plan.base) {
    return <Screen onBack={onBack} />;
  }
  const { rule, summary } = option;
  const name = ruleName(s, rule);
  const text = ruleText(s, rule.id);

  return (
    <Screen
      testID="rule-detail"
      title={name}
      subtitle={s.plan.appliedTo(formatRupees(plan.base.toPlan))}
      onBack={onBack}
      footer={
        <ChooseRule
          rule={rule}
          name={name}
          splitJson={JSON.stringify(rule)}
          spend={summary.spend}
          goals={summary.goals}
          onChosen={onChosen}
          onChange={onChange}
        />
      }
    >
      {option.recommended ? (
        <View
          style={[styles.badge, { backgroundColor: colors.primaryContainer }]}
        >
          <AppText variant="labelMedium" color="onPrimaryContainer">
            {s.plan.recommended}
          </AppText>
        </View>
      ) : null}
      <AppText variant="titleMedium">{s.plan.howItWorks}</AppText>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {text.about}
      </AppText>
      <AppText variant="titleMedium">{s.plan.yourSplit}</AppText>
      <BucketList buckets={summary.buckets} rule={rule} />
      <PeriodSummary summary={summary} />
      <GoalDates
        goals={plan.goals.map(g => ({
          name: g.name,
          targetPaise: g.targetPaise,
        }))}
        dates={summary.goals}
        perMonth={summary.goalsPerMonth}
      />
      <View style={styles.notes}>
        <AppText variant="labelLarge" color="primary">
          {s.plan.goodFor}
        </AppText>
        <AppText variant="bodyMedium">{text.suits}</AppText>
        <AppText variant="labelLarge" color="warning">
          {s.plan.tradeOff}
        </AppText>
        <AppText variant="bodyMedium">{text.tradeoff}</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
  },
  notes: { gap: spacing.xs, marginTop: spacing.sm },
});
